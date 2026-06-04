"use client";

import React, { useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import Button from "@/components/common/Button";
import { CloseIcon } from "@/components/icons";
import type { Ban } from "./types";
import styles from "./BanDetailDialog.module.css";

interface Props {
  ban: Ban;
  onClose: () => void;
  onRevoke: (ban: Ban) => void;
  /** Disable buttons while the parent's revoke mutation is in-flight. */
  busy?: boolean;
}

/**
 * Centred modal shown when a Ban row is clicked. Header: banned user's
 * handle. Body: "Ban Reason" label + value (read-only). Footer: Revoke Ban
 * (grey + red-text) and Done (blurple).
 *
 * The button shape diverges from `ConfirmDialog` (left = action, right =
 * dismiss; no fully-red destructive variant), so this is its own component
 * rather than a forked ConfirmDialog. Portal + overlay + ESC handling are
 * lifted from the same pattern as ConfirmDialog so behaviour stays
 * consistent across the app.
 */
export default function BanDetailDialog({
  ban,
  onClose,
  onRevoke,
  busy,
}: Props) {
  const handleClose = useCallback(() => onClose(), [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleClose]);

  if (typeof document === "undefined") return null;

  const reason = ban.reason?.trim() ? ban.reason : "No reason provided";
  const headerName = ban.user.username;

  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={handleClose}
      onClick={(e) => e.stopPropagation()}
      role="presentation"
    >
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ban-detail-dialog-title"
      >
        <header className={styles.header}>
          <h1 id="ban-detail-dialog-title" className={styles.title}>
            {headerName}
          </h1>
          <button
            type="button"
            className={styles.close}
            aria-label="Close"
            onClick={handleClose}
          >
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.fieldLabel}>Ban Reason</div>
          <div className={styles.fieldValue}>{reason}</div>
        </div>

        <div className={styles.footer}>
          <Button
            variant="danger"
            className={styles.actionBtn}
            disabled={busy}
            onClick={() => onRevoke(ban)}
          >
            Revoke Ban
          </Button>
          <Button
            variant="primary"
            className={styles.actionBtn}
            disabled={busy}
            onClick={handleClose}
            autoFocus
          >
            Done
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
