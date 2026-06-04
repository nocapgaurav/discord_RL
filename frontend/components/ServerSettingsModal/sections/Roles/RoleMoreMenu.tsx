"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ArrowRightIcon, TrashIcon } from "@/components/icons";
import styles from "./RoleMoreMenu.module.css";

interface Props {
  /** Anchor rect (the "…" button) used to position the menu below-right of it. */
  anchor: { top: number; left: number; right: number; bottom: number };
  /** Show the destructive "Delete" item (only for roles the user can manage). */
  canDelete: boolean;
  onDelete: () => void;
  onClose: () => void;
}

const MENU_WIDTH = 220;

/**
 * Row "…" overflow menu for the Roles list. "View Server as Role" is always
 * present but disabled (a Nitro/preview-only feature, inert here, cursor
 * not-allowed). "Delete" only appears for manageable roles and opens the
 * delete-confirm dialog via `onDelete`.
 */
export default function RoleMoreMenu({ anchor, canDelete, onDelete, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // Capture phase + stopPropagation so Escape closes this menu before the
    // settings modal's own Escape handler closes the whole modal.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  // Open downward from the button, aligned to its left edge (extends right into
  // the empty space beside the list — Discord parity). Clamp so it never spills
  // past the viewport's right edge.
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - MENU_WIDTH - 8));
  const top = anchor.bottom + 4;

  return createPortal(
    // React routes events through the portal's *component* tree, so a click here
    // would otherwise bubble to the role row's onClick (opening the editor).
    // Stop it at the menu root.
    <div
      ref={ref}
      className={styles.menu}
      style={{ left, top, width: MENU_WIDTH }}
      role="menu"
      onClick={(e) => e.stopPropagation()}
    >
      <button type="button" className={styles.item} role="menuitem" disabled aria-disabled="true">
        <span>View Server as Role</span>
        <ArrowRightIcon className={styles.itemIcon} width={20} height={20} />
      </button>
      {canDelete && (
        <button
          type="button"
          className={`${styles.item} ${styles.itemDanger}`}
          role="menuitem"
          onClick={() => {
            onDelete();
            onClose();
          }}
        >
          <span>Delete</span>
          <TrashIcon className={styles.itemIcon} width={18} height={18} />
        </button>
      )}
    </div>,
    document.body,
  );
}
