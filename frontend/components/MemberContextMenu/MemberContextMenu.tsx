"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
  MEMBER_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  ROLE_ENDPOINTS,
} from "@/api/endpoints";
import type { GuildMember, Role } from "@/lib/discord";
import { roleColorHex } from "@/lib/roleColor";
import { useFriends } from "@/lib/useFriends";
import { useFriendNicknames } from "@/lib/useFriendNicknames";
import {
  useBlockedUsers,
  useIgnoredUsers,
  invalidateBlockState,
} from "@/lib/useBlockedUsers";
import { useGuildPermissions } from "@/lib/usePermissions";
import { inviteUserToGuild } from "@/lib/invite";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import UserProfileModal from "@/views/FriendsView/UserProfileModal";
import BlockDialog from "@/views/FriendsView/BlockDialog";
import IgnoreDialog from "@/views/FriendsView/IgnoreDialog";
import AddFriendNicknameModal from "@/components/AddFriendNicknameModal";
import ChangeNicknameModal from "@/components/ChangeNicknameModal";
import styles from "./MemberContextMenu.module.css";

interface Props {
  /** Target member's user id. */
  userId: number;
  /** Display name used in submenu copy + nickname placeholders. */
  name: string;
  /** Whether this row is the current (signed-in) user — picks the self menu. */
  isSelf: boolean;
  /** Guild context (drives nicknames, roles, perms, invites). Undefined in
   *  group-DM mode → role/nickname/mod rows are hidden. */
  guildId?: number;
  /** Avatar + account-created for the full profile modal seed. */
  avatarUrl?: string | null;
  status?: string;
  /** Canonical account username (e.g. "johndoe") — used by profile/block/ignore
   *  dialogs. When omitted, falls back to `name` (acceptable for surfaces that
   *  only have the display label). Prefer passing the real account username so
   *  private friend nicknames don't bleed into dialog identity text. */
  username?: string;
  /** Canonical display name (e.g. "John Doe"). Passed to dialogs as-is; null
   *  when the caller doesn't have it (server member list without hydration). */
  displayName?: string | null;
  /** Which surface opened the menu:
   *  - `"member"` (default): the full server-member menu (Mention · … · Roles ·
   *    Open in Mod View) — the member-list sidebar shape.
   *  - `"friend"`: the Friends-page row menu — drops the server-only rows
   *    (Mention, Roles, Open in Mod View) so it matches Discord's friends list.
   *  - `"group"`: the group-DM member-list menu — keeps Mention / Apps / Invite
   *    but drops the server-moderation rows (Change Nickname / Roles / Mod View);
   *    adds owner-only rows (Remove From Group / Make Group Owner) when the
   *    current user owns the group.
   *  All share every wired action (Profile, Message, Add Note, Add Friend
   *  Nickname, Invite, friend/ignore/block). */
  variant?: "member" | "friend" | "group";
  /** Optional override for the "Remove Friend" action. When provided (the
   *  Friends list passes this to show a "Remove '<name>'?" confirmation first),
   *  the menu calls it instead of firing the DELETE itself. Omitted on the
   *  member list, where Remove Friend deletes immediately. */
  onRemoveFriendOverride?: () => void;
  /** Hide the "Add Friend Nickname" row. Set on Friends-page **Pending** rows —
   *  you can't nickname someone who isn't an accepted friend yet. */
  hideAddFriendNickname?: boolean;
  /** The relationship is already in a pending state (Friends-page **Pending**
   *  rows). Suppresses the "Add Friend" row — re-sending a request you've already
   *  sent (or that's incoming) is a no-op and confusing. */
  isPending?: boolean;
  /** Group-DM context (variant "group" only). `channelId` targets the
   *  recipient/owner mutations; `isGroupOwner` = the current user owns the
   *  group (shows owner-only rows); `targetIsOwner` = this row is the owner
   *  (hides Remove From Group / Make Group Owner for that row). */
  channelId?: number;
  isGroupOwner?: boolean;
  targetIsOwner?: boolean;
  x: number;
  y: number;
  onClose: () => void;
}

/** A small colored dot for a role row in the Roles submenu, rendered via the
 *  ContextMenu `icon` slot (an icon component). Closes over the role's color. */
