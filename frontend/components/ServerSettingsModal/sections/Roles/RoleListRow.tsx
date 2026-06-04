"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { RoleShieldIcon, MembersIcon, PencilIcon, EyeIcon, LockIcon, MoreIcon } from "@/components/icons";
import { roleColorHex } from "@/lib/roleColor";
import type { Role } from "@/lib/discord";
import RoleMoreMenu from "./RoleMoreMenu";
import type { RoleDropLine } from "./useRoleReorderDnd";
import styles from "./RoleListRow.module.css";

type Anchor = { top: number; left: number; right: number; bottom: number };

interface Props {
  role: Role;
  memberCount: number;
  /** @everyone is pinned and not draggable. */
  draggable: boolean;
  /** Green insertion-line edge while another row is dragged over this one. */
  dropLine: RoleDropLine;
  /** False when the current user can't manage this role (role sits at/above
   *  their highest role and they aren't the owner). Renders a lock beside the
   *  name and swaps the Edit affordance for a read-only View (Discord parity). */
  locked: boolean;
  onOpen: (roleId: number) => void;
  /** Open the role editor straight on its Manage Members tab (member count click). */
  onViewMembers: (roleId: number) => void;
  /** Delete a role (from the "…" menu) — opens the confirm dialog in the parent. */
  onDelete: (role: Role) => void;
}

const DEFAULT_ROLE_COLOR = "#99aab5";

/**
 * One row in the Roles LIST landing: tinted role shield + name + member count +
 * edit / more actions. Sortable via @dnd-kit (the parent owns the DndContext);
 * the row body carries the drag listeners while the action buttons stop
 * propagation so a click on them never starts a drag or opens the editor twice.
 */
export default function RoleListRow({ role, memberCount, draggable, dropLine, locked, onOpen, onViewMembers, onDelete }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: role.role_id,
    disabled: !draggable,
  });
  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);

  // @dnd-kit doesn't preventDefault the synthetic `click` the browser fires
  // after a drag, so a drag-to-reorder would also trigger this row's onClick —
  // opening the editor and masking the reorder. Flag that a drag just happened
  // and clear it one frame after `isDragging` flips off, so the trailing click
  // is swallowed but the next genuine click still opens the editor. (Same
  // pattern as the working server-rail drag in ServerRail/dnd/DraggableGuild.)
  const justDraggedRef = useRef(false);
  useEffect(() => {
    if (isDragging) {
      justDraggedRef.current = true;
    } else if (justDraggedRef.current) {
      const id = requestAnimationFrame(() => {
        justDraggedRef.current = false;
      });
      return () => cancelAnimationFrame(id);
    }
  }, [isDragging]);
  const handleRowClick = () => {
    if (justDraggedRef.current || isDragging) return;
    onOpen(role.role_id);
  };

  const color = roleColorHex(role.color) ?? DEFAULT_ROLE_COLOR;
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.row} ${draggable ? styles.draggable : ""} ${isDragging ? styles.dragging : ""}`}
      onClick={handleRowClick}
      onDragStart={(e) => e.preventDefault()}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
    >
      {dropLine && (
        <span
          aria-hidden="true"
          className={`${styles.dropLine} ${dropLine === "before" ? styles.dropLineBefore : styles.dropLineAfter}`}
        />
      )}
      <div className={styles.nameCol}>
        <RoleShieldIcon className={styles.shield} width={20} height={20} color={color} />
        {locked && <LockIcon className={styles.lock} width={16} height={16} />}
        <span className={styles.name}>{role.name}</span>
      </div>

      <div className={styles.memberCol}>
        <button
          type="button"
          className={styles.memberBtn}
          aria-label={`View members of ${role.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onViewMembers(role.role_id);
          }}
        >
          <span className={styles.count}>{memberCount}</span>
          {/* The "View members" hint shows only while the count icon itself is
              hovered, anchored to its right. */}
          <span className={styles.iconWrap}>
            <MembersIcon className={styles.memberIcon} width={18} height={18} />
            <span className={styles.viewMembersPill} aria-hidden="true">View members</span>
          </span>
        </button>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.actionBtn}
          aria-label={`${locked ? "View" : "Edit"} ${role.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(role.role_id);
          }}
        >
          {locked ? <EyeIcon width={20} height={20} /> : <PencilIcon width={20} height={20} />}
        </button>
        <button
          type="button"
          className={styles.actionBtn}
          aria-label={`More options for ${role.name}`}
          aria-haspopup="menu"
          aria-expanded={menuAnchor != null}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            setMenuAnchor(
              menuAnchor
                ? null
                : { top: r.top, left: r.left, right: r.right, bottom: r.bottom },
            );
          }}
        >
          <MoreIcon width={20} height={20} />
        </button>
      </div>

      {menuAnchor && (
        <RoleMoreMenu
          anchor={menuAnchor}
          canDelete={!locked}
          onDelete={() => onDelete(role)}
          onClose={() => setMenuAnchor(null)}
        />
      )}
    </div>
  );
}
