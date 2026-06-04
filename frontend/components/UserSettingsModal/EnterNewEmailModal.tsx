"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon } from "@/components/icons";
import styles from "./EnterNewEmailModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Closes the entire verify-email stack after a successful save. */
  onComplete: () => void;
  /** Stored password hash piped down from `/users/@me`. Read-only display. */
  storedPassword: string | null | undefined;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EnterNewEmailModal({
  isOpen,
  onClose,
  onComplete,
  storedPassword,
}: Props) {
  const { mutate } = useSWRConfig();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEmail("");
      setSubmitting(false);
      setError(null);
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

  const trimmed = email.trim();
  const isValid = EMAIL_PATTERN.test(trimmed);
  const doneDisabled = submitting || !isValid;

  async function handleDone() {
    if (doneDisabled) return;
    setSubmitting(true);
    setError(null);
    try {
      await mutationFetcher(USER_ENDPOINTS.me, {
        method: "PATCH",
        body: { email: trimmed },
      });
      await mutate(USER_ENDPOINTS.me);
      onClose();
      onComplete();
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 409) {
        setError("That email is already in use.");
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not update email.");
      }
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Enter an email address">
      <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />
      <div className={styles.card}>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={handleClose}
          aria-label="Close"
        >
          <CloseIcon width={20} height={20} />
        </button>

        <header className={styles.header}>
          <div className={styles.illustrationWrap}>
            <Image
              src="/svg/illustrations/verify-email.svg"
              alt=""
              width={220}
              height={154}
              priority
            />
          </div>
          <h1 className={styles.title}>Enter an email address</h1>
          <p className={styles.subtitle}>
            Enter a new email address and your existing password.
          </p>
        </header>

        <main className={styles.body}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="enter-new-email-input">
              Email
            </label>
            <div className={styles.inputBox}>
              <input
                id="enter-new-email-input"
                type="email"
                className={styles.input}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                spellCheck={false}
                autoFocus
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="enter-new-email-password">
              Current Password
            </label>
            <div className={styles.inputBox}>
              <input
                id="enter-new-email-password"
                type="password"
                className={styles.input}
                value={storedPassword ?? ""}
                readOnly
                aria-readonly="true"
                autoComplete="current-password"
                tabIndex={-1}
              />
            </div>
          </div>

          {error && <div className={styles.errorText}>{error}</div>}
        </main>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={handleClose}
            disabled={submitting}
          >
            Back
          </button>
          <button
            type="button"
            className={styles.doneBtn}
            onClick={handleDone}
            disabled={doneDisabled}
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
