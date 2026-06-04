"use client";

import React from "react";
import styles from "../UserSettingsModal.module.css";
import { SECTION_LABELS, type SettingsSection } from "../types";

interface GenericContentProps {
  section: SettingsSection;
}

export default function GenericContent({ section }: GenericContentProps) {
  const label = SECTION_LABELS[section] ?? section;
  return (
    <div className={styles.genericContent}>
      <h2 className={styles.sectionHeading}>{label}</h2>
      <div className={styles.infoCard}>
        <div className={styles.placeholderText}>
          <span>{label} settings coming soon.</span>
        </div>
      </div>
    </div>
  );
}
