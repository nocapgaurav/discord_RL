"use client";

import React from "react";
import type { ForumTag } from "@/lib/discord";
import styles from "./ForumTagChip.module.css";

interface ForumTagChipProps {
  tag: ForumTag;
  /** Visual variant. `applied` (default) is the colored pill rendered on post
   *  cards; `picker` is the outlined tappable variant for the New-Post tag
   *  selector. */
  variant?: "applied" | "picker";
  /** Selected state — only meaningful when `variant="picker"`. */
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * Rounded "tag" chip used on forum post cards and inside the New-Post tag
 * picker. Renders the tag emoji (unicode or custom-emoji image) + tag name.
 * Pure presentational — no SWR, no business logic.
 */
export default function ForumTagChip({
  tag,
  variant = "applied",
  selected = false,
  onClick,
  className,
}: ForumTagChipProps) {
  const interactive = onClick !== undefined;
  const classes = [
    styles.chip,
    variant === "picker" ? styles.picker : styles.applied,
    selected ? styles.selected : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      {tag.emoji ? <span className={styles.emoji}>{tag.emoji}</span> : null}
      <span className={styles.name}>{tag.name}</span>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        aria-pressed={variant === "picker" ? selected : undefined}
      >
        {content}
      </button>
    );
  }
  return <span className={classes}>{content}</span>;
}
