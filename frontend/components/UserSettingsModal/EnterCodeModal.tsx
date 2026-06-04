"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { CloseIcon } from "@/components/icons";
import WhyChangingEmailModal from "./WhyChangingEmailModal";
import styles from "./EnterCodeModal.module.css";

const DEMO_CODE = "1111";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Cascades to the root verify-email dialog to close the whole stack. */
  onComplete: () => void;
  /** Stored password hash passed through to the final new-email dialog. */
  storedPassword: string | null | undefined;
}

export default function EnterCodeModal({
  isOpen,
  onClose,
  onComplete,
  storedPassword,
}: Props) {
  const [code, setCode] = useState(DEMO_CODE);
  const [whyChangingOpen, setWhyChangingOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCode(DEMO_CODE);
      setWhyChangingOpen(false);
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Stop the parent VerifyEmailModal's Escape handler from also firing —
        // only the topmost open modal should close.
        e.stopImmediatePropagation();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const trimmed = code.trim();
  const isValid = trimmed.length >= 4;

  function handleNext() {
    if (!isValid) return;
    setWhyChangingOpen(true);
  }

  function handleResend() {
    // Demo: regenerate the same fixed code.
    setCode(DEMO_CODE);
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Enter code">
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
          <h1 className={styles.title}>Enter code</h1>
          <p className={styles.subtitle}>
            Check your email: we sent you a verification code. Enter it here to verify
            you&apos;re really you.
          </p>
        </header>

        <main className={styles.body}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="enter-code-input">
              Verification Code
            </label>
            <div className={styles.inputBox}>
              <input
                id="enter-code-input"
                type="text"
                inputMode="numeric"
                className={styles.input}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                spellCheck={false}
                maxLength={10}
                autoFocus
              />
            </div>
          </div>
          <button type="button" className={styles.resendLink} onClick={handleResend}>
            Didn&apos;t receive a code or it expired? Resend it.
          </button>
        </main>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.nextBtn}
            onClick={handleNext}
            disabled={!isValid}
          >
            Next
          </button>
        </footer>
      </div>

      <WhyChangingEmailModal
        isOpen={whyChangingOpen}
        onClose={() => setWhyChangingOpen(false)}
        onComplete={onComplete}
        storedPassword={storedPassword}
      />
    </div>
  );
}
