"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, ROLE_ENDPOINTS } from "@/api/endpoints";
import { useGuildPermissions } from "@/lib/usePermissions";
import { useCurrentUser } from "@/lib/useCurrentUser";
import type { GuildMember, Role } from "@/lib/discord";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import RolesListView from "./RolesListView";
import RoleEditView from "./RoleEditView";
import styles from "./RolesSection.module.css";

interface Props {
  guildId: number;
}

/**
 * Server Settings → People → Roles. Two-level flow (Discord's current UI):
 * a LIST landing (RolesListView) → drill-in EDIT view (RoleEditView). Member
 * counts are derived client-side from each member's `role_ids`. Reorder PATCHes
 * the existing bulk endpoint (@everyone pinned at position 0).
 */
export default function RolesSection({ guildId }: Props) {
  const { mutate: globalMutate } = useSWRConfig();
  const { data, error, isLoading } = useSWR<Role[]>(ROLE_ENDPOINTS.list(guildId), fetcher);
  const { data: members } = useSWR<GuildMember[]>(GUILD_ENDPOINTS.members(guildId), fetcher);
  const { has, isOwner, isAdmin } = useGuildPermissions(guildId);
  const { userId } = useCurrentUser();

  const [view, setView] = useState<"list" | "edit">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editInitialTab, setEditInitialTab] =
    useState<"display" | "permissions" | "members" | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [deletingRole, setDeletingRole] = useState<Role | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Highest role first (Discord order); the default @everyone role sits last.
  const roles = useMemo(() => {
    const list = (data ?? []).slice();
    list.sort((a, b) => b.position - a.position || a.role_id - b.role_id);
    return list;
  }, [data]);

  const everyoneRole = useMemo(() => roles.find((r) => r.is_default) ?? null, [roles]);
  const nonDefaultRoles = useMemo(() => roles.filter((r) => !r.is_default), [roles]);

  // role_id → member count (a member is counted once per assigned role).
  const memberCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const m of members ?? []) {
      for (const rid of m.role_ids ?? []) counts.set(rid, (counts.get(rid) ?? 0) + 1);
    }
    return counts;
  }, [members]);

  // Current user's highest role position.
  const myHighestPosition = useMemo(() => {
    if (userId == null) return 0;
    const me = (members ?? []).find((m) => m.user_id === userId);
    const mine = new Set(me?.role_ids ?? []);
    return roles.reduce((max, r) => (mine.has(r.role_id) && r.position > max ? r.position : max), 0);
  }, [members, roles, userId]);

  // A role is manageable (Edit / drag-reorder) when the user holds Manage Roles
  // and the role sits strictly below their highest role. The owner and
  // ADMINISTRATORs bypass the hierarchy entirely (they manage every role,
  // including the top one) — matching Discord. Anyone else sees roles at/above
  // their highest as read-only (lock badge + View, not draggable).
  const canManage = useCallback(
    (role: Role) =>
      has("manage_roles") && (isOwner || isAdmin || role.position < myHighestPosition),
    [has, isOwner, isAdmin, myHighestPosition],
  );

  const selectedRole = roles.find((r) => r.role_id === selectedId) ?? null;

  // If the open role is deleted, drop back to the list.
  useEffect(() => {
    if (view === "edit" && selectedId != null && !roles.some((r) => r.role_id === selectedId)) {
      setView("list");
      setSelectedId(null);
    }
  }, [roles, view, selectedId]);

  const openRole = (roleId: number) => {
    setSelectedId(roleId);
    setEditInitialTab(undefined);
    setView("edit");
  };
  // Member-count click → straight into the role's Manage Members tab.
  const openRoleMembers = (roleId: number) => {
    setSelectedId(roleId);
    setEditInitialTab("members");
    setView("edit");
  };
  const backToList = () => {
    setView("list");
    setSelectedId(null);
  };

  // After a member is added/removed from a role, refresh the member list (and
  // role counts derive from it) plus the roles list.
  const handleMembersChanged = async () => {
    // Refresh both the unscoped roster and every channel-scoped member panel
    // (`?channel_id=`) — a role change can alter who can view a channel.
    await globalMutate(
      (key) => typeof key === "string" && key.startsWith(GUILD_ENDPOINTS.members(guildId)),
    );
    await globalMutate(ROLE_ENDPOINTS.list(guildId));
  };

  // Delete a role from the list's "…" menu (after confirm).
  const confirmDeleteRole = async () => {
    if (!deletingRole || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await mutationFetcher(ROLE_ENDPOINTS.delete(guildId, deletingRole.role_id), {
        method: "DELETE",
      });
      await globalMutate(ROLE_ENDPOINTS.list(guildId));
      setDeletingRole(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCreate = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const created = await mutationFetcher<Role>(ROLE_ENDPOINTS.create(guildId), {
        method: "POST",
        body: { name: "new role", color: 0, hoist: false, mentionable: false, permissions_bits: "0" },
      });
      await globalMutate(ROLE_ENDPOINTS.list(guildId));
      if (created?.role_id) openRole(created.role_id);
    } finally {
      setCreating(false);
    }
  };

  // orderedIds = non-default roles top-first (highest hierarchy). Top gets the
  // highest position; @everyone stays 0. Optimistically reorder, then persist.
  const handleReorder = async (orderedIds: number[]) => {
    const n = orderedIds.length;
    const payload = orderedIds.map((role_id, i) => ({ role_id, position: n - i }));
    const posByRole = new Map(payload.map((p) => [p.role_id, p.position]));
    await globalMutate(
      ROLE_ENDPOINTS.list(guildId),
      (cur: Role[] | undefined) =>
        cur?.map((r) => (posByRole.has(r.role_id) ? { ...r, position: posByRole.get(r.role_id)! } : r)),
      { revalidate: false },
    );
    try {
      await mutationFetcher(ROLE_ENDPOINTS.reorder(guildId), {
        method: "PATCH",
        body: { roles: payload },
      });
    } finally {
      await globalMutate(ROLE_ENDPOINTS.list(guildId));
    }
  };

  if (error) return <div className={styles.message}>Couldn’t load roles.</div>;
  if (isLoading && !data) return <div className={styles.message}>Loading roles…</div>;

  const editing = view === "edit" && selectedRole != null;

  return (
    <div className={`${styles.root} ${editing ? styles.rootEdit : ""}`}>
      {view === "edit" && selectedRole ? (
        <RoleEditView
          guildId={guildId}
          roles={roles}
          selectedRole={selectedRole}
          creating={creating}
          members={members ?? []}
          initialTab={editInitialTab}
          canManage={canManage}
          onSelect={(id) => {
            setSelectedId(id);
            setEditInitialTab(undefined);
          }}
          onReorder={handleReorder}
          onBack={backToList}
          onCreate={handleCreate}
          onDeleted={backToList}
          onMembersChanged={handleMembersChanged}
        />
      ) : (
        <div className={styles.listWrap}>
          <RolesListView
            roles={nonDefaultRoles}
            everyoneRole={everyoneRole}
            memberCounts={memberCounts}
            creating={creating}
            canManage={canManage}
            onOpen={openRole}
            onViewMembers={openRoleMembers}
            onCreate={handleCreate}
            onReorder={handleReorder}
            onDelete={setDeletingRole}
          />
        </div>
      )}

      <ConfirmDialog
        open={deletingRole != null}
        title="Delete Role"
        body={
          <>
            Are you sure you want to delete the <strong>{deletingRole?.name}</strong> role? This
            action cannot be undone.
          </>
        }
        confirmLabel="Delete"
        intent="danger"
        onConfirm={confirmDeleteRole}
        onCancel={() => setDeletingRole(null)}
      />
    </div>
  );
}
