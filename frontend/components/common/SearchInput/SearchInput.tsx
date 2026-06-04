"use client";

import React from "react";
import { SearchIcon } from "@/components/icons";
import styles from "./SearchInput.module.css";

interface Props {
  value: string;
  onChange: (next: string) => void;
  /** Fires on Enter — usually wired to the same handler as a sibling Search button. */
  onSubmit?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  autoFocus?: boolean;
}

/**
 * Pill-shaped search input matching Discord's 40px settings-search pattern
 * (leading magnifier glyph + transparent text input). Layout / colors come
 * from the shared CSS tokens declared in `globals.css` so any future bg /
 * border tweaks land everywhere this atom is used.
 *
 * Upstream candidate to `rl_components` — every Server Settings subsection
 * (Members, Roles, Invites, Emoji, Stickers) shows the same search row.
 */
export default function SearchInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  ariaLabel,
  className,
  autoFocus,
}: Props) {
  return (
    <div className={`${styles.wrap} ${className ?? ""}`}>
      <div className={styles.iconCell} aria-hidden="true">
        <SearchIcon width={16} height={16} />
      </div>
      <input
        type="text"
        className={styles.input}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
        autoFocus={autoFocus}
      />
    </div>
  );
}
