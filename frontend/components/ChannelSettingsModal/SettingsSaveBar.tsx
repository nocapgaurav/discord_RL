"use client";

import React from "react";
import { useChannelSettings } from "./ChannelSettingsContext";
import styles from "./SettingsSaveBar.module.css";

interface Props {
  visible: boolean;
  saving?: boolean;
  onSave: () => void;
  onReset: () => void;
}

export default function SettingsSaveBar({
  visible,
  saving = false,
  onSave,
  onReset,
}: Props) {
  const { shaking } = useChannelSettings();
  if (!visible) return null;
  return (
    <div
      className={`${styles.bar} ${shaking ? styles.barShake : ""}`}
      role="status"
    >
      <span className={styles.text}>
        Careful — you have unsaved changes!
      </span>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.reset}
          onClick={onReset}
          disabled={saving}
        >
          Reset
        </button>
        <button
          type="button"
          className={styles.save}
          onClick={onSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save Changes"}
        </button>
      </div>
    </div>
  );
}
