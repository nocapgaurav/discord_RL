"use client";

import React, { useMemo, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { useFriendNicknames, resolveDmName } from "@/lib/useFriendNicknames";
import { useIsManuallyUnread } from "@/lib/manualUnread";
import {
  GUILD_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import Avatar from "@/components/common/Avatar/Avatar";
import GroupAvatar from "@/components/common/GroupAvatar";
import GroupDMIcon from "@/components/common/GroupDMIcon";
import Tooltip from "@/components/common/Tooltip";
import EditGroupModal from "@/components/EditGroupModal";
import GroupDMInviteModal from "@/components/GroupDMInviteModal";
import LeaveGroupConfirmModal from "@/components/LeaveGroupConfirmModal";
import DmContextMenu from "./DmContextMenu";
import UserProfileModal, { type UserSummary } from "@/views/FriendsView/UserProfileModal";
import railStyles from "./ServerRail.module.css";

interface Relationship {
  user_id1: number;
  user_id2: number;
  status: string;
}

/** One unread DM channel surfaced as its own rail icon below the Home button. */
export interface UnreadDmChannel {
  channel_id: number;
  type: "dm" | "group_dm" | string;
  name: string | null;
  recipient_ids: number[];
  icon: string | null;
  last_message_id: number | null;
  unread: boolean;
  mention_count: number;
  unread_count: number;
}

interface DmUser {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface Props {
  channel: UnreadDmChannel;
}

/**
 * Discord surfaces each unread DM as a server-rail icon directly under the Home
 * button (above the guild divider): the sender's avatar (or a group facepile),
 * carrying the mention badge + the white unread pill. Clicking it opens the DM.
 * The icon disappears once the DM is read (the parent filters on `unread`).
 */
export default function UnreadDmRailItem({ channel }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  // Right-click context menu position (null = closed) + the Edit Group modal.
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [focusNote, setFocusNote] = useState(false);

  const { data: users } = useSWR<DmUser[]>(
    channel.recipient_ids.length > 0
      ? USER_ENDPOINTS.byIds(channel.recipient_ids)
      : null,
    fetcher,
  );
  const userById = useMemo(() => {
    const map = new Map<number, DmUser>();
    for (const u of users ?? []) map.set(u.user_id, u);
    return map;
  }, [users]);

  const isGroup = channel.type === "group_dm";
  const { nicknames } = useFriendNicknames();
  const primary = channel.recipient_ids[0]
    ? userById.get(channel.recipient_ids[0])
    : undefined;
  const recipientId = !isGroup ? channel.recipient_ids[0] ?? null : null;

  // Lazy (menu-open only) fetches for the context menu: guilds for the
  // "Invite to Server" submenu, relationships to derive Add-vs-Remove Friend.
  const { data: inviteGuilds } = useSWR<{ server_id: number; name: string }[]>(
    menuPos && !isGroup ? GUILD_ENDPOINTS.list : null,
    fetcher,
  );
  const { data: relationships } = useSWR<Relationship[]>(
    menuPos && recipientId != null ? RELATIONSHIP_ENDPOINTS.list : null,
    fetcher,
  );
  const isFriend = useMemo(() => {
    if (recipientId == null) return false;
    return (relationships ?? []).some(
      (r) =>
        r.status === "accepted" &&
        (r.user_id1 === recipientId || r.user_id2 === recipientId),
    );
  }, [relationships, recipientId]);
  const label = isGroup
    ? channel.name ??
      channel.recipient_ids
        .map((id) => resolveDmName(userById.get(id), nicknames, "…"))
        .join(", ")
    : resolveDmName(primary, nicknames, "Direct Message");

  const basePath = `/channels/@me/${channel.channel_id}`;
  const active = pathname === basePath;
  // A manually "Mark[ed] Unread" DM keeps its white pill even while it's the
  // active conversation, until the user navigates away (manual flag cleared on
  // the next channel switch) — overriding the usual active-channel hide.
  const manuallyUnread = useIsManuallyUnread(channel.channel_id);

  return (
    <>
    <Tooltip label={label} position="right">
      <div
        className={`${railStyles.item} ${railStyles.dmRailSlot} ${
          active ? railStyles.itemSelected : ""
        } ${!active || manuallyUnread ? railStyles.itemUnread : ""}`}
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={() => router.push(basePath)}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenuPos({ x: e.clientX, y: e.clientY });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            router.push(basePath);
          }
        }}
      >
        <div className={railStyles.pill} />
        <div className={railStyles.dmRailIcon}>
          <div
            className={`${railStyles.dmRailAvatar} ${
              isGroup ? railStyles.dmRailAvatarGroup : ""
            }`}
          >
            {isGroup ? (
              channel.icon ? (
                <GroupDMIcon src={channel.icon} alt={label} size={40} />
              ) : (
                <GroupAvatar
                  size={40}
                  participants={channel.recipient_ids.slice(0, 2).map((id) => ({
                    userId: id,
                    avatarUrl: userById.get(id)?.avatar_url ?? null,
                    displayName:
                      userById.get(id)?.display_name ?? userById.get(id)?.username ?? null,
                  }))}
                />
              )
            ) : (
              <Avatar
                src={primary?.avatar_url ?? null}
                alt={label}
                seed={primary?.user_id ?? channel.channel_id}
                size={48}
              />
            )}
          </div>
          {/* DMs badge the rail on ANY unread message, not just @-mentions —
              so we use the total unread count (falling back to mention count). */}
          {(() => {
            const count = channel.unread_count || channel.mention_count;
            return count > 0 ? (
              <span
                className={railStyles.mentionBadge}
                aria-label={`${count} unread`}
              >
                {count > 99 ? "99+" : count}
              </span>
            ) : null;
          })()}
        </div>
      </div>
    </Tooltip>
    {menuPos && (
      <DmContextMenu
        channelId={channel.channel_id}
        isGroup={isGroup}
        lastMessageId={channel.last_message_id}
        recipientId={recipientId}
        isFriend={isFriend}
        inviteGuilds={inviteGuilds ?? []}
        muteLabel={
          isGroup
            ? "Mute Conversation"
            : `Mute @${primary?.display_name ?? primary?.username ?? "user"}`
        }
        x={menuPos.x}
        y={menuPos.y}
        onEditGroup={() => setEditGroupOpen(true)}
        onInvites={() => setInviteOpen(true)}
        onLeaveGroup={() => setLeaveOpen(true)}
        onOpenProfile={() => {
          setFocusNote(false);
          setProfileOpen(true);
        }}
        onOpenNote={() => {
          setFocusNote(true);
          setProfileOpen(true);
        }}
        onClose={() => setMenuPos(null)}
      />
    )}
    {profileOpen && primary && (
      <UserProfileModal
        user={
          {
            user_id: primary.user_id,
            username: primary.username,
            display_name: primary.display_name,
            avatar_url: primary.avatar_url,
          } satisfies UserSummary
        }
        focusNoteOnOpen={focusNote}
        onClose={() => {
          setProfileOpen(false);
          setFocusNote(false);
        }}
      />
    )}
    {editGroupOpen && (
      <EditGroupModal
        channelId={channel.channel_id}
        initialName={channel.name ?? ""}
        initialIcon={channel.icon}
        onClose={() => setEditGroupOpen(false)}
      />
    )}
    {inviteOpen && (
      <GroupDMInviteModal
        channelId={channel.channel_id}
        existingMemberIds={channel.recipient_ids}
        onClose={() => setInviteOpen(false)}
      />
    )}
    <LeaveGroupConfirmModal
      isOpen={leaveOpen}
      channelId={channel.channel_id}
      groupName={label}
      onClose={() => setLeaveOpen(false)}
    />
    </>
  );
}
