"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { CloseIcon } from "@/components/icons";
import EnterNewEmailModal from "./EnterNewEmailModal";
import styles from "./WhyChangingEmailModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Cascades all the way to the top so the full flow can dismiss on Done. */
  onComplete: () => void;
  /** Stored password hash piped through so the next dialog can pre-fill it. */
  storedPassword: string | null | undefined;
}

type Reason =
  | "discord-employee"
  | "someone-asked"
  | "new-email"
  | "something-else";

const REASONS: { id: Reason; label: string }[] = [
  { id: "discord-employee", label: "A Discord employee asked me to" },
  { id: "someone-asked", label: "Someone asked me to" },
  { id: "new-email", label: "I recently created a new email" },
  { id: "something-else", label: "Something else" },
];

export default function WhyChangingEmailModal({
  isOpen,
  onClose,
  onComplete,
  storedPassword,
}: Props) {
  const [reason, setReason] = useState<Reason | null>(null);
  const [enterNewEmailOpen, setEnterNewEmailOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setReason(null);
      setEnterNewEmailOpen(false);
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

  const continueDisabled = reason === null;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Why are you changing your email?">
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
          <h1 className={styles.title}>Why are you changing your email?</h1>
        </header>

        <main className={styles.body}>
          <div className={styles.radioGroup} role="radiogroup" aria-label="Reason">
            {REASONS.map((opt) => {
              const selected = reason === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`${styles.radioRow} ${selected ? styles.radioRowSelected : ""}`}
                >
                  <input
                    type="radio"
                    name="why-changing-email"
                    value={opt.id}
                    checked={selected}
                    onChange={() => setReason(opt.id)}
                    className={styles.radioInput}
                  />
                  <span className={styles.radioCircle} aria-hidden="true">
                    {selected && <span className={styles.radioDot} />}
                  </span>
                  <span className={styles.radioLabel}>{opt.label}</span>
                </label>
              );
            })}
          </div>
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancelBtn} onClick={handleClose}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.continueBtn}
            onClick={() => setEnterNewEmailOpen(true)}
            disabled={continueDisabled}
          >
            Continue
          </button>
        </footer>
      </div>

      <EnterNewEmailModal
        isOpen={enterNewEmailOpen}
        onClose={() => setEnterNewEmailOpen(false)}
        onComplete={onComplete}
        storedPassword={storedPassword}
      />
    </div>
  );
}
