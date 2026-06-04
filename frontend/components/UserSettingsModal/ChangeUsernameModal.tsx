"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon } from "@/components/icons";
import styles from "./ChangeUsernameModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentUsername: string;
  /** Stored password hash piped down from `/users/@me`. Rendered as masked dots. */
  storedPassword: string | null | undefined;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9_.]+$/;

export default function ChangeUsernameModal({
  isOpen,
  onClose,
  currentUsername,
  storedPassword,
}: Props) {
  const { mutate } = useSWRConfig();
  const [username, setUsername] = useState(currentUsername);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUsername(currentUsername);
      setSubmitting(false);
      setError(null);
    }
  }, [isOpen, currentUsername]);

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

  const trimmed = username.trim();
  const normalized = trimmed.toLowerCase();
  const isUnchanged = normalized === currentUsername.toLowerCase();
  const isValid = trimmed.length >= 2 && USERNAME_PATTERN.test(trimmed);
  const doneDisabled = submitting || isUnchanged || !isValid;

  async function handleDone() {
    if (doneDisabled) return;
    setSubmitting(true);
    setError(null);
    try {
      await mutationFetcher(USER_ENDPOINTS.me, {
        method: "PATCH",
        body: { username: normalized },
      });
      await mutate(USER_ENDPOINTS.me);
      onClose();
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 409) {
        setError("Username already taken.");
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not update username.");
      }
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Change your username">
      <div
        className={styles.backdrop}
        onClick={handleClose}
        aria-hidden="true"
      />
      <div className={styles.card}>
        <header className={styles.header}>
          <div className={styles.headerInner}>
            <div className={styles.headerTopRow}>
              <h1 className={styles.title}>Change your username</h1>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={handleClose}
                aria-label="Close"
              >
                <CloseIcon width={20} height={20} />
              </button>
            </div>
            <div className={styles.subtitle}>
              Enter a new username and your existing password.
            </div>
          </div>
        </header>

        <div className={styles.body}>
          <div className={styles.bodyInner}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="change-username-input">
                Username
              </label>
              <div className={styles.inputBox}>
                <input
                  id="change-username-input"
                  type="text"
                  className={styles.input}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoFocus
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={32}
                />
              </div>
              <div className={styles.helperText}>
                Please only use numbers, letters, underscores _ , or periods.
              </div>
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="change-username-password">
                Current Password
              </label>
              <div className={styles.inputBox}>
                <input
                  id="change-username-password"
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
          </div>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancelBtn} onClick={handleClose} disabled={submitting}>
            Cancel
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
