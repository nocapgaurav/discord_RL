"use client";

import React, { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  RELATIONSHIP_ENDPOINTS,
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
} from "@/api/endpoints";
import { inviteUserToGuild } from "@/lib/invite";
import { Guild, GuildMember, Role } from "@/lib/discord";
import {
  useBlockedUsers,
  useIgnoredUsers,
  invalidateBlockState,
} from "@/lib/useBlockedUsers";
import { useFriends } from "@/lib/useFriends";
import { useGuildPermissions } from "@/lib/usePermissions";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import UserModerationModal, { type ModerationVariant } from "@/components/UserModerationModal";

/** Minimal user shape the menu + moderation modal + profile popout need. */
export interface ContextMenuUser {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_color?: string | null;
  status?: string;
}

interface Props {
  x: number;
  y: number;
  user: ContextMenuUser;
  /** Guild the menu is anchored in; 0 for a DM (no roles / per-server rows). */
  serverId: number;
  /** True when this row is the current user — switches to the self variant. */
  isSelf: boolean;
  /** Where the menu was opened. "chat" hides self-Roles (Discord parity);
   *  "member-list" shows self-Roles when you can manage roles. */
  surface: "chat" | "member-list";
  /** Channel whose composer "Mention" inserts into. Defaults to the active
   *  channel parsed from the URL (used by the member list). */
  channelId?: number;
  onOpenProfile?: (rect: DOMRect, user: ContextMenuUser) => void;
  onClose: () => void;
}

function displayName(u: ContextMenuUser): string {
  return u.display_name ?? u.username ?? "Unknown";
}

/** Fire the transient "{name} blocked/unblocked" pill MessageList renders. */
function emitRelationshipToast(text: string): void {
  window.dispatchEvent(new CustomEvent("discord:relationship-toast", { detail: { text } }));
}

function buildMenu(
  opts: {
    isSelf: boolean;
    isBlocked: boolean;
    isIgnored: boolean;
    isFriend: boolean;
    inServer: boolean;
    canManageRoles: boolean;
    canModerate: boolean;
    surface: "chat" | "member-list";
    inviteSubmenu: MenuItem[];
    rolesSubmenu: MenuItem[];
    onProfile: () => void;
    onMention: () => void;
    onMessage: () => void;
    onAddFriend: () => void;
    onRemoveFriend: () => void;
    onFriendNickname: () => void;
    onEditProfile: () => void;
    onModView: () => void;
    onModerate: (variant: ModerationVariant) => void;
    onUnblock: () => void;
    onUnignore: () => void;
  },
): MenuItem[] {
  const {
    isSelf, isBlocked, isIgnored, isFriend, inServer, canManageRoles, canModerate,
    surface, inviteSubmenu, rolesSubmenu,
    onProfile, onMention, onMessage, onAddFriend, onRemoveFriend, onFriendNickname,
    onEditProfile, onModView, onModerate, onUnblock, onUnignore,
  } = opts;

  const items: MenuItem[] = [
    { label: "Profile", onClick: onProfile },
    { label: "Mention", onClick: onMention },
  ];

  // ── Your own row ──────────────────────────────────────────────────────────
  if (isSelf) {
    if (inServer) items.push({ label: "Edit Per-server Profile", separator: true, onClick: onEditProfile });
    items.push({ label: "Apps", separator: !inServer, disabled: true });
    // In the member list (but NOT the chat message menu) you can manage your own
    // roles — Discord parity.
    if (surface === "member-list" && canManageRoles && inServer) {
      items.push({ label: "Roles", separator: true, submenu: rolesSubmenu });
    }
    if (canModerate) items.push({ label: "Open in Mod View", separator: true, onClick: onModView });
    return items;
  }

  // ── Someone else's row ────────────────────────────────────────────────────
  items.push({ label: "Message", onClick: onMessage });
  items.push({ label: "Start a Call", disabled: true });
  items.push({ label: "Add Note", sublabel: "Only visible to you", disabled: true });
  if (isFriend && !isBlocked && !isIgnored) {
    items.push({ label: "Add Friend Nickname", onClick: onFriendNickname });
  }
  items.push({ label: "Apps", separator: true, disabled: true });

  if (isBlocked) {
    items.push({ label: "Unblock", onClick: onUnblock });
  } else if (isIgnored) {
    items.push({ label: "Unignore", onClick: onUnignore });
    items.push({ label: "Block", danger: true, onClick: () => onModerate("block") });
  } else {
    items.push({ label: "Invite to Server", submenu: inviteSubmenu });
    items.push(
      isFriend
        ? { label: "Remove Friend", onClick: onRemoveFriend }
        : { label: "Add Friend", onClick: onAddFriend },
    );
    items.push({ label: "Ignore", danger: true, onClick: () => onModerate("ignore") });
    items.push({ label: "Block", danger: true, onClick: () => onModerate("block") });
  }

  if (canManageRoles && inServer) {
    items.push({ label: "Roles", separator: true, submenu: rolesSubmenu });
  }
  if (canModerate) {
    items.push({ label: "Open in Mod View", separator: true, onClick: onModView });
  }
  return items;
}

