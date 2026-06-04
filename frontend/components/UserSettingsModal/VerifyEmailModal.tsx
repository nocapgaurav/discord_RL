"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { CloseIcon } from "@/components/icons";
import EnterCodeModal from "./EnterCodeModal";
import styles from "./VerifyEmailModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Email address shown bold inside the verification body copy. */
  currentEmail: string | null | undefined;
  /** Stored password hash piped through to the final "Enter an email address" step. */
  storedPassword: string | null | undefined;
  /** Fires when the user confirms they want a verification code sent.
   *  May be async; the modal awaits its resolution before advancing. */
  onSendCode?: () => void | Promise<void>;
}

export default function VerifyEmailModal({
  isOpen,
  onClose,
  currentEmail,
  storedPassword,
  onSendCode,
}: Props) {
  const [enterCodeOpen, setEnterCodeOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setEnterCodeOpen(false);
      setIsSending(false);
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Verify email address">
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
          <h1 className={styles.title}>Verify email address</h1>
        </header>

        <main className={styles.body}>
          <p className={styles.bodyParagraph}>
            We&apos;ll need to verify your old email address,{" "}
            <strong className={styles.emailStrong}>{currentEmail ?? "—"}</strong>, in order to
            change it.
          </p>
          <p className={styles.bodyParagraph}>
            Lost access to your email? Please contact your email provider to regain access.
          </p>
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancelBtn} onClick={handleClose}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.sendBtn}
            disabled={isSending}
            onClick={async () => {
              if (isSending) return;
              setIsSending(true);
              try {
                await onSendCode?.();
                setEnterCodeOpen(true);
              } catch {
                // Caller-supplied; surface no UI here — advancing is gated above.
              } finally {
                setIsSending(false);
              }
            }}
          >
            Send Verification Code
          </button>
        </footer>
      </div>

      <EnterCodeModal
        isOpen={enterCodeOpen}
        onClose={() => setEnterCodeOpen(false)}
        onComplete={() => {
          setEnterCodeOpen(false);
          onClose();
        }}
        storedPassword={storedPassword}
      />
    </div>
  );
}
