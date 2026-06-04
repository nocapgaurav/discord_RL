"use client";

import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  MESSAGE_ENDPOINTS,
  READ_STATE_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
} from "@/api/endpoints";
import { inviteUserToGuild } from "@/lib/invite";
import { useReadState } from "@/lib/unread";
import { useBlockedUsers, useIgnoredUsers } from "@/lib/useBlockedUsers";
import { useFriendNicknames } from "@/lib/useFriendNicknames";
import {
  useChannelNotifications,
  applyMuteOption,
  clearMute,
  MUTE_OPTIONS,
} from "@/lib/channelNotifications";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import AddFriendNicknameModal from "@/components/AddFriendNicknameModal";

interface InviteGuild {
  server_id: number;
  name: string;
}

interface Props {
  channelId: number;
  /** "dm" (1:1) or "group_dm" — picks which menu shape to render. */
  isGroup: boolean;
  /** The channel's newest message id — what "Mark As Read" acks up to. */
  lastMessageId: number | null;
  /** The other user in a 1:1 DM (null for group DMs) — target of friend actions. */
  recipientId: number | null;
  /** Whether the 1:1 recipient is already an accepted friend — toggles the
   *  friend row between "Add Friend" and "Remove Friend". */
  isFriend: boolean;
  /** Display label for the mute submenu header ("Mute @alice" / "Mute Conversation"). */
  muteLabel: string;
  /** Guilds the current user can invite the recipient to (Invite to Server submenu). */
  inviteGuilds: InviteGuild[];
  x: number;
  y: number;
  /** Opens the Edit Group modal (parent owns the modal state). Group DMs only. */
  onEditGroup: () => void;
  /** Opens the group-DM Invites / add-people modal (parent owns it). Group DMs only. */
  onInvites: () => void;
  /** Opens the "Leave 'X'" confirmation (parent owns the modal). Group DMs only. */
  onLeaveGroup: () => void;
  /** Opens the recipient's full profile modal (1:1 only). */
  onOpenProfile: () => void;
  /** Opens the recipient's profile modal with the note field focused (1:1 only). */
  onOpenNote: () => void;
  onClose: () => void;
}

/**
 * Right-click menu for a DM rail icon / DM list row. Two shapes:
 *
 * - **1:1 DM**: Mark As Read · Profile · Start a Call · Add Note ·
 *   Add/Change Friend's Nickname · Close DM · Apps › · Invite to Server › ·
 *   Add/Remove Friend · Ignore · Block · Mute @user ›
 * - **Group DM**: Mark As Read · Invites · Edit Group · Mute Conversation › ·
 *   Leave Group
 *
 * The 1:1 menu is icon-less (matching Discord's DM rail menu). Functional items
 * hit real endpoints (mark-read, open-profile, add-note, mute, close/leave,
 * edit-group, add/remove-friend, ignore, block, invite-to-server). The two
 * items this single-user instance has no backend for — Start a Call (no voice)
 * and Apps (no app platform) — render disabled, matching the "coming soon"
 * convention of the channel / guild menus.
 */
