"use client";

import React, { useMemo } from "react";
import { ChevronRightIcon } from "@/components/icons";
import styles from "./MembersPagination.module.css";

interface Props {
  /** Zero-based current page. */
  page: number;
  /** Total number of pages (>= 1). */
  totalPages: number;
  /** Called with the zero-based target page. */
  onChange: (page: number) => void;
}

type Slot = number | "gap";

/**
 * Builds the 1-based page slots with ellipsis gaps, matching Discord's member
 * table: ≤7 pages renders every page; otherwise the first + last + a window
 * around the current page, with "…" filling the elided ranges.
 */
function buildSlots(current: number, total: number): Slot[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const slots: Slot[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) slots.push("gap");
  for (let p = start; p <= end; p += 1) slots.push(p);
  if (end < total - 1) slots.push("gap");
  slots.push(total);
  return slots;
}

export default function MembersPagination({ page, totalPages, onChange }: Props) {
  const current = page + 1; // 1-based for display
  const slots = useMemo(() => buildSlots(current, totalPages), [current, totalPages]);

  return (
    <nav className={styles.pagination} aria-label="Members pagination">
      <button
        type="button"
        className={styles.step}
        onClick={() => onChange(page - 1)}
        disabled={page === 0}
      >
        <ChevronRightIcon className={styles.chevronBack} width={16} height={16} />
        Back
      </button>

      {slots.map((slot, i) =>
        slot === "gap" ? (
          <span key={`gap-${i}`} className={styles.gap} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={slot}
            type="button"
            className={`${styles.page} ${slot === current ? styles.pageActive : ""}`}
            onClick={() => onChange(slot - 1)}
            aria-current={slot === current ? "page" : undefined}
          >
            {slot}
          </button>
        ),
      )}

      <button
        type="button"
        className={styles.step}
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages - 1}
      >
        Next
        <ChevronRightIcon width={16} height={16} />
      </button>
    </nav>
  );
}
