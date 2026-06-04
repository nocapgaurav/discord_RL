"use client";

import React, { useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/icons";
import styles from "./ConfirmDialog.module.css";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: React.ReactNode;
  cancelLabel?: string;
  confirmLabel?: string;
  intent?: "primary" | "danger";
  /** When true, hide the cancel button and widen the confirm button across the
   *  footer. Use for acknowledgement-only "Okay" dialogs (e.g. error alerts). */
  hideCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  body,
  cancelLabel = "Cancel",
  confirmLabel = "Confirm",
  intent = "primary",
  hideCancel = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const handleCancel = useCallback(() => onCancel(), [onCancel]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleCancel]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={handleCancel}
      onClick={(e) => e.stopPropagation()}
      role="presentation"
    >
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
      >
        <button
          type="button"
          className={styles.close}
          aria-label="Close"
          onClick={handleCancel}
        >
          <CloseIcon width={24} height={24} />
        </button>

        <h2 id="confirm-dialog-title" className={styles.title}>
          {title}
        </h2>
        <div className={styles.body}>{body}</div>

        <div
          className={`${styles.footer} ${hideCancel ? styles.footerSingle : ""}`}
        >
          {!hideCancel && (
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleCancel}
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            className={`${styles.confirmBtn} ${
              intent === "danger" ? styles.confirmDanger : styles.confirmPrimary
            }`}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
