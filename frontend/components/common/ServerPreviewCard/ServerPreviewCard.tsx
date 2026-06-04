"use client";

import React from "react";
import styles from "./ServerPreviewCard.module.css";

interface Props {
  /** CSS background-image value for the banner (e.g. a radial-gradient). */
  bannerGradient: string;
  /** Icon node rendered inside the 64px overlapping icon box (GuildIcon, "?", …). */
  icon: React.ReactNode;
  /** Server name shown under the icon. */
  name: string;
  /** Slot rendered under the name (stats / est / description, or a single line). */
  meta?: React.ReactNode;
  className?: string;
}

/**
 * Discord's server-profile preview card chrome: gradient banner, an overlapping
 * 64px icon box, the name, and a `meta` slot. Shared by the live Server-Profile
 * preview and the Private-Profile sample card so the card never forks.
 */
export default function ServerPreviewCard({ bannerGradient, icon, name, meta, className }: Props) {
  return (
    <div className={`${styles.card} ${className ?? ""}`}>
      <div className={styles.banner} style={{ backgroundImage: bannerGradient }} />
      <div className={styles.iconRow}>
        <div className={styles.icon}>{icon}</div>
      </div>
      <div className={styles.info}>
        <h3 className={styles.name}>{name}</h3>
        {meta}
      </div>
    </div>
  );
}
