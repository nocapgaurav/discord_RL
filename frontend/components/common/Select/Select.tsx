"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, SelectedCheckIcon } from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import styles from "./Select.module.css";

export interface SelectOption {
  /** Stable identity used for `value` + `onChange`. */
  value: string;
  /** Visible row text (also displayed in the trigger when this option is selected). */
  label: string;
  /** Leading icon for both the trigger (when selected) and the menu row. */
  icon?: React.ReactNode;
  /** Small uppercase trailing label — e.g. parent category for channel rows. */
  caption?: string;
}

interface Props {
  /** Currently-selected option value. */
  value: string;
  /** When provided, the trigger becomes a working combobox: clicking opens a
   *  menu and picking an option fires `onChange`. Omit for a static value chip. */
  options?: SelectOption[];
  /** Required alongside `options`. Receives the new value. */
  onChange?: (next: string) => void;
  /** Trigger-only display overrides (used when `options` is omitted, or when the
   *  current value is not in the options list). */
  icon?: React.ReactNode;
  caption?: string;
  /** Trigger label fallback when `value` is empty and no matching option exists. */
  placeholder?: string;
  /** Accessible label for the trigger button. */
  ariaLabel: string;
  /** When true, the trigger renders dimmed and is not clickable. */
  disabled?: boolean;
  /** Override the full-width default; pass a fixed CSS width when needed. */
  className?: string;
}

/**
 * Discord-style combobox. Two modes:
 *
 *  - **Static** (no `options`) — the trigger renders the `value` + optional
 *    `icon` / `caption` and is inert (or routes an `onChange` upward via a
 *    custom click handler elsewhere).
 *  - **Combobox** (with `options` + `onChange`) — the trigger opens a popover
 *    list; selecting a row closes the menu and fires `onChange`.
 */
export default function Select({
  value,
  options,
  onChange,
  icon,
  caption,
  placeholder,
  ariaLabel,
  disabled = false,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const interactive = !!options && !disabled;
  const selected = options?.find((o) => o.value === value);
  const displayLabel = selected?.label ?? value ?? placeholder ?? "";
  const displayIcon = selected?.icon ?? icon;
  const displayCaption = selected?.caption ?? caption;

  useEscapeKey(() => setOpen(false), open);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  function handleTriggerClick() {
    if (!interactive) return;
    setOpen((v) => !v);
  }

  function handlePick(next: string) {
    setOpen(false);
    onChange?.(next);
  }

  return (
    <div ref={wrapperRef} className={`${styles.wrapper} ${className ?? ""}`}>
      <button
        type="button"
        className={`${styles.trigger} ${disabled ? styles.disabled : ""}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={handleTriggerClick}
      >
        <span className={styles.content}>
          {displayIcon && <span className={styles.icon}>{displayIcon}</span>}
          <span className={styles.value}>{displayLabel}</span>
          {displayCaption && <span className={styles.caption}>{displayCaption}</span>}
        </span>
        <ChevronDownIcon
          className={`${styles.caret} ${open ? styles.caretOpen : ""}`}
          width={18}
          height={18}
        />
      </button>

      {open && options && (
        <div className={styles.menu} role="listbox" aria-label={ariaLabel}>
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={`${styles.option} ${active ? styles.optionActive : ""}`}
                onClick={() => handlePick(opt.value)}
              >
                <span className={styles.optionLeft}>
                  {opt.icon && <span className={styles.optionIcon}>{opt.icon}</span>}
                  <span className={styles.optionLabel}>{opt.label}</span>
                  {opt.caption && <span className={styles.optionCaption}>{opt.caption}</span>}
                </span>
                {active && (
                  <span className={styles.optionCheck} aria-hidden="true">
                    <SelectedCheckIcon width={20} height={20} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
