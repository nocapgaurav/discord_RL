"use client";

import React, { useMemo, useState } from "react";
import Radio from "@/components/common/Radio";
import { ChevronRightIcon, LinkIcon, SearchIcon } from "@/components/icons";
import { JOIN_METHOD_CATEGORIES } from "./filterConfig";
import type { JoinMethodValue } from "./types";
import styles from "./JoinMethodFilter.module.css";

interface Props {
  /** The guild's invite codes (filter options). */
  codes: string[];
  value: JoinMethodValue;
  onChange: (next: JoinMethodValue) => void;
}

/**
 * Join Method filter (single-select). Main view: an invite-code search +
 * "All" + the guild's invite codes, then an "Other Join Methods ›" row that
 * swaps to a submenu of the non-invite categories. Mirrors the reference.
 */
export default function JoinMethodFilter({ codes, value, onChange }: Props) {
  const [view, setView] = useState<"main" | "other">(
    value.kind === "category" ? "other" : "main",
  );
  const [query, setQuery] = useState("");

  // Re-sync the visible submenu when the parent resets/restores the filter, so
  // the panel never shows "Other" while value.kind is "all"/"code" (or vice versa).
  React.useEffect(() => {
    setView(value.kind === "category" ? "other" : "main");
  }, [value.kind]);

  const shownCodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? codes.filter((c) => c.toLowerCase().includes(q)) : codes;
  }, [codes, query]);

  if (view === "other") {
    return (
      <div className={styles.root}>
        <button type="button" className={styles.backHeader} onClick={() => setView("main")}>
          <ChevronRightIcon className={styles.chevronBack} width={16} height={16} />
          <span className={styles.backLabel}>Other Join Methods</span>
        </button>
        <div className={styles.list} role="radiogroup" aria-label="Other join methods">
          {JOIN_METHOD_CATEGORIES.map((c) => {
            const Icon = c.icon;
            const selected = value.kind === "category" && value.category === c.value;
            return (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={styles.option}
                onClick={() => onChange({ kind: "category", category: c.value })}
              >
                <span className={styles.left}>
                  <Icon className={styles.icon} width={18} height={18} />
                  <span className={styles.label}>{c.label}</span>
                </span>
                <Radio checked={selected} />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.searchWrap}>
        <SearchIcon className={styles.searchIcon} width={16} height={16} />
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Enter invite code…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Enter invite code"
          autoFocus
        />
      </div>

      <div className={styles.divider} />

      <div className={styles.list} role="radiogroup" aria-label="Join method">
        <button
          type="button"
          role="radio"
          aria-checked={value.kind === "all"}
          className={styles.option}
          onClick={() => onChange({ kind: "all" })}
        >
          <span className={styles.label}>All</span>
          <Radio checked={value.kind === "all"} />
        </button>

        {shownCodes.map((code) => {
          const selected = value.kind === "code" && value.code === code;
          return (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={selected}
              className={styles.option}
              onClick={() => onChange({ kind: "code", code })}
            >
              <span className={styles.left}>
                <LinkIcon className={styles.icon} width={16} height={16} />
                <span className={styles.label}>{code}</span>
              </span>
              <Radio checked={selected} />
            </button>
          );
        })}
      </div>

      <div className={styles.divider} />

      <button
        type="button"
        className={`${styles.option} ${styles.otherRow}`}
        onClick={() => setView("other")}
      >
        <span className={styles.label}>Other Join Methods</span>
        <ChevronRightIcon className={styles.chevron} width={16} height={16} />
      </button>
    </div>
  );
}
