"use client";

import React, { useMemo, useState } from "react";
import { SearchIcon } from "@/components/icons";
import styles from "./MultiCheckFilter.module.css";

export interface MultiCheckOption {
  value: string;
  label: string;
  /** Optional leading colour dot (used by the Roles filter). */
  color?: string;
  /** Greyed + non-toggleable (used by un-tracked Signals). */
  disabled?: boolean;
  /** Native tooltip shown on a disabled row. */
  hint?: string;
}

interface Props {
  options: MultiCheckOption[];
  selected: string[];
  onToggle: (value: string) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
}

/**
 * Searchable checkbox list for the Members column filters: Roles (searchable,
 * colour dots), Join Method (static list), Signals (some rows disabled). Models
 * the search-modal multi-selects; checkbox visual matches the member-table rows.
 */
export default function MultiCheckFilter({
  options,
  selected,
  onToggle,
  searchable = false,
  searchPlaceholder = "Search",
  emptyText = "No options",
}: Props) {
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <div className={styles.root}>
      {searchable && (
        <div className={styles.searchWrap}>
          <SearchIcon className={styles.searchIcon} width={16} height={16} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={searchPlaceholder}
            autoFocus
          />
        </div>
      )}

      <div className={styles.list}>
        {shown.length === 0 ? (
          <div className={styles.empty}>{emptyText}</div>
        ) : (
          shown.map((opt) => {
            const checked = selected.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                role="checkbox"
                aria-checked={checked}
                aria-disabled={opt.disabled || undefined}
                title={opt.disabled ? opt.hint : undefined}
                className={`${styles.option} ${opt.disabled ? styles.optionDisabled : ""}`}
                onClick={() => {
                  if (!opt.disabled) onToggle(opt.value);
                }}
              >
                <span className={styles.left}>
                  {opt.color !== undefined && (
                    <span className={styles.dot} style={{ backgroundColor: opt.color }} />
                  )}
                  <span className={styles.label}>{opt.label}</span>
                </span>
                <span className={`${styles.checkbox} ${checked ? styles.checkboxChecked : ""}`} />
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
