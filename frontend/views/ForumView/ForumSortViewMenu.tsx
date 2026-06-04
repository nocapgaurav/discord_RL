"use client";

import React, { useEffect, useRef } from "react";
import Radio from "@/components/common/Radio";
import { useEscapeKey } from "@/lib/useEscapeKey";
import styles from "./ForumSortViewMenu.module.css";

export type ForumSort = "recent" | "date";
export type ForumLayout = "list" | "gallery";

const SORT_DEFAULT: ForumSort = "recent";
const LAYOUT_DEFAULT: ForumLayout = "list";

interface Props {
  sort: ForumSort;
  layout: ForumLayout;
  onSortChange: (sort: ForumSort) => void;
  onLayoutChange: (layout: ForumLayout) => void;
  onClose: () => void;
}

/**
 * The forum "Sort & view" popover — Sort By (Recently active / Date posted),
 * View As (List / Gallery), and a Reset-to-default footer. Anchored below the
 * Sort & view chip; closes on outside-click / Escape.
 */
export default function ForumSortViewMenu({
  sort,
  layout,
  onSortChange,
  onLayoutChange,
  onClose,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEscapeKey(onClose);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  return (
    <div ref={ref} className={styles.menu} role="menu" aria-label="Sort and view options">
      <div className={styles.sectionLabel}>Sort By</div>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={sort === "recent"}
        className={styles.row}
        onClick={() => onSortChange("recent")}
      >
        <span className={styles.rowLabel}>Recently active</span>
        <Radio checked={sort === "recent"} />
      </button>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={sort === "date"}
        className={styles.row}
        onClick={() => onSortChange("date")}
      >
        <span className={styles.rowLabel}>Date posted</span>
        <Radio checked={sort === "date"} />
      </button>

      <div className={styles.divider} />

      <div className={styles.sectionLabel}>View As</div>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={layout === "list"}
        className={styles.row}
        onClick={() => onLayoutChange("list")}
      >
        <span className={styles.rowLabel}>List</span>
        <Radio checked={layout === "list"} />
      </button>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={layout === "gallery"}
        className={styles.row}
        onClick={() => onLayoutChange("gallery")}
      >
        <span className={styles.rowLabel}>Gallery</span>
        <Radio checked={layout === "gallery"} />
      </button>

      <div className={styles.divider} />

      <button
        type="button"
        role="menuitem"
        className={styles.row}
        onClick={() => {
          onSortChange(SORT_DEFAULT);
          onLayoutChange(LAYOUT_DEFAULT);
        }}
      >
        <span className={styles.rowLabel}>Reset to default</span>
      </button>
    </div>
  );
}
