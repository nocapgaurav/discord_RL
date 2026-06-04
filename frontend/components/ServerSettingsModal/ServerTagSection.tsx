"use client";

import React from "react";
import type { Guild } from "./ServerSettingsModal";
import styles from "./ServerSettingsModal.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

export default function ServerTagSection({ guild }: Props) {
  return (
    <main className={styles.main}>
      <div className={styles.mainColumn}>
        <div className={styles.headingBlock}>
          <h2 className={styles.sectionHeading}>Server Tag</h2>
          <p className={styles.sectionDesc}>
            Server tags give your members a way to show off where they hang out across Discord.
          </p>
        </div>

        <div className={`${styles.field} ${styles.sectionDisabled}`} aria-disabled="true">
          <div className={styles.fieldLabelGroup}>
            <label className={styles.fieldLabel}>Server Tag</label>
            <span className={styles.fieldHelper}>
              This feature is currently unavailable for {guild.name}.
            </span>
          </div>
        </div>
      </div>
    </main>
  );
}
