"use client";

import React, { useEffect, useRef } from "react";
import { SlashCommand } from "./slashCommands";
import {
  HistoryClockIcon,
  SlashCategoryIcon,
  SlashCommandBadgeIcon,
} from "@/components/icons";
import styles from "./SlashCommandPopup.module.css";

interface Props {
  /** The full visible list, in render order. The parent guarantees this is
   *  [...recent, ...builtin] — index 0 is the first row the user sees. */
  commands: SlashCommand[];
  /** How many of the leading items are "recent". The popup uses this only to
   *  draw the section divider, never to reorder rows. */
  recentCount: number;
  selectedIndex: number;
  onHover: (index: number) => void;
  onSelect: (command: SlashCommand) => void;
}

export default function SlashCommandPopup({
  commands,
  recentCount,
  selectedIndex,
  onHover,
  onSelect,
}: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedIndex < 0) return;
    // Find the Nth `.row` element (skipping section headers) and scroll it.
    const rows = listRef.current?.querySelectorAll(`.${styles.row}`);
    rows?.[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (commands.length === 0) return null;

  function renderRow(cmd: SlashCommand, i: number, isRecent: boolean) {
    const required = cmd.params?.filter((p) => p.required) ?? [];
    const optional = cmd.params?.filter((p) => !p.required) ?? [];
    const hasParams = required.length > 0 || optional.length > 0;
    return (
      <button
        key={cmd.name}
        type="button"
        className={`${styles.row} ${i === selectedIndex ? styles.rowActive : ""}`}
        onMouseEnter={() => onHover(i)}
        onMouseDown={(e) => {
          e.preventDefault();
          onSelect(cmd);
        }}
      >
        {isRecent ? (
          <SlashCommandBadgeIcon
            className={styles.rowBadgeIcon}
            width={32}
            height={32}
          />
        ) : (
          <span className={styles.rowSlashIcon}>/</span>
        )}
        <span className={styles.rowBody}>
          <span className={styles.rowTopLine}>
            <span className={styles.rowName}>/{cmd.name}</span>
            {hasParams && (
              <span className={styles.rowParams}>
                {required.map((p) => (
                  <span key={p.name} className={styles.rowParamChip}>
                    {p.name}
                  </span>
                ))}
                {optional.length > 0 && (
                  <span
                    className={styles.rowOptional}
                    data-tooltip={optional.map((p) => p.name).join(", ")}
                    title={optional.map((p) => p.name).join(", ")}
                  >
                    +{optional.length} optional
                  </span>
                )}
              </span>
            )}
          </span>
          <span className={styles.rowDesc}>{cmd.description}</span>
        </span>
        <span className={styles.rowBadge}>Built-In</span>
      </button>
    );
  }

  const recent = commands.slice(0, recentCount);
  const builtin = commands.slice(recentCount);

  return (
    <div className={styles.popup}>
      <nav className={styles.rail} aria-label="Command categories">
        <button type="button" className={styles.railBtn} title="Recently used" aria-label="Recently used">
          <HistoryClockIcon width={20} height={20} />
        </button>
        <button
          type="button"
          className={`${styles.railBtn} ${styles.railBtnActive}`}
          title="Built-In"
          aria-label="Built-In"
        >
          <SlashCategoryIcon width={20} height={20} />
        </button>
      </nav>
      <div className={styles.main}>
        <div ref={listRef} className={styles.list}>
          {recent.length > 0 && (
            <>
              <div className={styles.sectionHeader}>
                <HistoryClockIcon width={14} height={14} className={styles.sectionHeaderIcon} />
                <span className={styles.sectionHeaderLabel}>Frequently Used</span>
              </div>
              {recent.map((cmd, i) => renderRow(cmd, i, true))}
            </>
          )}
          {builtin.length > 0 && (
            <>
              <div className={styles.sectionHeader}>
                <SlashCategoryIcon width={14} height={14} className={styles.sectionHeaderIcon} />
                <span className={styles.sectionHeaderLabel}>Built-In</span>
              </div>
              {builtin.map((cmd, i) => renderRow(cmd, recentCount + i, false))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
