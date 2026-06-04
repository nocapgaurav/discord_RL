"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Avatar from "@/components/common/Avatar";
import {
  CloseIcon,
  ForwardIcon,
  MoreIcon,
  ExternalLinkIcon,
  ZoomInIcon,
} from "@/components/icons";
import { formatMessageTimestamp } from "@/lib/time";
import styles from "./ImageViewerModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  alt?: string;
  fileName?: string;
  width?: number | null;
  height?: number | null;
  /** Author block shown at the top-left, matching Discord's lightbox header. */
  authorName?: string;
  authorAvatarUrl?: string | null;
  authorSeed?: number;
  authorColor?: string | null;
  /** ISO-8601 timestamp of the source message — rendered as a relative line. */
  timestamp?: string | null;
  /** Triggered by the "Forward" toolbar button — parent opens its ForwardModal. */
  onForward?: () => void;
}

// Discord cycles through these zoom levels on each click of the magnifier /
// the image itself: 1× → 1.5× → 2× → 3× → back to 1×.
const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;

/**
 * Discord-style image lightbox. Dark surface (NOT a translucent overlay),
 * with avatar + author + timestamp on the left, a rounded action pill
 * (Zoom In / Forward / Open in Browser / More) sitting just left of a
 * separate 40×40 Close button on the far right.
 *
 * Interaction:
 * - Click the dimmed surround (the surface around the image) or press
 *   Escape to dismiss.
 * - Click the magnifier OR the image to cycle through zoom levels.
 * - When zoomed in (>1×), drag the image to pan around.
 * - The "..." button is rendered for visual parity with Discord but is
 *   intentionally disabled — no menu is wired up here.
 */
export default function ImageViewerModal({
  isOpen,
  onClose,
  imageUrl,
  alt,
  fileName,
  width,
  height,
  authorName,
  authorAvatarUrl,
  authorSeed,
  authorColor,
  timestamp,
  onForward,
}: Props) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  // Refs let the global mouse handlers read the latest values without
  // re-registering listeners every render.
  const panRef = useRef(pan);
  const scaleRef = useRef(scale);
  const draggedRef = useRef(false);
  useEffect(() => {
    panRef.current = pan;
  }, [pan]);
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  // Reset transform every time the viewer is re-opened so the next image
  // starts at 1× with no pan applied.
  useEffect(() => {
    if (isOpen) {
      setScale(1);
      setPan({ x: 0, y: 0 });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function cycleZoom() {
    const i = ZOOM_LEVELS.indexOf(scaleRef.current as 1 | 1.5 | 2 | 3);
    const next = ZOOM_LEVELS[(i + 1) % ZOOM_LEVELS.length];
    setScale(next);
    if (next === 1) setPan({ x: 0, y: 0 });
  }

  // Drag-to-pan when the image is zoomed in. mousedown stamps the origin and
  // attaches global mousemove / mouseup so the drag survives the cursor
  // leaving the image bounds. The threshold (3 px) distinguishes a click from
  // a drag — only a clean click cycles the zoom level.
  function handleImageMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (scaleRef.current <= 1) return;

    draggedRef.current = false;
    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const startPan = panRef.current;

    function onMove(me: MouseEvent) {
      const dx = me.clientX - startMouseX;
      const dy = me.clientY - startMouseY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        draggedRef.current = true;
        setIsPanning(true);
      }
      setPan({ x: startPan.x + dx, y: startPan.y + dy });
    }
    function onUp() {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      setIsPanning(false);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function handleImageClick(e: React.MouseEvent<HTMLDivElement>) {
    e.stopPropagation();
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    cycleZoom();
  }

  const innerClass = [
    styles.imageInner,
    scale > 1 ? styles.imageInnerZoomed : "",
    isPanning ? styles.imageInnerPanning : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.surface} onMouseDown={onClose}>
      {/* Top header row. Wrapper stops backdrop-close so clicks inside the
       *  header (buttons, name) don't dismiss the viewer. */}
      <div className={styles.header} onMouseDown={(e) => e.stopPropagation()}>
        {/* Left — avatar + author + timestamp */}
        <div className={styles.authorBlock}>
          <Avatar
            alt={authorName ?? "user"}
            src={authorAvatarUrl ?? null}
            seed={authorSeed ?? 0}
            size={40}
          />
          <div className={styles.authorMeta}>
            <span
              className={styles.authorName}
              style={authorColor ? { color: authorColor } : undefined}
            >
              {authorName ?? "—"}
            </span>
            {timestamp && (
              <span className={styles.authorTime}>{formatMessageTimestamp(timestamp)}</span>
            )}
          </div>
        </div>

        <div className={styles.spacer} aria-hidden="true" />

        {/* Right — small rounded action pill (Zoom / Forward / Open / More) */}
        <div className={styles.actionPill} role="toolbar" aria-label="Image actions">
          <button
            type="button"
            className={styles.pillBtn}
            aria-label="Zoom In"
            onClick={cycleZoom}
            title={`Zoom (${scale}×)`}
          >
            <ZoomInIcon width={16} height={16} />
          </button>
          {onForward && (
            <button
              type="button"
              className={styles.pillBtn}
              aria-label="Forward"
              onClick={onForward}
            >
              <ForwardIcon width={16} height={16} />
            </button>
          )}
          <a
            href={imageUrl}
            target="_blank"
            rel="noreferrer noopener"
            className={styles.pillBtn}
            aria-label="Open in Browser"
          >
            <ExternalLinkIcon width={16} height={16} />
          </a>
          {/* "..." overflow menu — intentionally disabled (no action wired
              up). Rendered for visual parity with Discord's toolbar; the
              `disabled` attribute gives us the not-allowed cursor + dimmed
              styling via .pillBtn:disabled. */}
          <button
            type="button"
            className={styles.pillBtn}
            aria-label="More"
            disabled
          >
            <MoreIcon width={16} height={16} />
          </button>
        </div>

        {/* Separate Close button — sits on the far right with its own pill. */}
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Close"
          onClick={onClose}
        >
          <CloseIcon width={20} height={20} />
        </button>
      </div>

      {/* Centered image — surrounding empty area inside the wrap closes the
       *  viewer (matches Discord). The inner div carries the zoom transform
       *  + drag handlers; the surface around it stays clickable-to-close. */}
      <div className={styles.imageWrap}>
        <div
          className={innerClass}
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}
          onMouseDown={handleImageMouseDown}
          onClick={handleImageClick}
        >
          <Image
            src={imageUrl}
            alt={alt ?? fileName ?? "image"}
            width={width ?? 1200}
            height={height ?? 800}
            className={styles.image}
            unoptimized
            draggable={false}
          />
        </div>

      </div>

    </div>
  );
}
