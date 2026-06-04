"use client";

import React, { useMemo } from "react";
import Avatar from "@/components/common/Avatar";
import Tooltip from "@/components/common/Tooltip";
import RolePill from "@/components/common/RolePill";
import {
  DotsVerticalIcon,
  ModViewIcon,
  OwnerCrownIcon,
  LinkIcon,
  PlusIcon,
} from "@/components/icons";
import { formatExactDateTime, formatRelativeTime } from "@/lib/time";
import { roleColorHex } from "@/lib/roleColor";
import { joinMethodIcon, joinMethodLabel } from "./filterConfig";
import type { GuildMember, Role } from "@/lib/discord";
import styles from "./MemberRow.module.css";

interface Props {
  member: GuildMember;
  roles: Role[];
  selected: boolean;
  /** False when the current user can't act on (ban) this member — checkbox is
   *  disabled (self, the owner, or anyone not outranked). */
  selectable: boolean;
  /** When true (Shift+Meta held), date columns show absolute timestamps
   *  ("Feb 14, 2026, 11:28 PM") instead of relative ("13d ago"). */
  exactTime: boolean;
  canManageRoles: boolean;
  onToggleSelect: (userId: number) => void;
  onAddRole: (e: React.MouseEvent, member: GuildMember) => void;
  onRowMenu: (e: React.MouseEvent, member: GuildMember) => void;
  /** Open the Mod View panel for this member (row quick-action). */
  onOpenModView: (member: GuildMember) => void;
}

export default function MemberRow({
  member,
  roles,
  selected,
  selectable,
  exactTime,
  canManageRoles,
  onToggleSelect,
  onAddRole,
  onRowMenu,
  onOpenModView,
}: Props) {
  const name = member.nickname || member.display_name || member.username || "Unknown";
  const username = member.username ?? "";

  // The member's highest assigned (non-@everyone) role by position, resolved
  // from `role_ids` — precise, unlike matching the highest *coloured* role's hex
  // (lossy when two roles share a colour).
  const topRole = useMemo(() => {
    const ids = member.role_ids ?? [];
    if (ids.length === 0) return null;
    const mine = roles.filter((r) => ids.includes(r.role_id) && !r.is_default);
    if (mine.length === 0) return null;
    return mine.reduce((top, r) => (r.position > top.position ? r : top));
  }, [member.role_ids, roles]);

  // JOIN METHOD cell: invite joins show the code (link); other categories show
  // their label + icon; manual / unknown joins read "Unknown" (matches Discord).
  let joinMethodCell: React.ReactNode;
  if (member.join_method === "invite_code" && member.join_source_id) {
    joinMethodCell = (
      <span className={styles.joinMethod}>
        <LinkIcon width={14} height={14} />
        {member.join_source_id}
      </span>
    );
  } else if (member.join_method && member.join_method !== "manual") {
    const JoinIcon = joinMethodIcon(member.join_method);
    joinMethodCell = (
      <span className={styles.joinCategory}>
        {JoinIcon && <JoinIcon width={14} height={14} />}
        {joinMethodLabel(member.join_method)}
      </span>
    );
  } else {
    joinMethodCell = <span className={styles.muted}>Unknown</span>;
  }

  return (
    <div className={styles.row}>
      <div className={styles.cellCheck}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={selected}
          disabled={!selectable}
          onChange={() => onToggleSelect(member.user_id)}
          aria-label={`Select ${name}`}
        />
      </div>

      <div className={styles.cellName}>
        <Avatar
          src={member.avatar_url || member.user_avatar_url}
          alt={name}
          seed={member.user_id}
          size={32}
        />
        <div className={styles.identity}>
          <span className={styles.nameLine}>
            <span
              className={`${styles.displayName}${member.top_role_color ? " rc-name" : ""}`}
              style={member.top_role_color ? ({ "--role-color": member.top_role_color } as React.CSSProperties) : undefined}
            >
              {name}
            </span>
            {member.is_owner && (
              <Tooltip label="Server Owner">
                <span className={styles.crown}>
                  <OwnerCrownIcon width={14} height={14} />
                </span>
              </Tooltip>
            )}
          </span>
          <span className={styles.username}>{username}</span>
        </div>
      </div>

      <div className={styles.cell}>
        {exactTime ? formatExactDateTime(member.joined_at) : formatRelativeTime(member.joined_at)}
      </div>

      {/* Joined Discord — the user's account-creation date. */}
      <div className={member.user_created_at ? styles.cell : `${styles.cell} ${styles.muted}`}>
        {member.user_created_at
          ? exactTime
            ? formatExactDateTime(member.user_created_at)
            : formatRelativeTime(member.user_created_at)
          : "—"}
      </div>

      <div className={styles.cell}>{joinMethodCell}</div>

      <div className={styles.cellRoles}>
        {topRole && <RolePill name={topRole.name} color={roleColorHex(topRole.color)} />}
        {canManageRoles && (
          <button
            type="button"
            className={styles.addRole}
            aria-label="Add role"
            onClick={(e) => onAddRole(e, member)}
          >
            <PlusIcon width={14} height={14} />
          </button>
        )}
      </div>

      {/* Signals — not derivable from the list response. */}
      <div className={`${styles.cell} ${styles.muted}`}>—</div>

      <div className={styles.cellActions}>
        <Tooltip label="Open in Mod View">
          <button
            type="button"
            className={styles.actionBtn}
            aria-label="Mod view"
            onClick={() => onOpenModView(member)}
          >
            <ModViewIcon width={20} height={20} />
          </button>
        </Tooltip>
        <button
          type="button"
          className={styles.actionBtn}
          aria-label={`More options for ${name}`}
          onClick={(e) => onRowMenu(e, member)}
        >
          <DotsVerticalIcon width={20} height={20} />
        </button>
      </div>
    </div>
  );
}
