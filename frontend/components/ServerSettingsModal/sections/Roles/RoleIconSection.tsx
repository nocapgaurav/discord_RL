"use client";

import React from "react";
import { BoostIcon, UploadImageIcon } from "@/components/icons";
import styles from "./RoleIconSection.module.css";

/**
 * Display-tab "Role Icon" section. Boost-gated (server LVL 2), so it's rendered
 * locked/visual-only to match Discord — the upload affordance is inert.
 */
export default function RoleIconSection() {
  return (
    <div className={styles.section}>
      <span className={styles.label}>
        Role Icon
        <span className={styles.lvlBadge}>
          <BoostIcon width={14} height={14} />
          LVL 2
        </span>
      </span>
      <p className={styles.help}>
        Upload an image under 256 KB or pick a custom emoji from this server. We recommend at least
        64x64 pixels. Members will see the icon for their highest role if they have multiple roles.
      </p>
      <div className={styles.uploadRow}>
        <div className={styles.uploadBox} aria-hidden="true">
          <UploadImageIcon width={24} height={24} />
        </div>
        <button type="button" className={styles.chooseBtn} disabled>
          Choose Image
        </button>
      </div>
    </div>
  );
}
