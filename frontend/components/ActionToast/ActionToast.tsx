"use client";

import React from "react";
import { CheckIcon } from "@/components/icons";
import styles from "./ActionToast.module.css";

interface Props {
  /** Confirmation text, e.g. "kartikayy blocked". */
  message: string;
}

/**
 * Discord's transient green confirmation pill — a checkmark + message in a
 * rounded capsule that fades in, holds, then fades out. The caller controls
 * how long it stays mounted (the CSS animation handles the in/out fade); used
 * for block / unblock confirmations at the top of the message area.
 */
export default function ActionToast({ message }: Props) {
  return (
    <div className={styles.toast} role="status">
      <CheckIcon width={20} height={20} className={styles.icon} />
      <span className={styles.label}>{message}</span>
    </div>
  );
}
