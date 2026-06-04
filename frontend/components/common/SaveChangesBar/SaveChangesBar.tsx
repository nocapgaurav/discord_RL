"use client";

import React from "react";
import Button from "@/components/common/Button";
import styles from "./SaveChangesBar.module.css";

interface Props {
  /** Left-hand message. Defaults to Discord's copy. */
  message?: string;
  onReset: () => void;
  onSave: () => void;
  /** Disables Save and swaps its label to "Saving…". */
  saving?: boolean;
  saveLabel?: string;
}

/**
 * Floating "unsaved changes" bar (Discord's settings save bar). Renders an
 * absolutely-positioned bar pinned to the bottom of the nearest positioned
 * ancestor (the settings content region), centred with a 700px max width.
 */
export default function SaveChangesBar({
  message = "Careful — you have unsaved changes!",
  onReset,
  onSave,
  saving = false,
  saveLabel = "Save Changes",
}: Props) {
  return (
    <div className={styles.container}>
      <div className={styles.bar}>
        <span className={styles.message}>{message}</span>
        <div className={styles.actions}>
          <button type="button" className={styles.reset} onClick={onReset}>
            Reset
          </button>
          <Button variant="positive" onClick={onSave} disabled={saving}>
            {saving ? "Saving…" : saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