/**
 * Discord's user/member right-click menu, shared by chat message authors
 * (`MessageItem`) and the server member list (`MemberListPanel`). Owns its own
 * relationship / permission / role data fetching (lazy, dedup'd) and the
 * block/ignore moderation modal. The parent only positions it ({x, y}) and
 * supplies the target user + close handler.
 */
export default function UserContextMenu({
  x, y, user, serverId, isSelf, surface, channelId, onOpenProfile, onClose,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { mutate } = useSWRConfig();
  const { blockedIds } = useBlockedUsers();
  const { ignoredIds } = useIgnoredUsers();
  const { friendIds } = useFriends();
  const { has: hasGuildPerm } = useGuildPermissions(serverId !== 0 ? serverId : null);

  const [moderation, setModeration] = useState<ModerationVariant | null>(null);

  const name = displayName(user);
  const isBlocked = blockedIds.has(user.user_id);
  const isIgnored = ignoredIds.has(user.user_id);
  const isFriend = friendIds.includes(user.user_id);
  const inServer = serverId !== 0;
  const canManageRoles = hasGuildPerm("manage_roles");
  const canModerate =
    hasGuildPerm("kick_members") ||
    hasGuildPerm("ban_members") ||
    hasGuildPerm("timeout_members") ||
    hasGuildPerm("manage_messages");
  const showRoles = inServer && canManageRoles;

  const { data: menuGuilds } = useSWR<Guild[]>(
    !isSelf && !isBlocked && !isIgnored ? GUILD_ENDPOINTS.list : null,
    fetcher,
  );
  const { data: menuMember } = useSWR<GuildMember>(
    showRoles ? GUILD_ENDPOINTS.memberById(serverId, user.user_id) : null,
    fetcher,
  );
  const { data: menuRoles } = useSWR<Role[]>(
    showRoles ? GUILD_ENDPOINTS.roles(serverId) : null,
    fetcher,
  );

  function openProfile() {
    onClose();
    onOpenProfile?.(new DOMRect(x, y, 0, 0), user);
  }

  function mentionUser() {
    onClose();
    // Member list has no channelId of its own → fall back to the active channel
    // parsed from /channels/<server>/<channel>.
    const segs = (pathname ?? "").split("/").filter(Boolean);
    const activeChannel = channelId ?? Number(segs[2]);
    if (!Number.isFinite(activeChannel)) return;
    window.dispatchEvent(
      new CustomEvent("discord:insert-mention", {
        detail: { channelId: activeChannel, userId: user.user_id, label: name },
      }),
    );
  }

  async function messageUser() {
    onClose();
    try {
      const ch = await mutationFetcher<{ channel_id: number }>(DM_CHANNEL_ENDPOINTS.create, {
        method: "POST",
        body: { recipient_id: user.user_id },
      });
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      router.push(`/channels/@me/${ch.channel_id}`);
    } catch {
      /* best-effort */
    }
  }

  async function relationshipMutate(url: string, method: "PUT" | "DELETE", toast: string) {
    onClose();
    try {
      await mutationFetcher(url, { method });
      await Promise.all([
        mutate(RELATIONSHIP_ENDPOINTS.list),
        mutate(DM_CHANNEL_ENDPOINTS.list),
      ]);
      emitRelationshipToast(toast);
    } catch {
      /* best-effort */
    }
  }

  async function inviteToGuild(guildId: number) {
    onClose();
    try {
      await inviteUserToGuild(guildId, user.user_id);
      emitRelationshipToast(`Invited ${name} to a server`);
    } catch {
      /* best-effort */
    }
  }

  async function toggleMemberRole(roleId: number, assigned: boolean) {
    if (!inServer) return;
    try {
      await mutationFetcher(GUILD_ENDPOINTS.memberRole(serverId, user.user_id, roleId), {
        method: assigned ? "DELETE" : "PUT",
      });
      await Promise.all([
        mutate(GUILD_ENDPOINTS.memberById(serverId, user.user_id)),
        mutate(GUILD_ENDPOINTS.members(serverId)),
      ]);
    } catch {
      /* best-effort */
    }
  }

  async function confirmModeration(variant: ModerationVariant) {
    setModeration(null);
    if (variant === "block") {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.block(user.user_id), { method: "PUT" });
      invalidateBlockState();
      emitRelationshipToast(`${name} blocked`);
    } else {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.ignore(user.user_id), { method: "PUT" });
      void mutate(RELATIONSHIP_ENDPOINTS.ignoresList);
      emitRelationshipToast(`${name} ignored`);
    }
  }

  const assignedRoleIds = new Set((menuMember?.roles ?? []).map((r) => r.role_id));
  const assignableRoles = (menuRoles ?? [])
    .filter((r) => r.is_default !== 1)
    .sort((a, b) => b.position - a.position);
  const rolesSubmenu: MenuItem[] =
    showRoles && assignableRoles.length > 0
      ? assignableRoles.map((r) => ({
          label: r.name,
          radio: { selected: assignedRoleIds.has(r.role_id) },
          keepOpen: true,
          onClick: () => void toggleMemberRole(r.role_id, assignedRoleIds.has(r.role_id)),
        }))
      : [{ label: "No roles", disabled: true }];
  const inviteSubmenu: MenuItem[] =
    (menuGuilds ?? []).length > 0
      ? menuGuilds!.map((g) => ({ label: g.name, onClick: () => void inviteToGuild(g.server_id) }))
      : [{ label: "No servers", disabled: true }];

  return (
    <>
      <ContextMenu
        x={x}
        y={y}
        onClose={onClose}
        items={buildMenu({
          isSelf,
          isBlocked,
          isIgnored,
          isFriend,
          inServer,
          canManageRoles,
          canModerate,
          surface,
          inviteSubmenu,
          rolesSubmenu,
          onProfile: openProfile,
          onMention: mentionUser,
          onMessage: () => void messageUser(),
          onAddFriend: () =>
            void relationshipMutate(RELATIONSHIP_ENDPOINTS.add(user.user_id), "PUT", `Sent a friend request to ${name}`),
          onRemoveFriend: () =>
            void relationshipMutate(RELATIONSHIP_ENDPOINTS.remove(user.user_id), "DELETE", `Removed ${name} as a friend`),
          onFriendNickname: onClose,
          onEditProfile: () => {
            onClose();
            window.dispatchEvent(
              new CustomEvent("discord:open-settings", {
                detail: { section: "profile", profileTab: "per-server" },
              }),
            );
          },
          onModView: () => {
            onClose();
            // Open Mod View via Server Settings → Members, deep-linked to this
            // member (reuses MembersSection's full kick/ban/timeout/add-role
            // wiring). The `ServerChannelSidebar` for `serverId` catches this.
            // TODO: replace with a standalone right-side Mod View overlay opened
            // in place (over chat / the member list), matching Discord — the
            // "same page overlay" follow-up. For now it routes through Settings.
            window.dispatchEvent(
              new CustomEvent("discord:open-mod-view", {
                detail: { serverId, userId: user.user_id },
              }),
            );
          },
          onModerate: (v) => setModeration(v),
          onUnblock: () =>
            void (async () => {
              onClose();
              await mutationFetcher(RELATIONSHIP_ENDPOINTS.unblock(user.user_id), { method: "DELETE" });
              invalidateBlockState();
              emitRelationshipToast(`${name} unblocked`);
            })(),
          onUnignore: () =>
            void (async () => {
              onClose();
              await mutationFetcher(RELATIONSHIP_ENDPOINTS.unignore(user.user_id), { method: "DELETE" });
              void mutate(RELATIONSHIP_ENDPOINTS.ignoresList);
              emitRelationshipToast(`${name} unignored`);
            })(),
        })}
      />
      <UserModerationModal
        isOpen={moderation !== null}
        initialVariant={moderation ?? "block"}
        username={name}
        avatarUrl={user.avatar_url}
        seed={user.user_id}
        onCancel={() => setModeration(null)}
        onConfirm={confirmModeration}
      />
    </>
  );
}