function roleDotIcon(color: number) {
  const hex = roleColorHex(color) ?? "var(--interactive-normal)";
  function RoleDot({ width = 12, height = 12 }: { width?: number; height?: number }) {
    return (
      <span
        className={styles.roleDot}
        style={{ width, height, backgroundColor: hex }}
        aria-hidden="true"
      />
    );
  }
  return RoleDot;
}

/**
 * Right-click context menu for a row in the member-list sidebar. Two shapes
 * (self vs. other member), matching Discord's web client. Wraps the shared
 * {@link ContextMenu} atom and owns the modals each action opens.
 *
 * Wired actions:
 * - **Profile / Add Note** → full {@link UserProfileModal} (Add Note focuses the note field).
 * - **Mention** → dispatches `discord:insert-mention` into the active composer.
 * - **Message** → opens / creates the DM and shows the right profile pane.
 * - **Add Friend Nickname** → {@link AddFriendNicknameModal} (private alias).
 * - **Change Nickname** → {@link ChangeNicknameModal} (server nickname; gated by perms).
 * - **Invite to Server** → submenu of the current user's guilds (reuses `inviteUserToGuild`).
 * - **Add/Remove Friend, Ignore/Block** → relationship mutations (Block/Ignore via dialogs).
 * - **Roles** → checkbox submenu toggling member roles (gated by `manage_roles`).
 *
 * Stubbed (Pass B): Start a Call (disabled), Apps (disabled), Open in Mod View,
 * and the moderator section (Timeout / Kick / Ban).
 */
