"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/icons";
import styles from "./EditImageModal.module.css";

interface Props {
  /** Image source — data URL or asset path. */
  src: string;
  /** True if the source is a video element (e.g. .webm GIF). */
  isVideo?: boolean;
  onClose: () => void;
  /** Caller receives the chosen icon. For static images we rasterize the
   *  circular crop to a fresh PNG data URL. For videos we return the original
   *  URL unchanged plus the transform metadata so the avatar can replay the
   *  GIF in a scaled crop wrapper — animation is preserved. */
  onApply: (result: {
    src: string;
    isVideo: boolean;
    zoom: number;
    rotation: number;
    tx: number;
    ty: number;
  }) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const STAGE = 320;
const CROP_SIZE = 200;
/** Visible empty margin between the stage edge and the image. */
const PADDING = 30;
/** Inner area the image is laid out into (stage minus padding on each side). */
const INNER = STAGE - 2 * PADDING;

/**
 * Discord-style icon cropper. The 200px circular crop selector is fixed at the
 * stage center; the user pans the source image (with optional zoom and 90°
 * rotation) so a different region falls under the crop. On Apply:
 *   - Static images: rasterize the (transformed) source to a canvas and carve
 *     out the circular region as a PNG data URL.
 *   - Videos / GIFs: skip rasterization (which would freeze the animation) and
 *     hand back the original source + transform so the avatar can replay it.
 */
export default function EditImageModal({ src, isVideo = false, onClose, onApply }: Props) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);

  // Preload static images to read natural dimensions; videos report theirs via
  // onLoadedMetadata on the rendered element below.
  useEffect(() => {
    if (isVideo) return;
    const img = new window.Image();
    img.onload = () => setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = src;
  }, [src, isVideo]);

  // Minimum zoom: scale at which the image's smaller dimension equals
  // CROP_SIZE — the most zoomed-out view that still keeps the crop circle
  // fully inside the image. For a square 1024×1024 image, this is well
  // below 1 (image rendered tiny relative to the stage, giving plenty of
  // context room around the crop); for a portrait image whose contain-fit
  // smaller dim is < CROP_SIZE, this is > 1. Either way the floor is "the
  // crop circle just fits".
  const minZoom = useMemo(() => {
    if (!naturalDims) return MIN_ZOOM;
    const containRatio = Math.min(
      INNER / naturalDims.w,
      INNER / naturalDims.h,
    );
    const drawSmallAtZoom1 =
      Math.min(naturalDims.w, naturalDims.h) * containRatio;
    if (drawSmallAtZoom1 <= 0) return MIN_ZOOM;
    return CROP_SIZE / drawSmallAtZoom1;
  }, [naturalDims]);

  // When the image first loads (or rotation flips orientation), snap the
  // current zoom up to minZoom if it's below it. Prevents the crop from
  // peeking outside non-square images at the contain-fit baseline.
  useEffect(() => {
    setZoom((z) => (z < minZoom ? minZoom : z));
  }, [minZoom]);

  // Drag bound — keep the circular crop fully INSIDE the image at all times.
  // Per axis the image may only pan until the crop's edge reaches the image's
  // edge: |t| ≤ (drawSize − CROP_SIZE) / 2. (The looser (draw + CROP)/2 range
  // would let the crop slide past the image edge onto empty/dim area, which
  // Discord doesn't allow.) `minZoom` guarantees drawSize ≥ CROP_SIZE on the
  // smaller axis, so this never goes negative for the limiting dimension;
  // clamp at 0 defensively for the other axis under extreme aspect ratios.
  const bounds = useMemo(() => {
    if (!naturalDims) return { maxX: 0, maxY: 0 };
    const ratio = Math.min(INNER / naturalDims.w, INNER / naturalDims.h);
    let drawW = naturalDims.w * ratio * zoom;
    let drawH = naturalDims.h * ratio * zoom;
    if (Math.abs(rotation % 180) === 90) {
      [drawW, drawH] = [drawH, drawW];
    }
    return {
      maxX: Math.max(0, (drawW - CROP_SIZE) / 2),
      maxY: Math.max(0, (drawH - CROP_SIZE) / 2),
    };
  }, [naturalDims, zoom, rotation]);

  // If zoom shrinks or rotation flips orientation, snap the current pan back
  // inside the new bounds so the crop circle never sits outside the image.
  useEffect(() => {
    setTx((t) => Math.max(-bounds.maxX, Math.min(bounds.maxX, t)));
    setTy((t) => Math.max(-bounds.maxY, Math.min(bounds.maxY, t)));
  }, [bounds]);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Only the primary (usually left) mouse button initiates a drag.
      // Touch and pen `button` is 0 with `buttons & 1` set on real contact,
      // so the same check covers them.
      if (e.button !== 0) return;
      e.preventDefault();
      (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: tx,
        origY: ty,
      };
    },
    [tx, ty],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      // `dragRef` is the only flag — set on pointerdown, cleared on
      // pointerup / cancel / leave. Don't second-guess via `e.buttons`:
      // trackpad / touch / pen handlers report `buttons` inconsistently
      // mid-gesture and we end up aborting drags that should keep going.
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setTx(Math.max(-bounds.maxX, Math.min(bounds.maxX, d.origX + dx)));
      setTy(Math.max(-bounds.maxY, Math.min(bounds.maxY, d.origY + dy)));
    },
    [bounds],
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  }, []);

  const handlePointerLeave = useCallback(() => {
    // Final safety net: if the cursor leaves the drag surface (e.g. modal
    // closed mid-drag, browser tab switched), drop any stale drag state so
    // a subsequent hover-only re-entry doesn't keep panning.
    dragRef.current = null;
  }, []);

  async function handleApply() {
    if (isVideo) {
      // Skip canvas — drawing a single video frame would freeze the GIF.
      // The caller renders the video inside a scaled crop wrapper.
      onApply({ src, isVideo: true, zoom, rotation, tx, ty });
      return;
    }

    const stageCanvas = document.createElement("canvas");
    stageCanvas.width = STAGE;
    stageCanvas.height = STAGE;
    const sctx = stageCanvas.getContext("2d");
    if (!sctx) return;

    const img = new window.Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image load failed"));
      img.src = src;
    });
    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    if (!srcW || !srcH) return;

    // object-fit: contain into the padded INNER box — matches the on-screen
    // preview so the rasterized output mirrors what the user sees.
    const ratio = Math.min(INNER / srcW, INNER / srcH);
    const drawW = srcW * ratio;
    const drawH = srcH * ratio;

    sctx.save();
    sctx.translate(STAGE / 2 + tx, STAGE / 2 + ty);
    sctx.scale(zoom, zoom);
    sctx.rotate((rotation * Math.PI) / 180);
    sctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    sctx.restore();

    const cropX = (STAGE - CROP_SIZE) / 2;
    const cropY = (STAGE - CROP_SIZE) / 2;
    const out = document.createElement("canvas");
    out.width = CROP_SIZE;
    out.height = CROP_SIZE;
    const octx = out.getContext("2d");
    if (!octx) return;
    octx.save();
    octx.beginPath();
    octx.arc(CROP_SIZE / 2, CROP_SIZE / 2, CROP_SIZE / 2, 0, Math.PI * 2);
    octx.closePath();
    octx.clip();
    octx.drawImage(stageCanvas, cropX, cropY, CROP_SIZE, CROP_SIZE, 0, 0, CROP_SIZE, CROP_SIZE);
    octx.restore();

    onApply({ src: out.toDataURL("image/png"), isVideo: false, zoom, rotation, tx, ty });
  }

  function handleReset() {
    // Reset zoom to the minimum that keeps the crop inside the image (1
    // for square / wider-than-200 assets; bumped for narrower ones).
    setZoom(minZoom);
    setRotation(0);
    setTx(0);
    setTy(0);
  }

  if (typeof document === "undefined") return null;

  const transform = `translate(${tx}px, ${ty}px) scale(${zoom}) rotate(${rotation}deg)`;
  const cropOffset = (STAGE - CROP_SIZE) / 2;

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Edit Image"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <h2 className={styles.title}>Edit Image</h2>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <div className={styles.stage}>
          <div
            className={styles.media}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerLeave}
          >
            {isVideo ? (
              <video
                ref={videoRef}
                className={styles.mediaInner}
                src={src}
                autoPlay
                loop
                muted
                playsInline
                onLoadedMetadata={() => {
                  const v = videoRef.current;
                  if (v?.videoWidth && v?.videoHeight) {
                    setNaturalDims({ w: v.videoWidth, h: v.videoHeight });
                  }
                }}
                style={{ transform }}
              />
            ) : (
              <div
                className={styles.mediaInner}
                style={{
                  backgroundImage: `url(${src})`,
                  transform,
                }}
              />
            )}
            <div
              className={styles.crop}
              style={{
                left: cropOffset,
                top: cropOffset,
                width: CROP_SIZE,
                height: CROP_SIZE,
              }}
              aria-hidden="true"
            />
          </div>
        </div>

        <div className={styles.controls}>
          <span className={styles.smallIcon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 5H5c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 12H5V7h14v10zm-7-3l-2-2-3 4h12l-4-5z" />
            </svg>
          </span>
          <input
            type="range"
            min={minZoom}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className={styles.slider}
            aria-label="Zoom"
          />
          <span className={styles.largeIcon} aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 5H5c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 12H5V7h14v10zm-7-3l-2-2-3 4h12l-4-5z" />
            </svg>
          </span>
          <button
            type="button"
            className={styles.rotateBtn}
            aria-label="Rotate"
            onClick={() => setRotation((r) => (r + 90) % 360)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M15.55 5.55L11 1v3.07C7.06 4.56 4 7.92 4 12s3.05 7.44 7 7.93v-2.02c-2.84-.48-5-2.94-5-5.91s2.16-5.43 5-5.91V10l4.55-4.45zM19.93 11c-.17-1.39-.72-2.73-1.62-3.89l-1.42 1.42c.54.75.88 1.6 1.02 2.47h2.02zM13 17.9v2.02c1.39-.17 2.74-.72 3.9-1.61l-1.44-1.44c-.75.54-1.59.89-2.46 1.03zm3.89-2.42l1.42 1.41c.9-1.16 1.45-2.5 1.62-3.89h-2.02c-.14.87-.48 1.72-1.02 2.48z" />
            </svg>
          </button>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.resetBtn} onClick={handleReset}>
            Reset
          </button>
          <div className={styles.footerActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.applyBtn}
              onClick={() => void handleApply()}
            >
              Apply
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
