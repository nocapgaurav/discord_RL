"use client";

import React from "react";
import { CheckIcon, CloseIcon } from "@/components/icons";
import styles from "./ToggleSwitch.module.css";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Accessible label — required for assistive technology */
  label: string;
  /** Always render the on/off glyph (✓/✕), regardless of the global
   *  "Show on/off indicators" setting. Used by that setting's own toggle so it
   *  always previews the icon — matching Discord. */
  alwaysIndicator?: boolean;
}

export default function ToggleSwitch({ checked, onChange, disabled = false, label, alwaysIndicator = false }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`${styles.track} ${checked ? styles.trackOn : styles.trackOff} ${disabled ? styles.trackDisabled : ""} ${alwaysIndicator ? styles.trackAlwaysIndicator : ""}`}
      onClick={() => !disabled && onChange(!checked)}
    >
      <span className={`${styles.thumb} ${checked ? styles.thumbOn : ""}`}>
        {/* On/off indicator glyphs — hidden unless Accessibility ›
            "Show on/off indicators" is enabled (gated by the root attribute). */}
        <CheckIcon className={styles.thumbCheck} width={12} height={12} />
        <CloseIcon className={styles.thumbCross} width={12} height={12} />
      </span>
    </button>
  );
}
