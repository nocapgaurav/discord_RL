"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import { CloseIcon } from "@/components/icons";
import styles from "./ConfirmDangerModal.module.css";

type IconComponent = React.ComponentType<{ width?: number; height?: number; className?: string }>;

interface MessagePreview {
  avatarUrl?: string | null;
  avatarSeed?: number;
  author: string;
  authorColor?: string;
  timestamp: string;
  content: React.ReactNode;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: React.ReactNode;
  /** Structured message-preview card (simple author + timestamp + content). */
  preview?: MessagePreview;
  /** Full-fidelity preview node — wins over `preview`. Used by Delete /
   *  Report to drop in a real <MessagePreviewCard /> with attachments. */
  previewNode?: React.ReactNode;
  /** Optional green PROTIP hint above the footer. */
  hint?: React.ReactNode;
  /** Optional extra content rendered in the body above the footer — e.g. the
   *  "Leave without notifying other members" checkbox on the leave-group dialog. */
  extra?: React.ReactNode;
  /** Optional icon shown beside the title (e.g. red flag for Report). */
  titleIcon?: IconComponent;
  /** Cancel button label. Defaults to "Cancel". */
  cancelLabel?: string;
  /** Action button label. Defaults to "Confirm". */
  dangerLabel?: string;
  /** Primary action button color. `danger` (default) is the red destructive
   *  button; `brand` is Discord's blurple for non-destructive confirms (e.g.
   *  the pin-message dialog). */
  confirmVariant?: "danger" | "brand";
  /** Modal width in px (Discord uses 480 for delete-with-preview, 400 for
   *  exit-discard confirms). Defaults to 480. */
  width?: number;
}

/**
 * Discord-style danger confirm. Header + body + optional message-preview card
 * + optional PROTIP hint + Cancel / red Action footer. Layout, colors, and
 * spacing match the real Discord delete/report dialogs.
 */
export default function ConfirmDangerModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  body,
  preview,
  previewNode,
  hint,
  extra,
  titleIcon: TitleIcon,
  cancelLabel = "Cancel",
  dangerLabel = "Confirm",
  confirmVariant = "danger",
  width,
}: Props) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div
        className={styles.modal}
        style={width ? { width } : undefined}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className={styles.header}>
          <div className={styles.headerInner}>
            <div className={styles.titleRow}>
              {TitleIcon && <TitleIcon width={20} height={20} className={styles.titleIcon} />}
              <h1 className={styles.title}>{title}</h1>
              <button className={styles.close} aria-label="Close" type="button" onClick={onClose}>
                <CloseIcon width={20} height={20} />
              </button>
            </div>
            <div className={styles.body}>{body}</div>
          </div>
        </header>

        <main className={styles.main}>
          {previewNode ? (
            <div className={styles.previewWrap}>{previewNode}</div>
          ) : preview ? (
            <div className={styles.previewWrap}>
              <div className={styles.previewRow}>
                <div className={styles.previewAvatarSlot}>
                  {preview.avatarUrl ? (
                    <Image
                      className={styles.previewAvatar}
                      src={preview.avatarUrl}
                      alt={preview.author}
                      width={40}
                      height={40}
                      unoptimized
                    />
                  ) : (
                    <div className={styles.previewAvatarFallback} aria-hidden="true" />
                  )}
                </div>
                <h2 className={styles.previewHeader}>
                  <span
                    className={styles.previewAuthor}
                    style={preview.authorColor ? { color: preview.authorColor } : undefined}
                  >
                    {preview.author}
                  </span>
                  <span className={styles.previewTime}>{preview.timestamp}</span>
                </h2>
                <div className={styles.previewContent}>{preview.content}</div>
              </div>
            </div>
          ) : null}

          {hint && (
            <div className={styles.hint}>
              <div className={styles.hintLabel}>PROTIP:</div>
              <div className={styles.hintText}>{hint}</div>
            </div>
          )}

          {extra}
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancel} onClick={onClose}>
            <span className={styles.btnLabel}>{cancelLabel}</span>
          </button>
          <button
            type="button"
            className={confirmVariant === "brand" ? styles.brand : styles.danger}
            onClick={onConfirm}
          >
            <span className={styles.btnLabel}>{dangerLabel}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
