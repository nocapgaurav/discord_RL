"use client";

import React, { useState } from "react";
import Radio from "@/components/common/Radio";
import { ChevronRightIcon } from "@/components/icons";
import { DATE_PRESETS } from "./filterConfig";
import type { DateFilter } from "./types";
import styles from "./DateRangeFilter.module.css";

interface Props {
  value: DateFilter;
  onChange: (next: DateFilter) => void;
}

/**
 * Date-range single-select for the Member Since / Joined Discord columns:
 * All / Past 1 hr … Past 3 months radio rows + an expandable Custom Range
 * with after / before date inputs. Mirrors the reference screenshot.
 */
export default function DateRangeFilter({ value, onChange }: Props) {
  const [customOpen, setCustomOpen] = useState(value.preset === "custom");

  // Keep the Custom-Range disclosure in sync with parent-driven value changes
  // (reset / load a saved filter) so the UI never disagrees with value.preset.
  React.useEffect(() => {
    setCustomOpen(value.preset === "custom");
  }, [value.preset]);

  return (
    <div className={styles.root}>
      <div className={styles.list} role="radiogroup" aria-label="Date range">
        {DATE_PRESETS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={value.preset === opt.value}
            className={styles.option}
            onClick={() => {
              setCustomOpen(false);
              onChange({ preset: opt.value });
            }}
          >
            <span className={styles.label}>{opt.label}</span>
            <Radio checked={value.preset === opt.value} />
          </button>
        ))}
      </div>

      <div className={styles.divider} />

      <button
        type="button"
        className={`${styles.option} ${styles.customRow}`}
        aria-expanded={customOpen}
        onClick={() => {
          setCustomOpen((v) => !v);
          if (value.preset !== "custom") onChange({ preset: "custom", after: value.after, before: value.before });
        }}
      >
        <span className={styles.label}>Custom Range</span>
        <ChevronRightIcon
          className={`${styles.chevron} ${customOpen ? styles.chevronOpen : ""}`}
          width={16}
          height={16}
        />
      </button>

      {customOpen && (
        <div className={styles.custom}>
          <label className={styles.dateField}>
            <span className={styles.dateLabel}>After</span>
            <input
              type="date"
              className={styles.dateInput}
              value={value.after ?? ""}
              max={value.before || undefined}
              onChange={(e) =>
                onChange({ preset: "custom", after: e.target.value || undefined, before: value.before })
              }
            />
          </label>
          <label className={styles.dateField}>
            <span className={styles.dateLabel}>Before</span>
            <input
              type="date"
              className={styles.dateInput}
              value={value.before ?? ""}
              min={value.after || undefined}
              onChange={(e) =>
                onChange({ preset: "custom", after: value.after, before: e.target.value || undefined })
              }
            />
          </label>
        </div>
      )}
    </div>
  );
}
