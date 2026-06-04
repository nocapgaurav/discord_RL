"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import Avatar from "@/components/common/Avatar/Avatar";
import {
  BlockIcon,
  CheckCircleIcon,
  WarningIcon,
} from "@/components/icons";
import type { UserSummary } from "./UserProfileModal";
import styles from "./RestrictDialog.module.css";

interface Props {
  open: boolean;
  user: UserSummary;
  onCancel: () => void;
  onConfirm: () => void;
  /** Opens the Ignore dialog instead — used by the "Ignore instead" CTA. */
  onSwitchToIgnore: () => void;
}

export default function BlockDialog({
  open,
  user,
  onCancel,
  onConfirm,
  onSwitchToIgnore,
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
        aria-labelledby="block-dialog-title"
      >
        {/* Header — avatar with block overlay + title + subtitle */}
        <div className={styles.header}>
          <div className={styles.headerIconWrap}>
            <Avatar
              src={user.avatar_url}
              alt={displayName}
              size={56}
              seed={user.user_id}
            />
            <span className={`${styles.headerBadge} ${styles.headerBadgeBlock}`} aria-hidden="true">
              <BlockIcon width={20} height={20} />
            </span>
          </div>
          <h2 id="block-dialog-title" className={styles.title}>
            Block {displayName}?
          </h2>
          <p className={styles.subtitle}>
            Stop direct contact and limit what they view
          </p>
        </div>

        {/* Bullet list */}
        <ul className={styles.bulletList}>
          <li className={styles.bullet}>
            <span className={`${styles.bulletIcon} ${styles.bulletIconNeutral}`}>
              <CheckCircleIcon width={18} height={18} />
            </span>
            <div className={styles.bulletBody}>
              <div className={styles.bulletTitle}>Stop direct messages</div>
              <div className={styles.bulletDesc}>
                You can unhide past messages if you want
              </div>
            </div>
          </li>
          <li className={styles.bullet}>
            <span className={`${styles.bulletIcon} ${styles.bulletIconNeutral}`}>
              <CheckCircleIcon width={18} height={18} />
            </span>
            <div className={styles.bulletBody}>
              <div className={styles.bulletTitle}>
                Limit access to your profile and activity
              </div>
              <div className={styles.bulletDesc}>
                They won&apos;t see your mutual friends, bio, or status
              </div>
            </div>
          </li>
          <li className={styles.bullet}>
            <span className={`${styles.bulletIcon} ${styles.bulletIconWarn}`}>
              <WarningIcon width={18} height={18} />
            </span>
            <div className={styles.bulletBody}>
              <div className={styles.bulletTitle}>
                They can interact with you in GDMs and servers
              </div>
              <div className={styles.bulletDesc}>
                If you join a voice channel they&apos;re active in, we&apos;ll let you know
              </div>
            </div>
          </li>
        </ul>

        {/* "Too much? — Ignore instead" inset card */}
        <div className={styles.escapeSection}>
          <div className={styles.escapeSectionLabel}>Too much?</div>
          <div className={styles.escapeCard}>
            <div className={styles.escapeCardBody}>
              <div className={styles.escapeCardTitle}>Ignore instead</div>
              <div className={styles.escapeCardDesc}>
                Get space from them without letting them know
              </div>
            </div>
            <button
              type="button"
              className={styles.escapeCardBtn}
              onClick={onSwitchToIgnore}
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

        {/* Footer — Cancel + Block (red) */}
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
            autoFocus
          >
            Cancel
          </button>
          <button
            type="button"
            className={`${styles.confirmBtn} ${styles.confirmDanger}`}
            onClick={onConfirm}
          >
            Block
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
