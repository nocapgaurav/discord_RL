"use client";

import React from "react";
import { MarkUnreadIcon } from "@/components/icons";
import styles from "./UnreadBanner.module.css";

interface Props {
  /** Pluralized noun for the count (default: "new messages"). */
  text: string;
  /** Right-side action button label (e.g. "Mark as Read"). */
  actionLabel: string;
  onAction: () => void;
}

/**
 * Discord-style sticky unread banner. Sits pinned to the top of the channel
 * message area, with a blurple background. Used by MessageList when an unread
 * anchor exists for the channel.
 */
export default function UnreadBanner({ text, actionLabel, onAction }: Props) {
  return (
    <div className={styles.banner} role="status">
      <span className={styles.text}>{text}</span>
      <button type="button" className={styles.action} onClick={onAction}>
        <span>{actionLabel}</span>
        <MarkUnreadIcon width={16} height={16} className={styles.actionIcon} />
      </button>
    </div>
  );
}
