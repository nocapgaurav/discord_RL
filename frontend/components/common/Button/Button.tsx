"use client";

import React from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "danger" | "positive" | "destructive";

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * `primary` — blurple filled (default action).
   * `secondary` — grey filled.
   * `danger` — grey filled with red text (subtle destructive, e.g. "Remove Icon").
   * `positive` — green filled (Save Changes).
   * `destructive` — fully red filled (confirm destructive action, e.g. "Discard", "Delete").
   */
  variant?: ButtonVariant;
}

/**
 * Discord settings button. One styled atom for every filled action button so
 * the blurple / grey / red / green variants never fork. The label is passed as
 * `children`; all native button props (`onClick`, `disabled`, `type`, …) pass through.
 */
export default function Button({ variant = "primary", className, type = "button", children, ...rest }: Props) {
  return (
    <button type={type} className={`${styles.button} ${styles[variant]} ${className ?? ""}`} {...rest}>
      {children}
    </button>
  );
}
