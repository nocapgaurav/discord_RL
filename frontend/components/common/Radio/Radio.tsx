"use client";

import React from "react";
import styles from "./Radio.module.css";

interface Props {
  /** Whether the option is currently selected. */
  checked: boolean;
  /** Optional class on the outer circle for size / margin tweaks. */
  className?: string;
}

/**
 * Discord-style circular radio indicator (visual only). Pair with a `<label>`
 * + hidden native `<input type="radio">` so keyboard / a11y semantics are
 * preserved — this component renders nothing interactive.
 *
 * Off  → empty 20×20 ring (1.5px gray border).
 * On   → solid brand-blue fill, 8×8 white centre dot.
 */
export default function Radio({ checked, className }: Props) {
  return (
    <span
      className={`${styles.radio} ${checked ? styles.checked : ""} ${className ?? ""}`}
      aria-hidden="true"
    >
      {checked && <span className={styles.dot} />}
    </span>
  );
}
