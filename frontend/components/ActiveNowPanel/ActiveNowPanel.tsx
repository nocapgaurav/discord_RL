import React from "react";
import styles from "./ActiveNowPanel.module.css";

export default function ActiveNowPanel() {
  return (
    <aside className={styles.panel}>
      <h2 className={styles.header}>Active Now</h2>

      <div className={styles.emptyState}>
        <p className={styles.emptyTitle}>It&apos;s quiet for now...</p>
        <p className={styles.emptyDesc}>
          When a friend starts an activity&mdash;like playing a game or hanging
          out on voice&mdash;we&apos;ll show it here!
        </p>
      </div>
    </aside>
  );
}
