"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { CROP_FRAME_SIZE, renderCroppedImage } from "@/lib/cropImage";
import { emojiSlotsForBoostLevel } from "@/lib/boostTiers";
import type { Guild } from "@/lib/discord";
import Button from "@/components/common/Button";
import GuildIcon from "@/components/common/GuildIcon";
import Select, { type SelectOption } from "@/components/common/Select";
import {
  CloseIcon,
  FlipIcon,
  RestoreIcon,
  RotateIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import DiscardEmojiDialog from "../EditEmojiModal/DiscardEmojiDialog";
import shell from "../EditEmojiModal/EditEmojiModal.module.css";
import styles from "./AddEmojiModal.module.css";

interface Props {
  /** The freshly-picked image file the user wants to upload. */
  file: File;
  /** Default-selected destination guild (the server the user is on). */
  defaultServerId: number;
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
  const max = (CROP_FRAME_SIZE * (zoom - 1)) / 2;
  return {
    x: Math.max(-max, Math.min(max, pan.x)),
    y: Math.max(-max, Math.min(max, pan.y)),
  };
}

/** Strip extension + sanitize so the resulting string fits Discord's 2-32 char shortcode rule. */
function fileNameToShortcode(fileName: string): string {
  const noExt = fileName.replace(/\.[^.]+$/, "");
  // Discord allows letters, digits, and underscores.
  const cleaned = noExt.replace(/[^A-Za-z0-9_]/g, "_").replace(/_+/g, "_");
  return cleaned.slice(0, 32);
}

/**
 * Add-emoji dialog. Mirrors the Edit dialog's editor + sidebar, plus an
 * "Upload to *" guild picker (defaults to the server the user is currently
 * editing). Finish uploads the cropped image and POSTs a new emoji row.
 */
export default function AddEmojiModal({ file, defaultServerId, onClose }: Props) {
  // Hold the blob URL in state, NOT useMemo: under React 19 + reactStrictMode
  // the useMemo+useEffect pair runs cleanup mid-mount and revokes the URL while
  // it's still referenced by the DOM, leaving every `<Image>` rendering a dead
  // src. Creating the URL inside an effect means the URL only ever reaches the
  // DOM after the mount that owns it, so the strict-mode first-pass cleanup
  // doesn't poison it.
  const [objectUrl, setObjectUrl] = useState<string>("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // — Form state —
  const [name, setName] = useState(() => fileNameToShortcode(file.name));
  const [targetServerId, setTargetServerId] = useState<number>(defaultServerId);
  const [pan, setPan] = useState<Pan>(ZERO_PAN);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [rotation, setRotation] = useState(0);
  const [flip, setFlip] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDiscard, setShowDiscard] = useState(false);

  // — Server list for the picker —
  const { data: guilds } = useSWR<Guild[]>(GUILD_ENDPOINTS.list, fetcher);
  const serverOptions: SelectOption[] = useMemo(() => {
    return (guilds ?? []).map((g) => ({
      value: String(g.server_id),
      label: g.name,
      icon: <GuildIcon name={g.name} iconUrl={g.icon_url} size={24} />,
      caption: `${emojiSlotsForBoostLevel(g.boost_level)} slots`,
    }));
  }, [guilds]);

  // — Dirty / discard — anything you tweak in the dialog counts.
  useEffect(() => {
    setPan((p) => clampPan(p, zoom));
  }, [zoom]);

  const dirty = true; // a fresh add-flow always has unsaved progress

  const requestClose = useCallback(() => {
    if (saving) return;
    if (dirty) setShowDiscard(true);
    else onClose();
  }, [dirty, saving, onClose]);

  useEscapeKey(() => {
    if (!showDiscard) requestClose();
  });

  // — Drag handlers (same logic as the Edit dialog) —
  const dragRef = useRef<{ startMouse: Pan; startPan: Pan } | null>(null);
  const [dragging, setDragging] = useState(false);

  const onMouseDown = (e: React.MouseEvent) => {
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
  const transformDirty =
    pan.x !== 0 || pan.y !== 0 || zoom !== MIN_ZOOM || rotation !== 0 || flip;

  // — Save —
  async function onFinish() {
    if (saving) return;
    if (name.trim().length < 2) return;
    if (!objectUrl) return; // effect hasn't run yet — wait for it
    setSaving(true);
    setErrorMsg(null);
    try {
      // Bake the transformed image to a PNG blob, then upload + create in one
      // multipart round-trip. The endpoint stores the file under
      // `frontend/public/images/emojis/` so `next/image` can optimize it.
      const blob = await renderCroppedImage(objectUrl, { pan, zoom, rotation, flip });
      const fd = new FormData();
      fd.append("file", new File([blob], `${name.trim()}.png`, { type: "image/png" }));
      fd.append("name", name.trim());
      await mutationFetcher(GUILD_ENDPOINTS.emojiUpload(targetServerId), {
        method: "POST",
        body: fd,
      });
      await mutate(GUILD_ENDPOINTS.emojis(targetServerId));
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
        className={shell.overlay}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-emoji-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
      >
        <div className={shell.modal}>
          {/* ── Header ───────────────────────────────────────────── */}
          <button
            type="button"
            className={`${shell.headerIconBtn} ${shell.headerClose}`}
            onClick={requestClose}
            aria-label="Close"
          >
            <CloseIcon width={20} height={20} />
          </button>
          <h1 id="add-emoji-title" className={shell.title}>
            Add Emoji
          </h1>
          <button
            type="button"
            className={`${shell.headerIconBtn} ${shell.headerReset}`}
            onClick={onReset}
            aria-label="Reset image edits"
            disabled={!transformDirty}
          >
            <RestoreIcon width={20} height={20} />
          </button>

          <div className={shell.body}>
            {/* ── Editor pane ────────────────────────────────────── */}
            <div
              className={shell.editor}
              onMouseDown={onMouseDown}
              style={{ cursor: zoom === MIN_ZOOM ? "default" : dragging ? "grabbing" : "grab" }}
            >
              <div className={shell.stage}>
                {objectUrl && (
                  <Image
                    src={objectUrl}
                    alt=""
                    width={CROP_FRAME_SIZE}
                    height={CROP_FRAME_SIZE}
                    className={shell.cropImg}
                    style={{ transform: transformCss }}
                    draggable={false}
                    unoptimized
                  />
                )}
              </div>
              <span className={shell.frameOverlay} aria-hidden="true" />
              <span className={shell.frameBorder} aria-hidden="true" />

              <p className={shell.repositionHint}>Drag image to reposition</p>

              <div className={shell.toolbar} data-no-drag>
                <button
                  type="button"
                  className={`${shell.toolbarBtn} ${rotation !== 0 ? shell.toolbarBtnActive : ""}`}
                  onClick={onRotate}
                  aria-label="Rotate 90°"
                  aria-pressed={rotation !== 0}
                >
                  <RotateIcon width={20} height={20} />
                </button>
                <button
                  type="button"
                  className={`${shell.toolbarBtn} ${flip ? shell.toolbarBtnActive : ""}`}
                  onClick={onFlip}
                  aria-label="Flip horizontally"
                  aria-pressed={flip}
                >
                  <FlipIcon width={20} height={20} />
                </button>
                <span className={shell.toolbarDivider} aria-hidden="true" />
                <span className={shell.toolbarIcon} aria-hidden="true">
                  <ZoomOutIcon width={18} height={18} />
                </span>
                <input
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className={shell.zoomSlider}
                  aria-label="Zoom"
                />
                <span className={shell.toolbarIcon} aria-hidden="true">
                  <ZoomInIcon width={18} height={18} />
                </span>
              </div>
            </div>

            {/* ── Sidebar ────────────────────────────────────────── */}
            <aside className={shell.sidebar}>
              <div className={shell.previewBlock}>
                <p className={shell.previewLabel}>Preview</p>
                <div className={shell.previewRow}>
                  <div className={shell.previewTile}>
                    <div className={shell.reactionPill}>
                      <div className={shell.reactionFrame}>
                        <div className={shell.previewScaleSm}>
                          {objectUrl && (
                            <Image
                              src={objectUrl}
                              alt=""
                              width={CROP_FRAME_SIZE}
                              height={CROP_FRAME_SIZE}
                              className={shell.cropImg}
                              style={{ transform: transformCss }}
                              draggable={false}
                              unoptimized
                            />
                          )}
                        </div>
                      </div>
                      <span className={shell.reactionCount}>6</span>
                    </div>
                  </div>
                  <div className={shell.previewTile}>
                    <div className={shell.previewFrameLg}>
                      <div className={shell.previewScaleLg}>
                        {objectUrl && (
                          <Image
                            src={objectUrl}
                            alt=""
                            width={CROP_FRAME_SIZE}
                            height={CROP_FRAME_SIZE}
                            className={shell.cropImg}
                            style={{ transform: transformCss }}
                            draggable={false}
                            unoptimized
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className={shell.nameBlock}>
                <label className={shell.nameLabel} htmlFor="add-emoji-name">
                  Emoji name <span className={shell.requiredStar}>*</span>
                </label>
                <div className={shell.nameInputWrap}>
                  <input
                    id="add-emoji-name"
                    className={shell.nameInput}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={32}
                    minLength={2}
                    required
                  />
                  {name.length > 0 && (
                    <button
                      type="button"
                      className={styles.clearBtn}
                      onClick={() => setName("")}
                      aria-label="Clear emoji name"
                    >
                      <CloseIcon width={16} height={16} />
                    </button>
                  )}
                </div>
              </div>

              <div className={shell.nameBlock}>
                <label className={shell.nameLabel} htmlFor="add-emoji-target">
                  Upload to <span className={shell.requiredStar}>*</span>
                </label>
                <Select
                  value={String(targetServerId)}
                  options={serverOptions}
                  onChange={(next) => setTargetServerId(Number(next))}
                  ariaLabel="Upload to"
                />
              </div>

              {errorMsg && <div className={shell.errorMsg} role="alert">{errorMsg}</div>}

              <div className={shell.finishWrap}>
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
