"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, CloseIcon } from "@/components/icons";
import type { Role } from "@/lib/discord";
import styles from "./RoleTokenSelect.module.css";

interface Props {
  /** Assignable roles (the caller passes the guild's roles; @everyone is filtered out). */
  roles: Role[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}

/**
 * Token multi-select for the Prune dialog's "Also include members with these
 * roles": selected roles render as removable chips inside the control, and a
 * caret opens a checkbox dropdown of every assignable role.
 */
export default function RoleTokenSelect({ roles, selectedIds, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const assignable = roles.filter((r) => !r.is_default);
  const selected = assignable.filter((r) => selectedIds.includes(r.role_id));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const toggle = (id: number) =>
    onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);

  return (
    <div className={styles.root} ref={ref}>
      <div className={styles.control} onClick={() => setOpen((v) => !v)} role="button" tabIndex={0}>
        <div className={styles.tokens}>
          {selected.map((r) => (
            <span key={r.role_id} className={styles.chip}>
              {r.name}
              <button
                type="button"
                className={styles.chipRemove}
                aria-label={`Remove ${r.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(r.role_id);
                }}
              >
                <CloseIcon width={14} height={14} />
              </button>
            </span>
          ))}
          {selected.length === 0 && <span className={styles.placeholder}>Select…</span>}
        </div>
        <ChevronDownIcon
          className={`${styles.caret} ${open ? styles.caretOpen : ""}`}
          width={20}
          height={20}
        />
      </div>

      {open && (
        <div className={styles.menu} role="listbox" aria-label="Roles">
          {assignable.length === 0 ? (
            <div className={styles.empty}>No roles</div>
          ) : (
            assignable.map((r) => {
              const checked = selectedIds.includes(r.role_id);
              return (
                <button
                  key={r.role_id}
                  type="button"
                  role="option"
                  aria-selected={checked}
                  className={styles.option}
                  onClick={() => toggle(r.role_id)}
                >
                  <span className={styles.optionLabel}>{r.name}</span>
                  <span className={`${styles.checkbox} ${checked ? styles.checkboxChecked : ""}`} />
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
