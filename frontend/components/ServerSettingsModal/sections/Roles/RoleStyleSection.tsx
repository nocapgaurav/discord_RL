"use client";

import React from "react";
import { BoostIcon } from "@/components/icons";
import styles from "./RoleStyleSection.module.css";

const CARDS = [
  { key: "solid", label: "Solid", locked: false },
  { key: "gradient", label: "Gradient", locked: true },
  { key: "holographic", label: "Holographic", locked: true },
] as const;

/**
 * Display-tab "Role Style" section. Only **Solid** is available; Gradient +
 * Holographic are Nitro-Boost-gated, rendered dimmed/locked (visual-only, to
 * match Discord). The Boosting banner is likewise non-functional chrome.
 */
export default function RoleStyleSection() {
  return (
    <div className={styles.section}>
      <span className={styles.label}>Role Style</span>

      <div className={styles.cards}>
        {CARDS.map((c) => (
          <div
            key={c.key}
            className={`${styles.card} ${c.locked ? styles.cardLocked : styles.cardActive}`}
            aria-disabled={c.locked || undefined}
          >
            <div className={styles.preview}>
              <span className={styles.avatar} aria-hidden="true" />
              <span className={styles.previewBody}>
                <span className={styles.previewName}>Wumpus</span>
                <span className={styles.previewMsg}>rocks are re…</span>
              </span>
            </div>
            <span className={styles.cardLabel}>{c.label}</span>
          </div>
        ))}
      </div>

      <div className={styles.banner}>
        <div className={styles.bannerText}>
          <span className={styles.bannerTitle}>Make certain roles magical</span>
          <span className={styles.bannerSub}>Unlock new role styles with Boosting.</span>
        </div>
        <button type="button" className={styles.bannerBtn} disabled>
          <BoostIcon width={18} height={18} />
          Unlock with Boosting
        </button>
      </div>
    </div>
  );
}
