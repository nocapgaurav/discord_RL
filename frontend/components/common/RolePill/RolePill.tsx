"use client";

import React from "react";
import { CloseIcon } from "@/components/icons";
import styles from "./RolePill.module.css";

interface Props {
  /** Role name shown in the pill. */
  name: string;
  /** Role colour as `#RRGGBB`; null → a neutral grey dot (e.g. @everyone / no colour). */
  color?: string | null;
  /** When true, renders a trailing × that calls `onRemove`. */
  removable?: boolean;
  onRemove?: () => void;
  className?: string;
}

/**
 * Discord role chip — a coloured dot + role name, optionally removable. Used by
 * the Members table ROLES column, the add-role popover, and the Roles list.
 * Candidate to upstream to `rl_components`.
 */
export default function RolePill({ name, color, removable = false, onRemove, className }: Props) {
  return (
    <span className={`${styles.pill} ${className ?? ""}`}>
      <span
        className={styles.dot}
        style={{ backgroundColor: color ?? "var(--text-muted)" }}
        aria-hidden="true"
      />
      <span className={styles.name}>{name}</span>
      {removable && (
        <button
          type="button"
          className={styles.remove}
          aria-label={`Remove ${name} role`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove?.();
          }}
        >
          <CloseIcon width={12} height={12} />
        </button>
      )}
    </span>
  );
}
