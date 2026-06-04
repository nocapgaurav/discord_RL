"use client";

import React from "react";
import { BlockIcon, EyeSlashIcon } from "@/components/icons";
import styles from "./CollapsedMessagesDivider.module.css";

/** Why a run of messages is collapsed — drives the icon + wording. */
export type CollapseKind = "blocked" | "ignored";

interface Props {
  /** "blocked" → circle-slash icon; "ignored" → eye-slash icon. */
  kind: CollapseKind;
  /** Number of consecutive collapsed messages this divider stands in for. */
  count: number;
  /** Whether the collapsed messages are currently revealed. */
  expanded: boolean;
  /** Toggle reveal/hide of the underlying messages. */
  onToggle: () => void;
}

const ICONS: Record<CollapseKind, typeof BlockIcon> = {
  blocked: BlockIcon,
  ignored: EyeSlashIcon,
};

/**
 * Inline chat divider that stands in for a run of messages whose author the
 * current user has blocked or ignored — Discord's "N blocked/ignored messages
 * — Show / Hide" row. Collapsed by default; clicking Show/Hide reveals or
 * re-hides the messages (MessageList owns the per-run expanded state and the
 * highlight band).
 */
export default function CollapsedMessagesDivider({ kind, count, expanded, onToggle }: Props) {
  const Icon = ICONS[kind];
  return (
    <div className={styles.divider}>
      <Icon width={16} height={16} className={styles.icon} />
      <span className={styles.text}>
        {count} {kind} {count === 1 ? "message" : "messages"} —{" "}
        <button type="button" className={styles.toggle} onClick={onToggle}>
          {expanded ? "Hide" : "Show"}
        </button>
      </span>
    </div>
  );
}
