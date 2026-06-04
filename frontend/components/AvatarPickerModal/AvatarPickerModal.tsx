"use client";

import React, {
  useRef,
  useState,
  useEffect,
  useCallback,
  MouseEvent as ReactMouseEvent,
} from "react";
import Image from "next/image";
import {
  CloseIcon,
  NitroIcon,
  UploadImageIcon,
  GifCircleIcon,
  DefaultAvatarIcon,
} from "@/components/icons";
import styles from "./AvatarPickerModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /**
   * Called when the user clicks Apply. Receives the cropped blob and an object URL
   * the caller can use for an immediate local preview. The caller is responsible
   * for uploading the blob to the backend (e.g. on Save) and revoking the URL.
   */
  onSuccess?: (blob: Blob, objectUrl: string) => void;
  currentAvatarUrl: string | null;
  displayName: string;
  variant?: "avatar" | "banner";
}

/* ── Canvas constants ──────────────────────────────────────────────────────── */
const CANVAS_SIZE = 440;
const CROP_RADIUS = 200; // 20px margin each side — circular crop (avatar)
const CROP_BANNER_W = 400; // rectangular crop (banner) — 680:240 aspect ratio
const CROP_BANNER_H = 141;

function renderCropCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  zoom: number,
  rotDeg: number,
  panX: number,
  panY: number,
  isBanner: boolean
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const cx = CANVAS_SIZE / 2;
  const cy = CANVAS_SIZE / 2;
  const rx = cx - CROP_BANNER_W / 2;
  const ry = cy - CROP_BANNER_H / 2;

  ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  // Background
  ctx.fillStyle = "#1e1f22";
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  // Draw image FULL CANVAS at reduced opacity (visible outside crop, dimmed)
  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.translate(cx + panX, cy + panY);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2, img.naturalWidth, img.naturalHeight);
  ctx.restore();

  // Draw image INSIDE crop area at full opacity (crisp, undimmed)
  ctx.save();
  ctx.beginPath();
  if (isBanner) ctx.rect(rx, ry, CROP_BANNER_W, CROP_BANNER_H);
  else ctx.arc(cx, cy, CROP_RADIUS, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = 1.0;
  ctx.translate(cx + panX, cy + panY);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2, img.naturalWidth, img.naturalHeight);
  ctx.restore();

  // White border around crop area
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.lineWidth = 3;
  if (isBanner) {
    ctx.strokeRect(rx, ry, CROP_BANNER_W, CROP_BANNER_H);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, CROP_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export default function AvatarPickerModal({
  isOpen,
  onClose,
  onSuccess,
  currentAvatarUrl,
  variant = "avatar",
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const [phase, setPhase] = useState<"select" | "edit">("select");
  const [editObjUrl, setEditObjUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [minZoom, setMinZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBanner = variant === "banner";

  /* ── Cancel edit — back to select ─────────────────────────────────────── */
  const cancelEdit = useCallback(() => {
    setEditObjUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    imgRef.current = null;
    setPhase("select");
    setError(null);
    setZoom(1);
    setMinZoom(1);
    setRotation(0);
    setPanX(0);
    setPanY(0);
  }, []);

  /* ── Keyboard handler ─────────────────────────────────────────────────── */
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (phase === "edit") cancelEdit();
        else onClose();
      }
    },
    [onClose, phase, cancelEdit]
  );

  useEffect(() => {
    if (isOpen) document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleKeyDown]);

  /* ── Re-draw canvas on state change ──────────────────────────────────── */
  useEffect(() => {
    if (phase !== "edit") return;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    renderCropCanvas(canvas, img, zoom, rotation, panX, panY, isBanner);
  }, [phase, zoom, rotation, panX, panY, isBanner]);

  /* ── Revoke object URL on unmount ─────────────────────────────────────── */
  useEffect(() => {
    return () => {
      if (editObjUrl) URL.revokeObjectURL(editObjUrl);
    };
  }, [editObjUrl]);

  /* ── Reset edit controls ──────────────────────────────────────────────── */
  function resetEdit() {
    setZoom(minZoom);
    setRotation(0);
    setPanX(0);
    setPanY(0);
  }

  /* ── Apply crop — render offscreen canvas → hand blob to parent ──────── */
  function handleApply() {
    const img = imgRef.current;
    if (!img) return;

    const outputW = isBanner ? 680 : 300;
    const outputH = isBanner ? 240 : 300;
    const sf = isBanner ? outputW / CROP_BANNER_W : outputW / (CROP_RADIUS * 2);

    const offCanvas = document.createElement("canvas");
    offCanvas.width = outputW;
    offCanvas.height = outputH;
    const ctx = offCanvas.getContext("2d");
    if (!ctx) return;

    ctx.translate(outputW / 2 + panX * sf, outputH / 2 + panY * sf);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(zoom * sf, zoom * sf);
    ctx.drawImage(
      img,
      -img.naturalWidth / 2,
      -img.naturalHeight / 2,
      img.naturalWidth,
      img.naturalHeight
    );

    offCanvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Failed to process image. Please try again.");
          return;
        }
        // Hand the blob to the parent; do NOT upload here. The parent renders
        // it locally via the object URL and uploads on Save (so Reset can revert).
        const objUrl = URL.createObjectURL(blob);
        onSuccess?.(blob, objUrl);
        onClose();
      },
      "image/png"
    );
  }

  /* ── File selected ────────────────────────────────────────────────────── */
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    // Enforce size limit (10 MB)
    if (file.size > 10 * 1024 * 1024) {
      setError("File is too large. Please upload an image under 10 MB.");
      return;
    }

    // Both avatar and banner enter the edit phase for cropping
    const objUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      // Enforce minimum dimensions for banner uploads
      if (isBanner && (img.naturalWidth < 680 || img.naturalHeight < 240)) {
        URL.revokeObjectURL(objUrl);
        setError(
          `Image is too small. Banner images must be at least 680×240 pixels (uploaded: ${img.naturalWidth}×${img.naturalHeight}).`
        );
        return;
      }

      imgRef.current = img;
      const mz = isBanner
        ? Math.max(CROP_BANNER_W / img.naturalWidth, CROP_BANNER_H / img.naturalHeight)
        : Math.max((CROP_RADIUS * 2) / img.naturalWidth, (CROP_RADIUS * 2) / img.naturalHeight);
      setMinZoom(mz);
      setZoom(mz);
      setRotation(0);
      setPanX(0);
      setPanY(0);
      setEditObjUrl(objUrl);
      setPhase("edit");
      requestAnimationFrame(() => {
        if (canvasRef.current && imgRef.current) {
          renderCropCanvas(canvasRef.current, imgRef.current, mz, 0, 0, 0, isBanner);
        }
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setError("Could not load image. Please try a different file.");
    };
    img.src = objUrl;
  }

  /* ── Canvas mouse drag ────────────────────────────────────────────────── */
  function onMouseDown(e: ReactMouseEvent<HTMLCanvasElement>) {
    e.preventDefault();
    setIsDragging(true);
    dragRef.current = { x: e.clientX, y: e.clientY };
  }

  function onMouseMove(e: ReactMouseEvent<HTMLCanvasElement>) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    setPanX((p) => p + dx);
    setPanY((p) => p + dy);
  }

  function onMouseUp() {
    dragRef.current = null;
    setIsDragging(false);
  }

  if (!isOpen) return null;

  /* ── Edit phase ───────────────────────────────────────────────────────── */
  if (phase === "edit") {
    return (
      <div
        className={styles.overlay}
        onClick={() => { cancelEdit(); onClose(); }}
        role="dialog"
        aria-modal="true"
        aria-label="Edit image"
      >
        <div className={styles.editDialog} onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className={styles.header}>
            <h2 className={styles.title}>Edit Image</h2>
            <button className={styles.closeBtn} onClick={() => { cancelEdit(); onClose(); }} aria-label="Close">
              <CloseIcon width={18} height={18} />
            </button>
          </div>

          {/* Canvas — fills dialog width */}
          <div className={styles.cropWrapper}>
            <canvas
              ref={canvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              className={`${styles.cropCanvas} ${isDragging ? styles.cropCanvasDragging : ""}`}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={onMouseUp}
            />
          </div>

          {/* Zoom + Rotate row */}
          <div className={styles.zoomRow}>
            {/* Small image icon */}
            <svg className={styles.zoomIconSm} viewBox="0 0 24 24" width={16} height={16} fill="currentColor" aria-hidden>
              <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2ZM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5Z"/>
            </svg>
            <input
              type="range"
              min={minZoom}
              max={minZoom * 3}
              step={0.001}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className={styles.zoomSlider}
              aria-label="Zoom"
            />
            {/* Large image icon */}
            <svg className={styles.zoomIconLg} viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden>
              <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2ZM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5Z"/>
            </svg>
            {/* Rotate button — circular, right of slider */}
            <button
              type="button"
              className={styles.rotateBtn}
              onClick={() => setRotation((r) => (r + 90) % 360)}
              aria-label="Rotate 90 degrees clockwise"
              title="Rotate"
            >
              <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor" aria-hidden>
                <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
              </svg>
            </button>
          </div>

          {/* Error */}
          {error && <div className={styles.errorMsg}>{error}</div>}

          {/* Nitro footer — same as select phase */}
          <div className={styles.footer}>
            <span className={styles.footerText}>
              {isBanner ? "Customize your banner with" : "Animate your avatar with"}{" "}
              <span className={styles.footerNitroLink}>Nitro</span>
            </span>
            <button className={styles.getNitroBtn} disabled aria-label="Get Nitro">
              <NitroIcon width={16} height={16} />
              <span>Get Nitro</span>
            </button>
          </div>

          {/* Bottom bar: Reset (left) | Cancel + Apply (right) */}
          <div className={styles.editFooter}>
            <button type="button" className={styles.resetLinkBtn} onClick={resetEdit}>
              Reset
            </button>
            <div className={styles.editFooterRight}>
              <button type="button" className={styles.cancelBtn} onClick={cancelEdit}>
                Cancel
              </button>
              <button
                type="button"
                className={styles.applyBtn}
                onClick={handleApply}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ── Select phase ─────────────────────────────────────────────────────── */
  return (
    <div className={styles.overlay} onClick={onClose} role="dialog" aria-modal="true">
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className={styles.header}>
          <h2 className={styles.title}>Select an Image</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close dialog">
            <CloseIcon width={18} height={18} />
          </button>
        </div>

        {/* Body — upload zone + disabled GIF grid */}
        <div className={styles.body}>
          <button
            type="button"
            className={styles.uploadZone}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload image from your device"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              className={styles.hiddenInput}
              onChange={handleFileChange}
              tabIndex={-1}
            />
            <UploadImageIcon className={styles.uploadIcon} width={30} height={30} />
            <span className={styles.uploadLabel}>Upload Image</span>
          </button>

          <div className={styles.gifSection} aria-disabled="true">
            <div className={styles.gifGrid}>
              <div className={`${styles.gifCell} ${styles.gifCell1}`} />
              <div className={`${styles.gifCell} ${styles.gifCell2}`} />
              <div className={`${styles.gifCell} ${styles.gifCell3}`} />
              <div className={`${styles.gifCell} ${styles.gifCell4}`} />
            </div>
            <div className={styles.gifOverlay}>
              <GifCircleIcon className={styles.gifOverlayIcon} width={20} height={20} />
              <span className={styles.gifOverlayText}>Choose GIF</span>
            </div>
          </div>
        </div>

        {error && <div className={styles.errorMsg}>{error}</div>}

        {isBanner && (
          <div className={styles.bannerHint}>
            Upload a PNG, JPG, or GIF under 10MB. Images should be at least 680x240.
          </div>
        )}

        {!isBanner && (
          <div className={styles.recentSection}>
            <div className={styles.recentTitle}>Recent Avatars</div>
            <div className={styles.recentDesc}>Access your 6 most recent avatar uploads.</div>
            <div className={styles.recentRow}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className={styles.recentAvatar}>
                  {i === 0 && currentAvatarUrl ? (
                    <Image
                      src={currentAvatarUrl}
                      alt="Current avatar"
                      width={56}
                      height={56}
                      className={styles.recentAvatarImg}
                    />
                  ) : (
                    <div className={styles.recentAvatarEmpty}>
                      <DefaultAvatarIcon
                        className={styles.recentAvatarSilhouette}
                        width={28}
                        height={28}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className={styles.footer}>
          <span className={styles.footerText}>
            {isBanner ? "Customize your banner with" : "Animate your avatar with"}{" "}
            <span className={styles.footerNitroLink}>Nitro</span>
          </span>
          <button className={styles.getNitroBtn} disabled aria-label="Get Nitro">
            <NitroIcon width={16} height={16} />
            <span>Get Nitro</span>
          </button>
        </div>
      </div>
    </div>
  );
}
