"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { DndContext, closestCenter } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeftIcon, PlusIcon } from "@/components/icons";
import { roleColorHex } from "@/lib/roleColor";
import type { Role } from "@/lib/discord";
import { useRoleReorderDnd, type RoleDropLine } from "./useRoleReorderDnd";
import styles from "./RoleRail.module.css";

interface Props {
  /** All roles, sorted by position descending (@everyone last). */
  roles: Role[];
  selectedId: number | null;
  /** True when the current user can manage (drag-reorder) the given role. */
  canManage: (role: Role) => boolean;
  onSelect: (roleId: number) => void;
  /** New order of non-default role ids, top-first (same handler as the list). */
  onReorder: (orderedRoleIds: number[]) => void;
  onBack: () => void;
  onCreate: () => void;
  creating: boolean;
}

const DEFAULT_ROLE_COLOR = "#99aab5";

/** Middle column of the Roles edit view: a "← Back / +" header + the role list,
 *  letting you switch between roles without returning to the landing list. The
 *  non-default roles are drag-sortable (shares `useRoleReorderDnd` with the
 *  landing table); the pinned @everyone role sits last and isn't draggable. */
export default function RoleRail({
  roles,
  selectedId,
  canManage,
  onSelect,
  onReorder,
  onBack,
  onCreate,
  creating,
}: Props) {
  const sortable = useMemo(() => roles.filter((r) => !r.is_default), [roles]);
  const everyone = useMemo(() => roles.find((r) => r.is_default) ?? null, [roles]);
  const { sensors, onDragStart, onDragOver, onDragEnd, onDragCancel, getDropLine, isReorderDisabled } =
    useRoleReorderDnd(sortable, canManage, onReorder);

  return (
    <div className={styles.rail}>
      <div className={styles.header}>
        <button type="button" className={styles.backBtn} onClick={onBack}>
          <ArrowLeftIcon width={24} height={24} />
          <span className={styles.backLabel}>Back</span>
        </button>
        <button
          type="button"
          className={styles.addBtn}
          aria-label="Create role"
          onClick={onCreate}
          disabled={creating}
        >
          <PlusIcon width={20} height={20} />
        </button>
      </div>

      <div className={styles.list}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <SortableContext
            items={sortable.map((r) => r.role_id)}
            strategy={verticalListSortingStrategy}
          >
            {sortable.map((r) => (
              <RoleRailItem
                key={r.role_id}
                role={r}
                selected={r.role_id === selectedId}
                draggable={!isReorderDisabled(r)}
                dropLine={getDropLine(r.role_id)}
                onSelect={onSelect}
              />
            ))}
          </SortableContext>
        </DndContext>

        {everyone && (
          <button
            type="button"
            className={`${styles.item} ${everyone.role_id === selectedId ? styles.itemSelected : ""}`}
            onClick={() => onSelect(everyone.role_id)}
          >
            <span
              className={styles.dot}
              style={{ backgroundColor: roleColorHex(everyone.color) ?? DEFAULT_ROLE_COLOR }}
            />
            <span className={styles.itemName}>{everyone.name}</span>
          </button>
        )}
      </div>
    </div>
  );
}

interface ItemProps {
  role: Role;
  selected: boolean;
  draggable: boolean;
  dropLine: RoleDropLine;
  onSelect: (roleId: number) => void;
}

/** One draggable rail entry. Mirrors RoleListRow's drag handling: a "just
 *  dragged" ref swallows the synthetic click after a drop so a reorder doesn't
 *  also switch the selected role. */
function RoleRailItem({ role, selected, draggable, dropLine, onSelect }: ItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: role.role_id,
    disabled: !draggable,
  });
  const draggedRef = useRef(false);
  useEffect(() => {
    if (isDragging) {
      draggedRef.current = true;
    } else if (draggedRef.current) {
      const id = requestAnimationFrame(() => {
        draggedRef.current = false;
      });
      return () => cancelAnimationFrame(id);
    }
  }, [isDragging]);

  const handleClick = () => {
    if (draggedRef.current || isDragging) return;
    onSelect(role.role_id);
  };

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
  };

  return (
    <button
      type="button"
      ref={setNodeRef}
      style={style}
      className={`${styles.item} ${selected ? styles.itemSelected : ""} ${draggable ? styles.draggable : ""} ${isDragging ? styles.dragging : ""}`}
      onClick={handleClick}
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
      <span
        className={styles.dot}
        style={{ backgroundColor: roleColorHex(role.color) ?? DEFAULT_ROLE_COLOR }}
      />
      <span className={styles.itemName}>{role.name}</span>
    </button>
  );
}
