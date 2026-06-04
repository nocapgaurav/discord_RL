"use client";

import React, { useMemo, useState } from "react";
import { DndContext, closestCenter } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import SearchInput from "@/components/common/SearchInput";
import Button from "@/components/common/Button";
import { MembersIcon, ChevronRightIcon } from "@/components/icons";
import type { Role } from "@/lib/discord";
import RoleListRow from "./RoleListRow";
import { useRoleReorderDnd } from "./useRoleReorderDnd";
import styles from "./RolesListView.module.css";

interface Props {
  /** Non-default roles, already sorted by position descending. */
  roles: Role[];
  everyoneRole: Role | null;
  memberCounts: Map<number, number>;
  creating: boolean;
  /** True when the current user can manage (edit) the given role. Drives the
   *  per-row lock badge + View/Edit affordance. */
  canManage: (role: Role) => boolean;
  onOpen: (roleId: number) => void;
  /** Open the role editor on its Manage Members tab (member-count click). */
  onViewMembers: (roleId: number) => void;
  onCreate: () => void;
  /** New order of non-default role ids, top-first (highest hierarchy first). */
  onReorder: (orderedRoleIds: number[]) => void;
  onDelete: (role: Role) => void;
}

/**
 * Roles LIST landing (Discord's new two-level Roles UI). @everyone is the
 * "Default Permissions" card (not a draggable row); the list below holds the
 * other roles, drag-sortable via @dnd-kit. Reorder is disabled while searching.
 */
export default function RolesListView({
  roles,
  everyoneRole,
  memberCounts,
  creating,
  canManage,
  onOpen,
  onViewMembers,
  onCreate,
  onReorder,
  onDelete,
}: Props) {
  const [query, setQuery] = useState("");
  // Reorder over the full non-default set (`roles`), not the search subset —
  // drag is disabled while searching so the two never diverge mid-drag.
  const { sensors, onDragStart, onDragOver, onDragEnd, onDragCancel, getDropLine, isReorderDisabled } =
    useRoleReorderDnd(roles, canManage, onReorder);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => (q ? roles.filter((r) => r.name.toLowerCase().includes(q)) : roles),
    [roles, q],
  );

  return (
    <div className={styles.root}>
      <h2 className={styles.title}>Roles</h2>
      <p className={styles.desc}>
        Use roles to group your server members and assign permissions.
      </p>

      {everyoneRole && (
        <button
          type="button"
          className={styles.defaultCard}
          onClick={() => onOpen(everyoneRole.role_id)}
        >
          <span className={styles.defaultIcon}>
            <MembersIcon width={20} height={20} />
          </span>
          <span className={styles.defaultText}>
            <span className={styles.defaultTitle}>Default Permissions</span>
            <span className={styles.defaultSub}>@everyone • applies to all server members</span>
          </span>
          <ChevronRightIcon className={styles.defaultChevron} width={24} height={24} />
        </button>
      )}

      <div className={styles.controls}>
        <div className={styles.searchWrap}>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search Roles"
            ariaLabel="Search roles"
          />
        </div>
        <Button variant="primary" className={styles.createBtn} onClick={onCreate} disabled={creating}>
          {creating ? "Creating…" : "Create Role"}
        </Button>
      </div>

      <p className={styles.helper}>
        Members use the color of the highest role they have on this list. Drag roles to reorder them.{" "}
        <a
          className={styles.helperLink}
          href="#"
          target="_blank"
          rel="noreferrer"
        >
          Need help with permissions?
        </a>
      </p>

      <div className={styles.tableHead}>
        <span className={styles.colRoles}>Roles – {roles.length}</span>
        <span className={styles.colMembers}>Members</span>
        <span className={styles.colActions} aria-hidden="true" />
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
            items={filtered.map((r) => r.role_id)}
            strategy={verticalListSortingStrategy}
          >
            {filtered.map((r) => (
              <RoleListRow
                key={r.role_id}
                role={r}
                memberCount={memberCounts.get(r.role_id) ?? 0}
                draggable={!q && !isReorderDisabled(r)}
                dropLine={q ? null : getDropLine(r.role_id)}
                locked={!canManage(r)}
                onOpen={onOpen}
                onViewMembers={onViewMembers}
                onDelete={onDelete}
              />
            ))}
          </SortableContext>
        </DndContext>
        {filtered.length === 0 && (
          <p className={styles.empty}>No roles match your search.</p>
        )}
      </div>
    </div>
  );
}
