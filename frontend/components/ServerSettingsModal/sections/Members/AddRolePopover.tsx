"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import RolePill from "@/components/common/RolePill";
import { roleColorHex } from "@/lib/roleColor";
import type { Role } from "@/lib/discord";
import styles from "./AddRolePopover.module.css";

interface Props {
  x: number;
  y: number;
  roles: Role[];
  onAdd: (roleId: number) => void;
  onClose: () => void;
}

/**
 * Small anchored popover that assigns a role to a member (PUT). Frontend-only:
 * member roles are write-only, so this is add-only — it lists every assignable
 * role without indicating which the member already has.
 */
export default function AddRolePopover({ x, y, roles, onAdd, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  // Exclude the default @everyone role (cannot be assigned/removed).
  const assignable = roles.filter((r) => !r.is_default);
  const left = Math.max(8, Math.min(x, window.innerWidth - 228));
  const top = Math.max(8, Math.min(y, window.innerHeight - 312));

  return createPortal(
    <div ref={ref} className={styles.popover} style={{ left, top }} role="menu">
      <div className={styles.header}>Add Role</div>
      <div className={styles.list}>
        {assignable.length === 0 ? (
          <div className={styles.empty}>No roles to add</div>
        ) : (
          assignable.map((r) => (
            <button
              key={r.role_id}
              type="button"
              role="menuitem"
              className={styles.item}
              onClick={() => {
                onAdd(r.role_id);
                onClose();
              }}
            >
              <RolePill name={r.name} color={roleColorHex(r.color)} />
            </button>
          ))
        )}
      </div>
    </div>,
    document.body,
  );
}
