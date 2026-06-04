"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CloseIcon } from "@/components/icons";
import ConfirmPasswordModal from "./ConfirmPasswordModal";
import styles from "./VerifyPhoneCodeModal.module.css";

const DEMO_CODE = "111111";
const CODE_LENGTH = 6;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Cascades up to close the entire phone-edit stack on successful save. */
  onComplete: () => void;
  /** The phone number the user just entered, applied after the password step. */
  pendingPhone: string;
  /** Stored password hash piped through to the final confirmation step. */
  storedPassword: string | null | undefined;
}

export default function VerifyPhoneCodeModal({
  isOpen,
  onClose,
  onComplete,
  pendingPhone,
  storedPassword,
}: Props) {
  const [digits, setDigits] = useState<string[]>(() => DEMO_CODE.split(""));
  const [confirmPasswordOpen, setConfirmPasswordOpen] = useState(false);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (isOpen) {
      setDigits(DEMO_CODE.split(""));
      setConfirmPasswordOpen(false);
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

  // Auto-progress when all 6 digits are filled.
  useEffect(() => {
    if (!isOpen || confirmPasswordOpen) return;
    if (digits.length === CODE_LENGTH && digits.every((d) => d !== "")) {
      const timer = setTimeout(() => setConfirmPasswordOpen(true), 250);
      return () => clearTimeout(timer);
    }
  }, [digits, isOpen, confirmPasswordOpen]);

  if (!isOpen) return null;

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, "");
    if (cleaned.length === 0) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }
    // Multi-char input (e.g. paste) — distribute across remaining boxes.
    setDigits((prev) => {
      const next = [...prev];
      for (let i = 0; i < cleaned.length && index + i < CODE_LENGTH; i++) {
        next[index + i] = cleaned[i];
      }
      return next;
    });
    const nextIndex = Math.min(index + cleaned.length, CODE_LENGTH - 1);
    inputsRef.current[nextIndex]?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key === "Backspace" && digits[index] === "" && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
      setDigits((prev) => {
        const next = [...prev];
        next[index - 1] = "";
        return next;
      });
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < CODE_LENGTH - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handleResend() {
    setDigits(DEMO_CODE.split(""));
    inputsRef.current[0]?.focus();
  }

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Verify your phone number"
    >
      <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />
      <div className={styles.card}>
        <header className={styles.header}>
          <div className={styles.headerTopRow}>
            <h1 className={styles.title}>Verify your phone number</h1>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={handleClose}
              aria-label="Close"
            >
              <CloseIcon width={20} height={20} />
            </button>
          </div>
          <p className={styles.subtitle}>
            Enter the 6 digit code we sent to your phone.
          </p>
        </header>

        <main className={styles.body}>
          <div className={styles.codeRow}>
            {Array.from({ length: CODE_LENGTH }).map((_, index) => (
              <React.Fragment key={index}>
                <input
                  ref={(el) => {
                    inputsRef.current[index] = el;
                  }}
                  className={styles.codeBox}
                  type="text"
                  inputMode="numeric"
                  maxLength={index === 0 ? CODE_LENGTH : 1}
                  value={digits[index] ?? ""}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(e, index)}
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  aria-label={`Digit ${index + 1}`}
                />
                {index === 2 && <span className={styles.codeGap} aria-hidden="true" />}
              </React.Fragment>
            ))}
          </div>
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.resendBtn} onClick={handleResend}>
            Resend Code
          </button>
        </footer>
      </div>

      <ConfirmPasswordModal
        isOpen={confirmPasswordOpen}
        onClose={() => setConfirmPasswordOpen(false)}
        onComplete={onComplete}
        pendingPhone={pendingPhone}
        storedPassword={storedPassword}
      />
    </div>
  );
}
