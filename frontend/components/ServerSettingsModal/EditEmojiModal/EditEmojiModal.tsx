"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { mutate } from "swr";
import { mutationFetcher, uploadFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, UPLOAD_ENDPOINTS } from "@/api/endpoints";
import { CROP_FRAME_SIZE, renderCroppedImage } from "@/lib/cropImage";
import Button from "@/components/common/Button";
import {
  CloseIcon,
  FlipIcon,
  RestoreIcon,
  RotateIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import DiscardEmojiDialog from "./DiscardEmojiDialog";
import styles from "./EditEmojiModal.module.css";

interface EmojiInput {
  emoji_id: number;
  name: string;
  image_url: string;
  is_animated: number;
}

interface Props {
  /** The emoji being edited (modal renders only when not null). */
  emoji: EmojiInput;
  /** Guild containing the emoji (needed for the PATCH endpoint). */
  serverId: number;
  /** Close the dialog. Called when Finish succeeds OR the user confirms discard. */
  onClose: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

interface Pan {
  x: number;
  y: number;
}

const ZERO_PAN: Pan = { x: 0, y: 0 };

function clampPan(pan: Pan, zoom: number): Pan {
  // At zoom=1 the image exactly covers the frame, so no panning is possible.
  // At higher zoom, the image overflows by (frame * (zoom - 1)) on each axis,
  // half on each side, so max pan in either direction is that overflow / 2.
  const max = (CROP_FRAME_SIZE * (zoom - 1)) / 2;
  return {
    x: Math.max(-max, Math.min(max, pan.x)),
    y: Math.max(-max, Math.min(max, pan.y)),
  };
}

/**
 * Edit-emoji dialog. Hosts a real drag-pan + zoom + 90° rotate + flip image
 * editor in a 288 × 288 crop window, with live preview tiles in the sidebar.
 * Finish renders the transformed image to a PNG via canvas, uploads it through
 * the existing `/api/uploads/images` endpoint, then PATCHes the emoji row
 * with the new url (and name, if the user edited it).
 *
 * If the user tries to close with unsaved name OR transform changes, a
 * `DiscardEmojiDialog` overlay confirms the discard.
 */
export default function EditEmojiModal({ emoji, serverId, onClose }: Props) {
  // — Form state —
  const [name, setName] = useState(emoji.name);
  const [pan, setPan] = useState<Pan>(ZERO_PAN);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [rotation, setRotation] = useState(0);
  const [flip, setFlip] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDiscard, setShowDiscard] = useState(false);

  // Re-initialise when a different emoji opens.
  useEffect(() => {
    setName(emoji.name);
    setPan(ZERO_PAN);
    setZoom(MIN_ZOOM);
    setRotation(0);
    setFlip(false);
    setSaving(false);
    setErrorMsg(null);
    setShowDiscard(false);
  }, [emoji.emoji_id, emoji.name]);

  // Re-clamp pan whenever zoom decreases past the current pan bounds.
  useEffect(() => {
    setPan((p) => clampPan(p, zoom));
  }, [zoom]);

  // — Dirty / discard tracking —
  const nameDirty = name.trim() !== emoji.name;
  const transformDirty =
    pan.x !== 0 || pan.y !== 0 || zoom !== MIN_ZOOM || rotation !== 0 || flip;
  const dirty = nameDirty || transformDirty;

  const requestClose = useCallback(() => {
    if (saving) return;
    if (dirty) setShowDiscard(true);
    else onClose();
  }, [dirty, saving, onClose]);

  useEscapeKey(() => {
    if (!showDiscard) requestClose();
  });

  // — Drag handlers —
  const dragRef = useRef<{ startMouse: Pan; startPan: Pan } | null>(null);
  const [dragging, setDragging] = useState(false);

  const onMouseDown = (e: React.MouseEvent) => {
    // Skip drag if the click landed on a control inside the editor (toolbar,
    // header buttons, etc) — those carry `data-no-drag` so their clicks reach
    // their own onClick handlers without getting eaten by the drag handler.
    if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
    if (zoom === MIN_ZOOM) return;
    e.preventDefault();
    dragRef.current = {
      startMouse: { x: e.clientX, y: e.clientY },
      startPan: pan,
    };
    setDragging(true);
  };

  useEffect(() => {
    if (!dragging) return;
    function onMove(e: MouseEvent) {
      const ref = dragRef.current;
      if (!ref) return;
      const dx = e.clientX - ref.startMouse.x;
      const dy = e.clientY - ref.startMouse.y;
      setPan(clampPan({ x: ref.startPan.x + dx, y: ref.startPan.y + dy }, zoom));
    }
    function onUp() {
      setDragging(false);
      dragRef.current = null;
    }
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, [dragging, zoom]);

  // — Transform string (used by the editor image AND the preview tiles) —
  const transformCss = useMemo(
    () =>
      `translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${zoom}) scaleX(${flip ? -1 : 1})`,
    [pan, rotation, zoom, flip],
  );

  // — Toolbar actions —
  const onRotate = () => setRotation((r) => (r + 90) % 360);
  const onFlip = () => setFlip((f) => !f);
  const onReset = () => {
    setPan(ZERO_PAN);
    setZoom(MIN_ZOOM);
    setRotation(0);
    setFlip(false);
  };

  // — Save —
  async function onFinish() {
    if (saving) return;
    if (!dirty) {
      onClose();
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const body: Record<string, string> = {};
      if (nameDirty) body.name = name.trim();
      if (transformDirty) {
        const blob = await renderCroppedImage(emoji.image_url, {
          pan,
          zoom,
          rotation,
          flip,
        });
        const file = new File([blob], `${emoji.name}.png`, { type: "image/png" });
        const res = await uploadFetcher<{ url: string }>(UPLOAD_ENDPOINTS.images, file);
        body.image_url = res.url;
      }
      await mutationFetcher(GUILD_ENDPOINTS.emoji(serverId, emoji.emoji_id), {
        method: "PATCH",
        body,
      });
      await mutate(GUILD_ENDPOINTS.emojis(serverId));
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `Couldn't save: ${err.message}` : "Couldn't save changes.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className={styles.overlay}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-emoji-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
      >
        <div className={styles.modal}>
          {/* ── Header ───────────────────────────────────────────── */}
          <button
            type="button"
            className={`${styles.headerIconBtn} ${styles.headerClose}`}
            onClick={requestClose}
            aria-label="Close"
          >
            <CloseIcon width={20} height={20} />
          </button>
          <h1 id="edit-emoji-title" className={styles.title}>
            Edit Emoji
          </h1>
          <button
            type="button"
            className={`${styles.headerIconBtn} ${styles.headerReset}`}
            onClick={onReset}
            aria-label="Reset image edits"
            disabled={!transformDirty}
          >
            <RestoreIcon width={20} height={20} />
          </button>

          <div className={styles.body}>
            {/* ── Editor pane ────────────────────────────────────── */}
            <div
              className={styles.editor}
              onMouseDown={onMouseDown}
              style={{ cursor: zoom === MIN_ZOOM ? "default" : dragging ? "grabbing" : "grab" }}
            >
              {/* Image stage — 288×288 anchor centred in the pane. Children can
                  visually overflow so the image keeps rendering past the
                  white-bordered crop frame (dimmed by the overlay below). */}
              <div className={styles.stage}>
                <Image
                  src={emoji.image_url}
                  alt=""
                  width={CROP_FRAME_SIZE}
                  height={CROP_FRAME_SIZE}
                  className={styles.cropImg}
                  style={{ transform: transformCss }}
                  draggable={false}
                  unoptimized={emoji.is_animated === 1}
                />
              </div>
              {/* Dim everything outside the 288×288 frame via a huge outset shadow. */}
              <span className={styles.frameOverlay} aria-hidden="true" />
              {/* White 1.78px crop frame border (sits on top of the overlay). */}
              <span className={styles.frameBorder} aria-hidden="true" />

              <p className={styles.repositionHint}>Drag image to reposition</p>

              {/* Floating toolbar — `data-no-drag` keeps the editor's drag
                  handler from kicking in on clicks here. Click/mousedown still
                  bubble normally so the buttons + range slider work. */}
              <div className={styles.toolbar} data-no-drag>
                <button
                  type="button"
                  className={`${styles.toolbarBtn} ${rotation !== 0 ? styles.toolbarBtnActive : ""}`}
                  onClick={onRotate}
                  aria-label="Rotate 90°"
                  aria-pressed={rotation !== 0}
                >
                  <RotateIcon width={20} height={20} />
                </button>
                <button
                  type="button"
                  className={`${styles.toolbarBtn} ${flip ? styles.toolbarBtnActive : ""}`}
                  onClick={onFlip}
                  aria-label="Flip horizontally"
                  aria-pressed={flip}
                >
                  <FlipIcon width={20} height={20} />
                </button>
                <span className={styles.toolbarDivider} aria-hidden="true" />
                <span className={styles.toolbarIcon} aria-hidden="true">
                  <ZoomOutIcon width={18} height={18} />
                </span>
                <input
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className={styles.zoomSlider}
                  aria-label="Zoom"
                />
                <span className={styles.toolbarIcon} aria-hidden="true">
                  <ZoomInIcon width={18} height={18} />
                </span>
              </div>
            </div>

            {/* ── Sidebar ────────────────────────────────────────── */}
            <aside className={styles.sidebar}>
              <div className={styles.previewBlock}>
                <p className={styles.previewLabel}>Preview</p>
                <div className={styles.previewRow}>
                  <div className={styles.previewTile}>
                    <div className={styles.reactionPill}>
                      <div className={styles.reactionFrame}>
                        <div className={styles.previewScaleSm}>
                          <Image
                            src={emoji.image_url}
                            alt=""
                            width={CROP_FRAME_SIZE}
                            height={CROP_FRAME_SIZE}
                            className={styles.cropImg}
                            style={{ transform: transformCss }}
                            draggable={false}
                            unoptimized={emoji.is_animated === 1}
                          />
                        </div>
                      </div>
                      <span className={styles.reactionCount}>6</span>
                    </div>
                  </div>
                  <div className={styles.previewTile}>
                    <div className={styles.previewFrameLg}>
                      <div className={styles.previewScaleLg}>
                        <Image
                          src={emoji.image_url}
                          alt=""
                          width={CROP_FRAME_SIZE}
                          height={CROP_FRAME_SIZE}
                          className={styles.cropImg}
                          style={{ transform: transformCss }}
                          draggable={false}
                          unoptimized={emoji.is_animated === 1}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.nameBlock}>
                <label className={styles.nameLabel} htmlFor="edit-emoji-name">
                  Emoji name <span className={styles.requiredStar}>*</span>
                </label>
                <div className={styles.nameInputWrap}>
                  <input
                    id="edit-emoji-name"
                    className={styles.nameInput}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={32}
                    minLength={2}
                    required
                  />
                </div>
              </div>

              {errorMsg && <div className={styles.errorMsg} role="alert">{errorMsg}</div>}

              <div className={styles.finishWrap}>
                <Button
                  variant="primary"
                  onClick={onFinish}
                  disabled={saving || name.trim().length < 2}
                >
                  {saving ? "Saving…" : "Finish"}
                </Button>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {showDiscard && (
        <DiscardEmojiDialog
          onKeepEditing={() => setShowDiscard(false)}
          onDiscard={() => {
            setShowDiscard(false);
            onClose();
          }}
        />
      )}
    </>
  );
}
