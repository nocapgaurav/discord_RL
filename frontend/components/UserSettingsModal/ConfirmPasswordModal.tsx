"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon } from "@/components/icons";
import styles from "./ConfirmPasswordModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Cascades up to close the entire phone-edit stack on successful save. */
  onComplete: () => void;
  /** Pending phone number — applied when the user confirms. */
  pendingPhone: string;
  /** Stored password (hash) used to validate the user's input in this demo. */
  storedPassword: string | null | undefined;
}

export default function ConfirmPasswordModal({
  isOpen,
  onClose,
  onComplete,
  pendingPhone,
  storedPassword,
}: Props) {
  const { mutate } = useSWRConfig();
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      // Demo: pre-fill from the stored hash so the user can confirm in one click.
      setPassword(storedPassword ?? "");
      setSubmitting(false);
      setError(null);
    }
  }, [isOpen, storedPassword]);

  const handleClose = useCallback(() => {
    if (!submitting) onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const trimmed = password.trim();
  const confirmDisabled = submitting || trimmed.length === 0;

  async function handleConfirm() {
    if (confirmDisabled) return;
    // Demo-only password check: the stored hash is exposed via the API, so we
    // can compare what the user typed against it for a realistic confirm UX.
    if (storedPassword && trimmed !== storedPassword) {
      setError("Incorrect password.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await mutationFetcher(USER_ENDPOINTS.me, {
        method: "PATCH",
        body: { phone: pendingPhone },
      });
      await mutate(USER_ENDPOINTS.me);
      onClose();
      onComplete();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save phone number.";
      setError(message);
      setSubmitting(false);
    }
  }

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Enter your password to confirm changes"
    >
      <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />
      <div className={styles.card}>
        <header className={styles.header}>
          <div className={styles.headerTopRow}>
            <h1 className={styles.title}>Enter your password to confirm changes</h1>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={handleClose}
              aria-label="Close"
            >
              <CloseIcon width={20} height={20} />
            </button>
          </div>
        </header>

        <main className={styles.body}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="confirm-password-input">
              Password <span className={styles.required} aria-hidden="true">*</span>
            </label>
            <div className={styles.inputBox}>
              <input
                id="confirm-password-input"
                type="password"
                className={styles.input}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
                required
              />
            </div>
          </div>
          {error && <div className={styles.errorText}>{error}</div>}
        </main>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={handleClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={handleConfirm}
            disabled={confirmDisabled}
          >
            Confirm
          </button>
        </footer>
      </div>
    </div>
  );
}
