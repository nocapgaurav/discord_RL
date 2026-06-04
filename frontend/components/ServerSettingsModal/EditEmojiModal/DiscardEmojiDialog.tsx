"use client";

import React from "react";
import Button from "@/components/common/Button";
import { CloseIcon } from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import styles from "./DiscardEmojiDialog.module.css";

interface Props {
  /** Confirm the discard — caller should close the parent edit dialog. */
  onDiscard: () => void;
  /** Cancel the close (X / Esc / overlay-click / Keep Editing) — return to editing. */
  onKeepEditing: () => void;
}

/**
 * "Discard your emoji?" confirmation overlay. Opened by EditEmojiModal when
 * the user tries to close with unsaved name / image changes.
 */
export default function DiscardEmojiDialog({ onDiscard, onKeepEditing }: Props) {
  useEscapeKey(onKeepEditing);

  return (
    <div
      className={styles.overlay}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="discard-emoji-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onKeepEditing();
      }}
    >
      <div className={styles.dialog}>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onKeepEditing}
          aria-label="Keep editing"
        >
          <CloseIcon width={20} height={20} />
        </button>

        <h2 id="discard-emoji-title" className={styles.title}>
          Discard your emoji?
        </h2>
        <p className={styles.body}>
          You haven&apos;t uploaded this emoji yet. If you exit now, all changes you&apos;ve made
          will be lost.
        </p>

        <div className={styles.actions}>
          <Button variant="secondary" onClick={onKeepEditing}>
            Keep Editing
          </Button>
          <Button variant="destructive" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      </div>
    </div>
  );
}
