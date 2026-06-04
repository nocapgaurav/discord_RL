"use client";

import React from "react";
import { SlashParam } from "./slashCommands";
import styles from "./SlashQuery.module.css";

interface Props {
  options: SlashParam[];
  headerLabel?: string;
  selectedIndex?: number;
  onHover?: (index: number) => void;
  onPick: (param: SlashParam) => void;
}

/** Lists the available params for a command — clicking one adds it as a chip. */
export default function SlashOptionsPopup({
  options,
  headerLabel = "Options",
  selectedIndex = 0,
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
        {options.map((p, i) => (
          <button
            key={p.name}
            type="button"
            className={`${styles.optionRow} ${i === selectedIndex ? styles.optionRowActive : ""}`}
            onMouseEnter={() => onHover?.(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(p);
            }}
          >
            <span className={styles.optionName}>{p.name}</span>
            {p.description && <span className={styles.optionDesc}>{p.description}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