export default function MemberContextMenu({
  userId,
  name,
  isSelf,
  guildId,
  avatarUrl,
  status,
  username,
  displayName,
  variant = "member",
  onRemoveFriendOverride,
  hideAddFriendNickname = false,
  isPending = false,
  channelId,
  isGroupOwner = false,
  targetIsOwner = false,
  x,
  y,
  onClose,
}: Props) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { friendIds } = useFriends();
  const { nicknames } = useFriendNicknames();
  const { blockedIds } = useBlockedUsers();
  const { ignoredIds } = useIgnoredUsers();
  const perms = useGuildPermissions(guildId);

  const isFriend = friendIds.includes(userId);
  // A friend nickname already set → the row reads "Change Friend's Nickname".
  const hasFriendNickname = nicknames.has(userId);
  const isBlocked = blockedIds.has(userId);
  const isIgnored = ignoredIds.has(userId);

  // The popup list is closed independently of this component's lifetime. A menu
  // action that opens a modal hides the list (`setMenuOpen(false)`) but keeps
  // THIS component mounted — otherwise the parent's `onClose` (which usually
  // unmounts the whole MemberContextMenu) would tear down the modal it renders
  // before it could appear. The parent's `onClose` is only fired once the
  // popup is dismissed with no modal open, or after a modal itself closes.
  const [menuOpen, setMenuOpen] = useState(true);

  // Modal state — each opens after the popup list closes.
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFocusNote, setProfileFocusNote] = useState(false);
  const [friendNickOpen, setFriendNickOpen] = useState(false);
  const [changeNickOpen, setChangeNickOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [ignoreOpen, setIgnoreOpen] = useState(false);

  // True while any child modal/dialog is open — keeps the component mounted.
  const anyModalOpen =
    profileOpen || friendNickOpen || changeNickOpen || blockOpen || ignoreOpen;

  // The shared ContextMenu fires the clicked item's `onClick` and THEN its
  // `onClose` synchronously in the same handler. An item that opens a modal sets
  // this ref (synchronously, unlike the batched modal-open state) so the
  // immediately-following `closeMenu` knows a modal is pending and must NOT tell
  // the parent to unmount us — otherwise the modal is torn down before it shows.
  const modalPendingRef = useRef(false);

  // Guilds the current user can invite this member to (lazy — only fetched
  // while the menu is mounted). Hidden for blocked/ignored users below.
  const { data: inviteGuilds } = useSWR<{ server_id: number; name: string }[]>(
    isSelf ? null : GUILD_ENDPOINTS.list,
    fetcher,
  );

  // Guild roles + the member's current roles (for the Roles checkbox submenu).
  const canManageRoles = guildId !== undefined && !isSelf && perms.has("manage_roles");
  const canChangeNickname =
    guildId !== undefined &&
    (isSelf ? perms.has("change_nickname") : perms.has("manage_nicknames"));
  const { data: guildRoles } = useSWR<Role[]>(
    canManageRoles && guildId !== undefined ? ROLE_ENDPOINTS.list(guildId) : null,
    fetcher,
  );
  // Fetched for the Roles submenu AND to seed the Change-Nickname modal with the
  // member's current server nickname — so trigger on either permission.
  const { data: memberDetail } = useSWR<GuildMember>(
    (canManageRoles || canChangeNickname) && guildId !== undefined
      ? MEMBER_ENDPOINTS.detail(guildId, userId)
      : null,
    fetcher,
  );

  // ── Action handlers ──────────────────────────────────────────────────────

  async function relationship(url: string, method: "PUT" | "DELETE"): Promise<void> {
    try {
      await mutationFetcher(url, { method });
      invalidateBlockState();
      await mutate(RELATIONSHIP_ENDPOINTS.ignoresList);
    } finally {
      onClose();
    }
  }

  function mention() {
    window.dispatchEvent(
      new CustomEvent("discord:insert-mention", { detail: { username: name } }),
    );
    onClose();
  }

  async function message() {
    try {
      const ch = await mutationFetcher<{ channel_id: number }>(
        DM_CHANNEL_ENDPOINTS.create,
        { method: "POST", body: { recipient_id: userId } },
      );
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      onClose();
      router.push(`/channels/@me/${ch.channel_id}?profile=1`);
    } catch {
      onClose();
    }
  }

  async function inviteToGuild(serverId: number) {
    try {
      await inviteUserToGuild(serverId, userId);
      await mutate(DM_CHANNEL_ENDPOINTS.list);
    } finally {
      onClose();
    }
  }

  async function toggleRole(roleId: number, currentlyHas: boolean) {
    if (guildId === undefined) return;
    const url = MEMBER_ENDPOINTS.addRole(guildId, userId, roleId); // same path for add/remove
    await mutationFetcher(url, { method: currentlyHas ? "DELETE" : "PUT" });
    await Promise.all([
      mutate(MEMBER_ENDPOINTS.detail(guildId, userId)),
      mutate(GUILD_ENDPOINTS.members(guildId)),
    ]);
    // Keep the menu open (keepOpen) so the user can toggle several roles.
  }

  async function removeFromGroup() {
    if (channelId === undefined) {
      onClose();
      return;
    }
    try {
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.removeRecipient(channelId, userId), {
        method: "DELETE",
      });
      await mutate(DM_CHANNEL_ENDPOINTS.list);
    } finally {
      onClose();
    }
  }

  async function makeGroupOwner() {
    if (channelId === undefined) {
      onClose();
      return;
    }
    try {
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.transferOwner(channelId), {
        method: "PATCH",
        body: { owner_id: userId },
      });
      await mutate(DM_CHANNEL_ENDPOINTS.list);
    } finally {
      onClose();
    }
  }

  // ── Build the menu ─────────────────────────────────────────────────────────

  const memberRoleIds = new Set(memberDetail?.role_ids ?? []);
  const rolesSubmenu: MenuItem[] =
    guildRoles && guildRoles.length > 0
      ? guildRoles
          .filter((r) => r.is_default === 0)
          .sort((a, b) => b.position - a.position)
          .map((r) => {
            const has = memberRoleIds.has(r.role_id);
            return {
              label: r.name,
              icon: roleDotIcon(r.color),
              keepOpen: true,
              radio: { selected: has },
              onClick: () => void toggleRole(r.role_id, has),
            };
          })
      : [{ label: "No Roles", disabled: true }];

  const items: MenuItem[] = isSelf
    ? buildSelfMenu({
        onProfile: () => openProfile(false),
        onMention: mention,
        onEditPerServerProfile: () => onClose(),
        canChangeNickname,
        onChangeNickname: () => openModal(setChangeNickOpen),
        rolesSubmenu: canManageRoles ? rolesSubmenu : null,
      })
    : buildOtherMenu(name, {
        variant,
        hideAddFriendNickname,
        isPending,
        hasFriendNickname,
        isFriend,
        isBlocked,
        isIgnored,
        inviteGuilds: inviteGuilds ?? [],
        canChangeNickname,
        canManageRoles,
        rolesSubmenu,
        // Group-DM owner controls (variant "group"): shown only when the current
        // user owns the group AND this row isn't the owner themselves.
        showGroupOwnerRows: variant === "group" && isGroupOwner && !targetIsOwner,
        onRemoveFromGroup: () => void removeFromGroup(),
        onMakeGroupOwner: () => void makeGroupOwner(),
        onProfile: () => openProfile(false),
        onMention: mention,
        onMessage: () => void message(),
        onAddNote: () => openProfile(true),
        onAddFriendNickname: () => openModal(setFriendNickOpen),
        onChangeNickname: () => openModal(setChangeNickOpen),
        onInvite: inviteToGuild,
        onAddFriend: () => void relationship(RELATIONSHIP_ENDPOINTS.add(userId), "PUT"),
        onRemoveFriend: onRemoveFriendOverride
          ? () => {
              onClose();
              onRemoveFriendOverride();
            }
          : () => void relationship(RELATIONSHIP_ENDPOINTS.remove(userId), "DELETE"),
        onBlock: () => openModal(setBlockOpen),
        onUnblock: () => void relationship(RELATIONSHIP_ENDPOINTS.unblock(userId), "DELETE"),
        onIgnore: () => openModal(setIgnoreOpen),
        onUnignore: () => void relationship(RELATIONSHIP_ENDPOINTS.unignore(userId), "DELETE"),
      });

  // Open a modal/dialog: hide the popup list but KEEP this component mounted so
  // the modal it renders survives. The parent's `onClose` fires later, from the
  // modal's own close handler. (Closing the list here also dodges the menu's
  // own outside-click handler dismissing the freshly-opened modal.)
  function openModal(setter: (v: boolean) => void) {
    modalPendingRef.current = true;
    setMenuOpen(false);
    setter(true);
  }
  function openProfile(focusNote: boolean) {
    modalPendingRef.current = true;
    setMenuOpen(false);
    setProfileFocusNote(focusNote);
    setProfileOpen(true);
  }

  // Build the canonical identity object used by profile/block/ignore dialogs.
  // Use the real account username/display_name when available so private friend
  // nicknames (from resolveDmName) don't bleed into dialog identity text.
  const userSummary = {
    user_id: userId,
    username: username ?? name,
    display_name: displayName ?? null,
    avatar_url: avatarUrl ?? null,
    status,
  };

  // Dismiss the popup list (outside-click / Escape). With no modal queued this
  // ends the whole interaction → tell the parent to unmount us.
  function closeMenu() {
    setMenuOpen(false);
    // A modal queued by the same click (ref set synchronously) or one already
    // open keeps us mounted; only a bare list-dismiss tells the parent to close.
    if (!modalPendingRef.current && !anyModalOpen) onClose();
  }

  return (
    <>
      {menuOpen && (
        <ContextMenu x={x} y={y} items={items} onClose={closeMenu} flipToLeft />
      )}

      {profileOpen && (
        <UserProfileModal
          user={userSummary}
          focusNoteOnOpen={profileFocusNote}
          onClose={() => {
            setProfileOpen(false);
            setProfileFocusNote(false);
            onClose();
          }}
        />
      )}
      {friendNickOpen && (
        <AddFriendNicknameModal
          userId={userId}
          defaultName={name}
          onClose={() => {
            setFriendNickOpen(false);
            onClose();
          }}
        />
      )}
      {changeNickOpen && guildId !== undefined && (
        <ChangeNicknameModal
          guildId={guildId}
          userId={userId}
          currentNickname={memberDetail?.nickname ?? undefined}
          onClose={() => {
            setChangeNickOpen(false);
            onClose();
          }}
        />
      )}
      <BlockDialog
        open={blockOpen}
        user={userSummary}
        onCancel={() => {
          setBlockOpen(false);
          onClose();
        }}
        onSwitchToIgnore={() => {
          setBlockOpen(false);
          setIgnoreOpen(true);
        }}
        onConfirm={async () => {
          try {
            await mutationFetcher(RELATIONSHIP_ENDPOINTS.block(userId), { method: "PUT" });
            invalidateBlockState();
            setBlockOpen(false);
            onClose();
          } catch {
            // keep the dialog open so the user can retry
          }
        }}
      />
      <IgnoreDialog
        open={ignoreOpen}
        user={userSummary}
        onCancel={() => {
          setIgnoreOpen(false);
          onClose();
        }}
        onSwitchToBlock={() => {
          setIgnoreOpen(false);
          setBlockOpen(true);
        }}
        onConfirm={async () => {
          try {
            await mutationFetcher(RELATIONSHIP_ENDPOINTS.ignore(userId), { method: "PUT" });
            await mutate(RELATIONSHIP_ENDPOINTS.ignoresList);
            setIgnoreOpen(false);
            onClose();
          } catch {
            // keep the dialog open so the user can retry
          }
        }}
      />
    </>
  );
}

