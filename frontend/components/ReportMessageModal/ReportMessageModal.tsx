"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { CloseIcon, ChevronRightIcon } from "@/components/icons";
import styles from "./ReportMessageModal.module.css";

interface MessagePreview {
  avatarUrl?: string | null;
  author: string;
  authorColor?: string;
  timestamp: string;
  content: React.ReactNode;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the selected reason value when the user picks one. */
  onConfirm: (reason?: string) => void;
  /** Selected-message preview card. */
  preview?: MessagePreview;
}

// Discord's report-message reason list (Web client, May 2026 capture).
const REASONS: { value: string; label: string }[] = [
  { value: "dislike", label: "I don't like it" },
  { value: "spam", label: "Spam" },
  { value: "abuse", label: "Abuse or harassment" },
  { value: "misinformation", label: "Harmful misinformation or glorifying violence" },
  { value: "pii", label: "Exposing private identifying information" },
  { value: "other", label: "Something else" },
];

/**
 * Discord-style "Report message" multi-reason picker. Shows the message being
 * reported in a preview card, then a vertical list of reason rows. Clicking a
 * reason fires onConfirm with the value and closes the modal. No backend
 * submission — this is a stub for our single-user RL instance.
 */
export default function ReportMessageModal({ isOpen, onClose, onConfirm, preview }: Props) {
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelected(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelect = (value: string) => {
    setSelected(value);
    onConfirm(value);
  };

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerText}>
            <h1 className={styles.title}>Report message</h1>
            <p className={styles.subtitle}>Please select the option that best describes the problem.</p>
          </div>
          <button className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>

        <div className={styles.body}>
          {preview && (
            <>
              <span className={styles.sectionLabel}>Selected Message</span>
              <div className={styles.preview}>
                {preview.avatarUrl ? (
                  <Image
                    className={styles.previewAvatar}
                    src={preview.avatarUrl}
                    alt={preview.author}
                    width={40}
                    height={40}
                    unoptimized
                  />
                ) : (
                  <div className={styles.previewAvatarFallback} aria-hidden="true" />
                )}
                <div className={styles.previewBody}>
                  <div className={styles.previewMeta}>
                    <span
                      className={styles.previewAuthor}
                      style={preview.authorColor ? { color: preview.authorColor } : undefined}
                    >
                      {preview.author}
                    </span>
                    <span className={styles.previewTime}>{preview.timestamp}</span>
                  </div>
                  <div className={styles.previewContent}>{preview.content}</div>
                </div>
              </div>
            </>
          )}

          <ul className={styles.reasonList} role="listbox" aria-label="Report reason">
            {REASONS.map((r) => (
              <li key={r.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected === r.value}
                  className={styles.reasonRow}
                  onClick={() => handleSelect(r.value)}
                >
                  <span className={styles.reasonLabel}>{r.label}</span>
                  <ChevronRightIcon width={20} height={20} className={styles.reasonChevron} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
