"use client";

import React from "react";
import { SlidersIcon } from "@/components/icons";
import type { GuildMember, Role } from "@/lib/discord";
import type { FilterColumn } from "./types";
import MemberRow from "./MemberRow";
import styles from "./MembersTable.module.css";

interface Props {
  members: GuildMember[];
  roles: Role[];
  selectedIds: Set<number>;
  allSelected: boolean;
  canManageRoles: boolean;
  activeFilters: Set<FilterColumn>;
  /** user_ids the current user is allowed to select (ban). Others render a
   *  disabled checkbox. */
  selectableIds: Set<number>;
  /** Shift+Meta held → date columns show absolute timestamps instead of relative. */
  exactTime: boolean;
  /** Rendered in the body when there are no rows (search/filter miss), so the
   *  column headers + filter sliders stay visible for adjustment. */
  emptyNode?: React.ReactNode;
  onToggleAll: () => void;
  onToggleRow: (userId: number) => void;
  onAddRole: (e: React.MouseEvent, member: GuildMember) => void;
  onRowMenu: (e: React.MouseEvent, member: GuildMember) => void;
  /** Open the Mod View panel for a member (row quick-action). */
  onOpenModView: (member: GuildMember) => void;
  onFilterClick: (col: FilterColumn, rect: DOMRect) => void;
}

// `null` key = no functional filter (Name — search covers it; the sliders icon
// stays for visual parity with the reference but is inert).
const COLUMNS: { label: string; key: FilterColumn | null }[] = [
  { label: "Name", key: null },
  { label: "Member Since", key: "memberSince" },
  { label: "Joined Discord", key: "joinedDiscord" },
  { label: "Join Method", key: "joinMethod" },
  { label: "Roles", key: "roles" },
  { label: "Signals", key: "signals" },
];

export default function MembersTable({
  members,
  roles,
  selectedIds,
  allSelected,
  canManageRoles,
  activeFilters,
  selectableIds,
  exactTime,
  emptyNode,
  onToggleAll,
  onToggleRow,
  onAddRole,
  onRowMenu,
  onOpenModView,
  onFilterClick,
}: Props) {
  return (
    <div className={styles.table}>
      <div className={styles.headerRow}>
        <div className={styles.headCheck}>
          <input
            type="checkbox"
            className={styles.checkbox}
            checked={allSelected}
            disabled={selectableIds.size === 0}
            onChange={onToggleAll}
            aria-label="Select all members on this page"
          />
        </div>
        {COLUMNS.map(({ label, key }) => (
          <div key={label} className={styles.headCell}>
            <span className={styles.headLabel}>{label}</span>
            {/* Name has no filter — no sliders affordance. */}
            {key && (
              <button
                type="button"
                data-member-filter-btn
                className={`${styles.filterBtn} ${activeFilters.has(key) ? styles.filterBtnActive : ""}`}
                aria-label={`Filter by ${label}`}
                aria-pressed={activeFilters.has(key)}
                onClick={(e) => onFilterClick(key, e.currentTarget.getBoundingClientRect())}
              >
                <SlidersIcon width={14} height={14} />
              </button>
            )}
          </div>
        ))}
        <div aria-hidden="true" />
      </div>

      <div className={styles.body}>
        {members.length === 0
          ? emptyNode
          : members.map((m) => (
              <MemberRow
                key={m.member_id}
                member={m}
                roles={roles}
                selected={selectedIds.has(m.user_id)}
                selectable={selectableIds.has(m.user_id)}
                exactTime={exactTime}
                canManageRoles={canManageRoles}
                onToggleSelect={onToggleRow}
                onAddRole={onAddRole}
                onRowMenu={onRowMenu}
                onOpenModView={onOpenModView}
              />
            ))}
      </div>
    </div>
  );
}