export default function DmContextMenu({
  channelId,
  isGroup,
  lastMessageId,
  recipientId,
  isFriend,
  muteLabel,
  inviteGuilds,
  x,
  y,
  onEditGroup,
  onInvites,
  onLeaveGroup,
  onOpenProfile,
  onOpenNote,
  onClose,
}: Props) {
  const { ack } = useReadState();
  const { mutate } = useSWRConfig();
  const { nicknames } = useFriendNicknames();
  const { blockedIds } = useBlockedUsers();
  const { ignoredIds } = useIgnoredUsers();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const notif = useChannelNotifications(channelId);

  // Block / ignore render as toggles, mirroring the member-list & message menus:
  // Unblock when blocked; Unignore + Block when ignored; Ignore + Block otherwise.
  const isBlocked = recipientId != null && blockedIds.has(recipientId);
  const isIgnored = recipientId != null && ignoredIds.has(recipientId);

  // "Add Friend Nickname" opens a self-hosted modal. Opening it closes the menu
  // list but keeps this component mounted (the modal lives here, not in the
  // parent) — the parent's `onClose` fires from the modal's own close handler.
  const [friendNickOpen, setFriendNickOpen] = useState(false);
  const hasFriendNickname =
    recipientId != null && nicknames.has(recipientId);

  // "Invite to Server" → create a guild invite, post it into the recipient's
  // DM as an invite-embed card, then navigate to that DM. Same flow as the
  // user-profile / popout "Invite to Server" (reuses lib/invite).
  async function inviteToGuild(guildId: number): Promise<void> {
    if (recipientId == null) {
      onClose();
      return;
    }
    const { dmChannelId } = await inviteUserToGuild(guildId, recipientId);
    // Don't navigate — sending an invite from the DM context menu should leave
    // the user where they are. Just refresh the DM list + that channel's
    // messages so the new invite is reflected if the DM is already open.
    await Promise.all([
      mutate(DM_CHANNEL_ENDPOINTS.list),
      mutate(
        (key) =>
          typeof key === "string" &&
          key.startsWith(MESSAGE_ENDPOINTS.create(dmChannelId)),
      ),
    ]);
    onClose();
  }

  // Close DM (1:1) / Leave Group (group) — same backend route closes the
  // current user's membership regardless of channel type. Mirror DMSidebar's
  // post-mutate invalidation so the rail, DM list and quick switcher refresh.
  async function closeOrLeave() {
    await mutationFetcher(DM_CHANNEL_ENDPOINTS.close(channelId), {
      method: "DELETE",
    });
    await Promise.all([
      mutate(DM_CHANNEL_ENDPOINTS.list),
      mutate(READ_STATE_ENDPOINTS.list),
      mutate(
        (key) => typeof key === "string" && key.startsWith("/api/quick-switcher"),
      ),
    ]);
    // If we just closed the DM currently on screen, its chat pane is now empty —
    // route to Friends (which restores the last opened tab). Closing a DM from
    // the rail while viewing something else leaves the current view alone.
    if (pathname === `/channels/@me/${channelId}`) {
      router.push("/channels/@me");
    }
    onClose();
  }

  async function relationship(
    url: string,
    method: "PUT" | "DELETE",
  ): Promise<void> {
    await mutationFetcher(url, { method });
    // Invalidate every relationship-derived cache. `DM_CHANNEL_ENDPOINTS.list`
    // carries the derived `recipient_relationship` the DM composer / intro /
    // profile pane render against, and `blocksList` drives the message-feed
    // collapse — so blocking from this menu updates ALL of those surfaces, not
    // just the friends list.
    await Promise.all([
      mutate(RELATIONSHIP_ENDPOINTS.list),
      mutate(RELATIONSHIP_ENDPOINTS.blocksList),
      mutate(RELATIONSHIP_ENDPOINTS.ignoresList),
      mutate(DM_CHANNEL_ENDPOINTS.list),
    ]);
    onClose();
  }

  // Mute submenu — reuses the channel-scoped notification settings (DM channels
  // are channels). "Unmute" when already muted, duration submenu otherwise.
  // Icon-less throughout, matching Discord's DM menus.
  const muteRow: MenuItem = notif.muted
    ? {
        label: isGroup ? "Unmute Conversation" : "Unmute",
        separator: true,
        onClick: () => {
          void clearMute(channelId);
          onClose();
        },
      }
    : {
        label: muteLabel,
        separator: true,
        submenu: MUTE_OPTIONS.map((opt) => ({
          label: opt.label,
          onClick: () => {
            void applyMuteOption(channelId, opt);
            onClose();
          },
        })),
      };

  const items: MenuItem[] = isGroup
    ? [
        {
          label: "Mark As Read",
          separator: true,
          disabled: lastMessageId == null,
          onClick: () => {
            if (lastMessageId != null) void ack(channelId, lastMessageId);
            onClose();
          },
        },
        {
          label: "Invites",
          onClick: () => {
            onInvites();
            onClose();
          },
        },
        { label: "Edit Group", onClick: () => { onEditGroup(); onClose(); } },
        muteRow,
        {
          label: "Leave Group",
          danger: true,
          separator: true,
          // Group leave is confirmed via the "Leave 'X'" modal owned by the
          // parent; the menu just opens it and closes.
          onClick: () => {
            onLeaveGroup();
            onClose();
          },
        },
      ]
    : [
        // ── 1:1 DM — icon-less, matching Discord's DM rail menu ──────────
        {
          label: "Mark As Read",
          separator: true,
          disabled: lastMessageId == null,
          onClick: () => {
            if (lastMessageId != null) void ack(channelId, lastMessageId);
            onClose();
          },
        },
        {
          label: "Profile",
          separator: true,
          disabled: recipientId == null,
          onClick: () => {
            if (recipientId != null) onOpenProfile();
            else onClose();
          },
        },
        // No voice backend in this single-user instance.
        { label: "Start a Call", disabled: true },
        {
          label: "Add Note",
          sublabel: "Only visible to you",
          disabled: recipientId == null,
          onClick: () => {
            if (recipientId != null) onOpenNote();
            else onClose();
          },
        },
        // Private friend nickname (DM main name) — same modal as the member menu.
        // Reads "Change Friend's Nickname" once one is set. `keepOpen` stops the
        // ContextMenu from firing the parent onClose (which would unmount us and
        // tear the modal down before it shows); our own render hides the list.
        {
          label: hasFriendNickname ? "Change Friend's Nickname" : "Add Friend's Nickname",
          disabled: recipientId == null,
          keepOpen: true,
          onClick: () => {
            if (recipientId != null) setFriendNickOpen(true);
            else onClose();
          },
        },
        {
          label: "Close DM",
          onClick: () => void closeOrLeave(),
        },
        // No app platform in this instance.
        { label: "Apps", separator: true, disabled: true },
        {
          label: "Invite to Server",
          disabled: recipientId == null || inviteGuilds.length === 0,
          submenu: inviteGuilds.map((g) => ({
            label: g.name,
            onClick: () => void inviteToGuild(g.server_id),
          })),
        },
        isFriend
          ? {
              label: "Remove Friend",
              separator: true,
              disabled: recipientId == null,
              onClick: () => {
                if (recipientId != null)
                  void relationship(RELATIONSHIP_ENDPOINTS.remove(recipientId), "DELETE");
                else onClose();
              },
            }
          : {
              label: "Add Friend",
              separator: true,
              disabled: recipientId == null,
              onClick: () => {
                if (recipientId != null)
                  void relationship(RELATIONSHIP_ENDPOINTS.add(recipientId), "PUT");
                else onClose();
              },
            },
        // Block / ignore toggles (mirrors the member-list & message menus):
        //  • blocked        → Unblock
        //  • ignored        → Unignore + Block
        //  • neither        → Ignore + Block
        ...(isBlocked
          ? [
              {
                label: "Unblock",
                disabled: recipientId == null,
                onClick: () => {
                  if (recipientId != null)
                    void relationship(RELATIONSHIP_ENDPOINTS.unblock(recipientId), "DELETE");
                  else onClose();
                },
              },
            ]
          : [
              {
                label: isIgnored ? "Unignore" : "Ignore",
                disabled: recipientId == null,
                onClick: () => {
                  if (recipientId != null)
                    void relationship(
                      isIgnored
                        ? RELATIONSHIP_ENDPOINTS.unignore(recipientId)
                        : RELATIONSHIP_ENDPOINTS.ignore(recipientId),
                      isIgnored ? "DELETE" : "PUT",
                    );
                  else onClose();
                },
              },
              {
                label: "Block",
                danger: true,
                disabled: recipientId == null,
                onClick: () => {
                  if (recipientId != null)
                    void relationship(RELATIONSHIP_ENDPOINTS.block(recipientId), "PUT");
                  else onClose();
                },
              },
            ]),
        muteRow,
      ];

  return (
    <>
      {/* Hide the popup list while the friend-nickname modal is open, but keep
          this component mounted so the modal (hosted here) survives. */}
      {!friendNickOpen && (
        <ContextMenu x={x} y={y} items={items} onClose={onClose} />
      )}
      {friendNickOpen && recipientId != null && (
        <AddFriendNicknameModal
          userId={recipientId}
          defaultName={nicknames.get(recipientId) ?? ""}
          onClose={() => {
            setFriendNickOpen(false);
            onClose();
          }}
        />
      )}
    </>
  );
}
