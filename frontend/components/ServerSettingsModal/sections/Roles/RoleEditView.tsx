"use client";

import React from "react";
import type { GuildMember, Role } from "@/lib/discord";
import RoleRail from "./RoleRail";
import RoleEditDetail from "./RoleEditDetail";
import styles from "./RoleEditView.module.css";

interface Props {
  guildId: number;
  /** All roles, sorted by position descending (@everyone last). */
  roles: Role[];
  selectedRole: Role;
  creating: boolean;
  /** Every guild member — for the detail's "Manage Members" tab. */
  members: GuildMember[];
  /** Tab to open on first mount of the detail (e.g. "members"). */
  initialTab?: "display" | "permissions" | "members";
  /** True when the current user can drag-reorder the given role (rail DnD). */
  canManage: (role: Role) => boolean;
  onSelect: (roleId: number) => void;
  /** New order of non-default role ids, top-first (rail drag-reorder). */
  onReorder: (orderedRoleIds: number[]) => void;
  onBack: () => void;
  onCreate: () => void;
  onDeleted: () => void;
  onMembersChanged: () => void | Promise<void>;
}

/**
 * Roles EDIT drill-in: the persistent role-rail + the detail panel. The detail
 * is keyed by `role_id` so its draft re-initialises on every role switch
 * (preserving the editor's proven dirty-tracking without stale state).
 */
export default function RoleEditView({
  guildId,
  roles,
  selectedRole,
  creating,
  members,
  initialTab,
  canManage,
  onSelect,
  onReorder,
  onBack,
  onCreate,
  onDeleted,
  onMembersChanged,
}: Props) {
  return (
    <div className={styles.view}>
      <RoleRail
        roles={roles}
        selectedId={selectedRole.role_id}
        canManage={canManage}
        onSelect={onSelect}
        onReorder={onReorder}
        onBack={onBack}
        onCreate={onCreate}
        creating={creating}
      />
      <RoleEditDetail
        key={selectedRole.role_id}
        guildId={guildId}
        role={selectedRole}
        members={members}
        initialTab={initialTab}
        onDeleted={onDeleted}
        onMembersChanged={onMembersChanged}
      />
    </div>
  );
}
