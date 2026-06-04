"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { CloseIcon } from "@/components/icons";
import { useGifData } from "@/lib/useGifData";
import styles from "./ChangeIconModal.module.css";

interface Props {
  onClose: () => void;
  onPickImage: (dataUrl: string) => void;
  onOpenGifPicker: () => void;
  /** Preview tiles for the "Choose GIF" card — first 4 baked gifs. */
}

/**
 * Two-option modal for setting a group-DM icon — either upload a local image
 * (file picker → data URL) or choose from the baked GIF catalog (delegates
 * to ChooseGifModal via `onOpenGifPicker`).
 */
export default function ChangeIconModal({
  onClose,
  onPickImage,
  onOpenGifPicker,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { gifs } = useGifData();
  const preview = gifs.slice(0, 4);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function pickFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onPickImage(reader.result);
        onClose();
      }
    };
    reader.readAsDataURL(file);
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Change Icon"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <h2 className={styles.title}>Change Icon</h2>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <div className={styles.body}>
          <button
            type="button"
            className={styles.card}
            onClick={() => fileRef.current?.click()}
          >
            <span className={styles.uploadIcon} aria-hidden="true">
              {/* Picture frame + mountain peaks + small "+" glyph in the
                  top-right corner — matches the reference upload-photo icon. */}
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 4h11a2 2 0 0 1 2 2v3h-2v-3H5v11h11v-3h2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"
                  fill="currentColor"
                />
                <path
                  d="M7.5 13.5 9 11.5l2 2.5 3-4 3 4H7.5Z"
                  fill="currentColor"
                />
                <path
                  d="M20 5v2h2v2h-2v2h-2V9h-2V7h2V5h2Z"
                  fill="currentColor"
                />
              </svg>
            </span>
            <span className={styles.cardLabel}>Upload Image</span>
          </button>

          <button
            type="button"
            className={`${styles.card} ${styles.gifCard} ${styles.cardDisabled}`}
            onClick={onOpenGifPicker}
            disabled
            aria-disabled="true"
          >
            <div className={styles.gifGrid}>
              {preview.map((g) =>
                g.type === "video" ? (
                  <video
                    key={g.slug}
                    className={styles.gifTile}
                    src={g.asset}
                    autoPlay
                    loop
                    muted
                    playsInline
                  />
                ) : (
                  <Image
                    key={g.slug}
                    className={styles.gifTile}
                    src={g.asset}
                    alt={g.name}
                    width={80}
                    height={80}
                    unoptimized
                  />
                ),
              )}
            </div>
            <span className={styles.gifLabel}>
              <span className={styles.gifBadge}>GIF</span> Choose GIF
            </span>
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) pickFile(f);
            e.target.value = "";
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
