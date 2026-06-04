"use client";

import React from "react";
import type { SelectOption } from "./slashCommands";
import styles from "./SlashQuery.module.css";

interface Props {
  options: SelectOption[];
  headerLabel?: string;
  selectedIndex: number;
  onHover: (index: number) => void;
  onPick: (option: SelectOption) => void;
}

/** Value-selection popup for `select`-kind params (/ban delete_messages,
 *  /timeout duration). Mirrors SlashOptionsPopup but the rows are values,
 *  not params. Parent owns the highlighted index for keyboard nav. */
export default function SlashSelectPopup({
  options,
  headerLabel = "Options",
  selectedIndex,
  onHover,
  onPick,
}: Props) {
  if (options.length === 0) return null;
  return (
    <div className={styles.popup}>
      <div className={styles.header}>
        <span className={styles.headerLabel}>{headerLabel}</span>
      </div>
      <div className={styles.optionsList}>
        {options.map((o, i) => (
          <button
            key={o.value}
            type="button"
            className={`${styles.optionRow} ${
              i === selectedIndex ? styles.optionRowActive : ""
            }`}
            onMouseEnter={() => onHover(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(o);
            }}
          >
            <span className={styles.optionName}>{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
