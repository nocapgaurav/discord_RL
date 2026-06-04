"use client";

import React from "react";
import styles from "./EmptyState.module.css";

interface Props {
  /** Illustration slot — usually an icon component rendered at ~160–200px. */
  illustration?: React.ReactNode;
  /** Uppercase title shown directly under the illustration. */
  title: string;
  /** One- or two-line description below the title. */
  body?: React.ReactNode;
  className?: string;
}

/**
 * Centred empty-state shell. Use it whenever a list / table / scrollable
 * surface needs to communicate "nothing here yet" with an illustration +
 * heading + supporting copy (e.g. Server Settings → Bans NO BANS).
 *
 * Upstream candidate to `rl_components` — every list-based Server Settings
 * subsection (Members search no-match, Audit log retention exhausted, etc.)
 * will need the same shape.
 */
export default function EmptyState({ illustration, title, body, className }: Props) {
  return (
    <div className={`${styles.wrap} ${className ?? ""}`}>
      {illustration ? <div className={styles.illustration}>{illustration}</div> : null}
      <h3 className={styles.title}>{title}</h3>
      {body ? <div className={styles.body}>{body}</div> : null}
    </div>
  );
}