interface SelfMenuOpts {
  onProfile: () => void;
  onMention: () => void;
  onEditPerServerProfile: () => void;
  canChangeNickname: boolean;
  onChangeNickname: () => void;
  rolesSubmenu: MenuItem[] | null;
}

/** Self menu (image 2): no friend/relationship rows. */
function buildSelfMenu(o: SelfMenuOpts): MenuItem[] {
  const items: MenuItem[] = [
    { label: "Profile", onClick: o.onProfile },
    { label: "Mention", onClick: o.onMention },
    { label: "Edit Per-server Profile", separator: true, onClick: o.onEditPerServerProfile },
    { label: "Apps", disabled: true, submenu: [{ label: "No Commands Available", disabled: true }] },
  ];
  if (o.canChangeNickname) {
    items.push({ label: "Change Nickname", onClick: o.onChangeNickname });
  }
  items.push({
    label: "Roles",
    separator: true,
    submenu: o.rolesSubmenu ?? [{ label: "No Roles", disabled: true }],
  });
  items.push({ label: "Open in Mod View", separator: true });
  return items;
}

interface OtherMenuOpts {
  /** "member" keeps the server rows (Mention / Roles / Open in Mod View);
   *  "friend" drops them for the Friends-page shape; "group" is the group-DM
   *  shape (Mention / Apps / Invite kept, server-moderation rows dropped, owner
   *  rows added when `showGroupOwnerRows`). */
  variant: "member" | "friend" | "group";
  /** Suppress the "Add Friend Nickname" row (Friends-page Pending rows). */
  hideAddFriendNickname: boolean;
  /** Relationship already pending → suppress the "Add Friend" row. */
  isPending: boolean;
  /** A friend nickname is already set → the row reads "Change Friend's Nickname". */
  hasFriendNickname: boolean;
  isFriend: boolean;
  isBlocked: boolean;
  isIgnored: boolean;
  inviteGuilds: { server_id: number; name: string }[];
  /** Server-scoped "Change Nickname" — sets `server_members.nickname` (gated by
   *  manage_nicknames). This value also surfaces after "AKA" in the DM header. */
  canChangeNickname: boolean;
  canManageRoles: boolean;
  rolesSubmenu: MenuItem[];
  /** Group-DM owner section ("Remove From Group" / "Make Group Owner"). */
  showGroupOwnerRows: boolean;
  onRemoveFromGroup: () => void;
  onMakeGroupOwner: () => void;
  onProfile: () => void;
  onMention: () => void;
  onMessage: () => void;
  onAddNote: () => void;
  onAddFriendNickname: () => void;
  onChangeNickname: () => void;
  onInvite: (serverId: number) => void;
  onAddFriend: () => void;
  onRemoveFriend: () => void;
  onBlock: () => void;
  onUnblock: () => void;
  onIgnore: () => void;
  onUnignore: () => void;
}

