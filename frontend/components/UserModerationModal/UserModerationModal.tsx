"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Avatar from "@/components/common/Avatar";
import {
  BlockIcon,
  CheckCircleIcon,
  EyeSlashIcon,
  InfoIcon,
  WarningIcon,
} from "@/components/icons";
import styles from "./UserModerationModal.module.css";

type IconComponent = React.ComponentType<{ width?: number; height?: number; className?: string }>;

/** Which moderation flow the modal is showing. */
export type ModerationVariant = "block" | "ignore";

interface Props {
  /** Controls mount/visibility. */
  isOpen: boolean;
  /** Which flow to open on first show. "View details" toggles between the two. */
  initialVariant: ModerationVariant;
  /** Display name shown in the title ("Block {username}?"). */
  username: string;
  /** Account avatar; falls back to the deterministic default avatar. */
  avatarUrl?: string | null;
  /** Stable per-user seed (user_id) for the default-avatar color. */
  seed: number | string;
  /** Dismiss without acting (Cancel / Escape / overlay click). */
  onCancel: () => void;
  /** Confirm the action for the currently-shown variant. Behaviour is wired up
   *  later — this lands the UI. */
  onConfirm: (variant: ModerationVariant) => void;
}

/** One consequence row: leading icon + bold title + muted description. */
interface ConsequenceRow {
  icon: IconComponent;
  title: string;
  description: string;
}

interface VariantConfig {
  /** Verb used in the title and confirm button ("Block" / "Ignore"). */
  verb: string;
  /** Avatar badge glyph. */
  badgeIcon: IconComponent;
  subtitle: string;
  rows: ConsequenceRow[];
  /** Heading above the softer/stronger-alternative card. */
  altLabel: string;
  /** Alternative card title + description (the OTHER flow). */
  altTitle: string;
  altDescription: string;
  /** Confirm button tone: red for Block, blurple for Ignore. */
  tone: "danger" | "brand";
  /** Variant the "View details" button switches to. */
  other: ModerationVariant;
}

const VARIANTS: Record<ModerationVariant, VariantConfig> = {
  block: {
    verb: "Block",
    badgeIcon: BlockIcon,
    subtitle: "Stop direct contact and limit what they view",
    rows: [
      {
        icon: CheckCircleIcon,
        title: "Stop direct messages",
        description: "You can unhide past messages if you want",
      },
      {
        icon: CheckCircleIcon,
        title: "Limit access to your profile and activity",
        description: "They won't see your mutual friends, bio, or status",
      },
      {
        icon: WarningIcon,
        title: "They can interact with you in GDMs and servers",
        description: "If you join a voice channel they're active in, we'll let you know",
      },
    ],
    altLabel: "Too much?",
    altTitle: "Ignore instead",
    altDescription: "Get space from them without letting them know",
    tone: "danger",
    other: "ignore",
  },
  ignore: {
    verb: "Ignore",
    badgeIcon: EyeSlashIcon,
    subtitle: "Get space without letting them know",
    rows: [
      {
        icon: CheckCircleIcon,
        title: "Hide their profile and messages",
        description: "You can unhide them at any time",
      },
      {
        icon: CheckCircleIcon,
        title: "Mute their notifications and activity",
        description: "You'll see less of them on Discord",
      },
      {
        icon: InfoIcon,
        title: "They can still message you and see your activity",
        description: "They won't know you ignored them",
      },
    ],
    altLabel: "Not enough?",
    altTitle: "Block instead",
    altDescription: "Stop direct contact and limit what they view",
    tone: "brand",
    other: "block",
  },
};

/**
 * Discord's "Block {user}?" / "Ignore {user}?" confirmation modal — opened from
 * the Block / Ignore actions in a user's context menu. Both flows share one
 * layout (avatar + badge, consequences, an alternative-action card, footer);
 * the "View details" button on the alternative card toggles between them in
 * place. Matches the reference layout (442px, rounded 12px).
 */
export default function UserModerationModal({
  isOpen,
  initialVariant,
  username,
  avatarUrl,
  seed,
  onCancel,
  onConfirm,
}: Props) {
  const [variant, setVariant] = useState<ModerationVariant>(initialVariant);

  // Reset to the requested flow whenever the modal (re)opens or the caller
  // changes which action was clicked.
  useEffect(() => {
    if (isOpen) setVariant(initialVariant);
  }, [isOpen, initialVariant]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onCancel]);

  if (!isOpen || typeof document === "undefined") return null;

  const cfg = VARIANTS[variant];
  const BadgeIcon = cfg.badgeIcon;

  return createPortal(
    <div className={styles.overlay} onMouseDown={onCancel} role="presentation">
      <div
        className={styles.modal}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-moderation-title"
      >
        <div className={styles.scroll}>
          <div className={styles.content}>
            <header className={styles.header}>
              <div className={styles.avatarWrap}>
                <Avatar alt={username} src={avatarUrl} seed={seed} size={56} />
                <span className={styles.badge} aria-hidden="true">
                  <BadgeIcon width={24} height={24} />
                </span>
              </div>
              <div className={styles.titleBlock}>
                <h1 id="user-moderation-title" className={styles.title}>
                  {cfg.verb} {username}?
                </h1>
                <div className={styles.subtitle}>{cfg.subtitle}</div>
              </div>
            </header>

            <ul className={styles.consequences}>
              {cfg.rows.map((row) => (
                <li key={row.title} className={styles.row}>
                  <row.icon width={24} height={24} className={styles.rowIcon} />
                  <div className={styles.rowText}>
                    <div className={styles.rowTitle}>{row.title}</div>
                    <div className={styles.rowDesc}>{row.description}</div>
                  </div>
                </li>
              ))}
            </ul>

            <div className={styles.altSection}>
              <div className={styles.altLabel}>{cfg.altLabel}</div>
              <div className={styles.altCard}>
                <div className={styles.altText}>
                  <div className={styles.altTitle}>{cfg.altTitle}</div>
                  <div className={styles.altDesc}>{cfg.altDescription}</div>
                </div>
                <button
                  type="button"
                  className={styles.viewDetails}
                  aria-label="View details"
                  onClick={() => setVariant(cfg.other)}
                >
                  View details
                </button>
              </div>
              <div className={styles.exploreRow}>
                <button type="button" className={styles.exploreLink}>
                  Explore feature guide
                </button>
              </div>
            </div>
          </div>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={`${styles.confirm} ${cfg.tone === "danger" ? styles.confirmDanger : styles.confirmBrand}`}
            onClick={() => onConfirm(variant)}
          >
            {cfg.verb}
          </button>
          <button type="button" className={styles.cancel} onClick={onCancel}>
            Cancel
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
