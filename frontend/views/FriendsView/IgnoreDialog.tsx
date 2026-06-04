"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import Avatar from "@/components/common/Avatar/Avatar";
import { CheckCircleIcon, EyeIcon, InfoIcon } from "@/components/icons";
import type { UserSummary } from "./UserProfileModal";
import styles from "./RestrictDialog.module.css";

interface Props {
  open: boolean;
  user: UserSummary;
  onCancel: () => void;
  onConfirm: () => void;
  /** Opens the Block dialog instead — used by the "Block instead" CTA. */
  onSwitchToBlock: () => void;
}

export default function IgnoreDialog({
  open,
  user,
  onCancel,
  onConfirm,
  onSwitchToBlock,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open || typeof document === "undefined") return null;

  const displayName = user.display_name ?? user.username;

  return createPortal(
    <div className={styles.overlay} onMouseDown={onCancel} role="presentation">
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ignore-dialog-title"
      >
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.headerIconWrap}>
            <Avatar
              src={user.avatar_url}
              alt={displayName}
              size={56}
              seed={user.user_id}
            />
            <span className={`${styles.headerBadge} ${styles.headerBadgeIgnore}`} aria-hidden="true">
              <EyeIcon width={20} height={20} />
            </span>
          </div>
          <h2 id="ignore-dialog-title" className={styles.title}>
            Ignore {displayName}?
          </h2>
          <p className={styles.subtitle}>
            Get space without letting them know
          </p>
        </div>

        <ul className={styles.bulletList}>
          <li className={styles.bullet}>
            <span className={`${styles.bulletIcon} ${styles.bulletIconNeutral}`}>
              <CheckCircleIcon width={18} height={18} />
            </span>
            <div className={styles.bulletBody}>
              <div className={styles.bulletTitle}>Hide their profile and messages</div>
              <div className={styles.bulletDesc}>
                You can unhide them at any time
              </div>
            </div>
          </li>
          <li className={styles.bullet}>
            <span className={`${styles.bulletIcon} ${styles.bulletIconNeutral}`}>
              <CheckCircleIcon width={18} height={18} />
            </span>
            <div className={styles.bulletBody}>
              <div className={styles.bulletTitle}>
                Mute their notifications and activity
              </div>
              <div className={styles.bulletDesc}>
                You&apos;ll see less of them on Discord
              </div>
            </div>
          </li>
          <li className={styles.bullet}>
            <span className={`${styles.bulletIcon} ${styles.bulletIconInfo}`}>
              <InfoIcon width={18} height={18} />
            </span>
            <div className={styles.bulletBody}>
              <div className={styles.bulletTitle}>
                They can still message you and see your activity
              </div>
              <div className={styles.bulletDesc}>
                They won&apos;t know you ignored them
              </div>
            </div>
          </li>
        </ul>

        {/* "Not enough? — Block instead" inset card */}
        <div className={styles.escapeSection}>
          <div className={styles.escapeSectionLabel}>Not enough?</div>
          <div className={styles.escapeCard}>
            <div className={styles.escapeCardBody}>
              <div className={styles.escapeCardTitle}>Block instead</div>
              <div className={styles.escapeCardDesc}>
                Stop direct contact and limit what they view
              </div>
            </div>
            <button
              type="button"
              className={styles.escapeCardBtn}
              onClick={onSwitchToBlock}
            >
              View details
            </button>
          </div>
        </div>

        {/* Disabled "Explore feature guide" link */}
        <div className={styles.featureGuideWrap}>
          <span className={styles.featureGuideDisabled} aria-disabled="true">
            Explore feature guide
          </span>
        </div>

        <div className={styles.footer}>
          <button type="button" className={styles.cancelBtn} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`${styles.confirmBtn} ${styles.confirmPrimary}`}
            onClick={onConfirm}
            autoFocus
          >
            Ignore
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