/** Other-member menu: relationship-driven friend / block / ignore rows, shaped
 *  per `variant` (server member / friends-list / group-DM). */
function buildOtherMenu(name: string, o: OtherMenuOpts): MenuItem[] {
  const isMember = o.variant === "member";
  const isGroup = o.variant === "group";
  // Mention + Apps appear in the server-member and group-DM menus, not the
  // Friends page.
  const hasMention = isMember || isGroup;
  const hasApps = isMember || isGroup;
  // In a group DM, "Start a Call" and "Add Friend Nickname" only show for an
  // actual friend (images 3 & 5: a non-friend group member has neither). The
  // server / friends menus keep both rows regardless — except a Friends-page
  // Pending row, which suppresses Add Friend Nickname (not a friend yet).
  const hasStartCall = !isGroup || o.isFriend;
  const hasAddFriendNickname = (!isGroup || o.isFriend) && !o.hideAddFriendNickname;

  const items: MenuItem[] = [
    { label: "Profile", onClick: o.onProfile },
    ...(hasMention ? [{ label: "Mention", onClick: o.onMention }] : []),
    { label: "Message", onClick: o.onMessage },
    // Calling a blocked user isn't possible — disabled per project decision.
    ...(hasStartCall ? [{ label: "Start a Call", disabled: true }] : []),
    { label: "Add Note", sublabel: "Only visible to you", onClick: o.onAddNote },
    ...(hasAddFriendNickname
      ? [
          {
            label: o.hasFriendNickname
              ? "Change Friend's Nickname"
              : "Add Friend's Nickname",
            onClick: o.onAddFriendNickname,
          },
        ]
      : []),
    // Server-scoped "Change Nickname" (sets `server_members.nickname`) — sits
    // right below the friend nickname in the members menu. This value is what
    // shows after "AKA" in the DM header. Gated by manage_nicknames (member
    // variant only; friend / group variants have no guild perms here).
    ...(o.canChangeNickname
      ? [{ label: "Change Nickname", onClick: o.onChangeNickname }]
      : []),
  ];

  // Group-DM owner section — "Remove From Group" + "Make Group Owner" (both
  // red), sitting between Add Friend Nickname and Apps (image 1).
  if (o.showGroupOwnerRows) {
    items.push({ label: "Remove From Group", separator: true, danger: true, onClick: o.onRemoveFromGroup });
    items.push({ label: "Make Group Owner", danger: true, onClick: o.onMakeGroupOwner });
  }

  // Apps (disabled) — server-member + group-DM menus; Discord's friends-list
  // menu has no Apps row (the divider falls directly before Invite there).
  if (hasApps) {
    items.push({
      label: "Apps",
      // Start the second group here unless the owner-rows already opened it.
      separator: !o.showGroupOwnerRows,
      disabled: true,
      submenu: [{ label: "No Commands Available", disabled: true }],
    });
  }

  // The first row of the second group carries the divider above it. Apps /
  // owner-rows may already have started it; otherwise whichever row renders
  // first below (Invite, or the friend / relationship row) takes it.
  let needsDivider = !(hasApps || o.showGroupOwnerRows);
  // Consume the pending divider — returns `true` once, then stays `false`.
  const takeDivider = (): boolean => {
    if (!needsDivider) return false;
    needsDivider = false;
    return true;
  };

  // "Invite to Server" only shows for a normal (neither blocked nor ignored) user.
  if (!o.isBlocked && !o.isIgnored) {
    items.push({
      label: "Invite to Server",
      separator: takeDivider(),
      disabled: o.inviteGuilds.length === 0,
      submenu:
        o.inviteGuilds.length > 0
          ? o.inviteGuilds.map((g) => ({
              label: g.name,
              onClick: () => o.onInvite(g.server_id),
            }))
          : [{ label: `Invite ${name} to a server`, disabled: true }],
    });
  }

  // Friend row: friend → Remove Friend; otherwise (and not blocked, and not
  // already pending) → Add Friend. A pending relationship hides Add Friend —
  // re-sending an outstanding request is a no-op / confusing.
  if (o.isFriend) {
    items.push({ label: "Remove Friend", separator: takeDivider(), onClick: o.onRemoveFriend });
  } else if (!o.isBlocked && !o.isPending) {
    items.push({ label: "Add Friend", separator: takeDivider(), onClick: o.onAddFriend });
  }

  // Relationship actions: blocked → Unblock; ignored → Unignore + red Block;
  // normal → red Ignore + red Block.
  if (o.isBlocked) {
    items.push({ label: "Unblock", separator: takeDivider(), onClick: o.onUnblock });
  } else if (o.isIgnored) {
    items.push({ label: "Unignore", separator: takeDivider(), onClick: o.onUnignore });
    items.push({ label: "Block", danger: true, onClick: o.onBlock });
  } else {
    items.push({ label: "Ignore", separator: takeDivider(), danger: true, onClick: o.onIgnore });
    items.push({ label: "Block", danger: true, onClick: o.onBlock });
  }

  // Roles + Open in Mod View are server-moderation rows — omitted on the
  // Friends page, where the menu ends at the block/ignore relationship rows.
  if (isMember) {
    items.push({
      label: "Roles",
      separator: true,
      submenu: o.canManageRoles ? o.rolesSubmenu : [{ label: "No Roles", disabled: true }],
    });
    items.push({ label: "Open in Mod View", separator: true });
  }
  return items;
}
