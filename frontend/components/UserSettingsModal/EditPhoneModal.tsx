"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon, MobileIcon } from "@/components/icons";
import EnterPhoneModal from "./EnterPhoneModal";
import styles from "./EditPhoneModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentPhone: string | null | undefined;
  /** Stored password (hash) passed through to the password-confirmation step. */
  storedPassword?: string | null;
}

export default function EditPhoneModal({
  isOpen,
  onClose,
  currentPhone,
  storedPassword,
}: Props) {
  const { mutate } = useSWRConfig();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enterPhoneOpen, setEnterPhoneOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSubmitting(false);
      setError(null);
      setEnterPhoneOpen(false);
    }
  }, [isOpen]);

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

  async function handleRemove() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await mutationFetcher(USER_ENDPOINTS.me, {
        method: "PATCH",
        body: { phone: null },
      });
      await mutate(USER_ENDPOINTS.me);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not remove phone number.";
      setError(message);
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Edit your phone number">
      <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />
      <div className={styles.card}>
        <header className={styles.header}>
          <div className={styles.headerTopRow}>
            <h1 className={styles.title}>Edit your phone number</h1>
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

        <div className={styles.body}>
          <div className={styles.bodyInner}>
            <span className={styles.phoneIconBox}>
              <MobileIcon className={styles.phoneIcon} width={24} height={24} />
            </span>
            <div className={styles.bodyText}>
              <p className={styles.bodyLine}>Your current phone number is</p>
              <p className={styles.bodyLine}>{currentPhone ?? "—"}</p>
            </div>
          </div>
          {error && <div className={styles.errorText}>{error}</div>}
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.removeBtn}
            onClick={handleRemove}
            disabled={submitting || !currentPhone}
          >
            Remove
          </button>
          <button
            type="button"
            className={styles.editBtn}
            onClick={() => setEnterPhoneOpen(true)}
            disabled={submitting}
          >
            Edit
          </button>
        </footer>
      </div>

      <EnterPhoneModal
        isOpen={enterPhoneOpen}
        onClose={() => setEnterPhoneOpen(false)}
        onSaved={onClose}
        storedPassword={storedPassword}
      />
    </div>
  );
}
