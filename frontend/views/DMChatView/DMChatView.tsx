"use client";

import React, { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import type { Message } from "@/lib/discord";
import Avatar from "@/components/common/Avatar/Avatar";
import GroupAvatar from "@/components/common/GroupAvatar";
import GroupDMIcon from "@/components/common/GroupDMIcon";
import Tooltip from "@/components/common/Tooltip/Tooltip";
import MessageList from "@/components/MessageList";
import type { MentionUser } from "@/components/MessageContent";
import MessageComposer from "@/components/MessageComposer";
import MemberListPanel from "@/components/MemberListPanel";
import PinnedMessagesPopover from "@/components/PinnedMessagesPopover";
import UserProfilePane from "@/components/UserProfilePane";
import MessageSearchBar, { EMPTY_FILTERS } from "@/components/MessageSearchBar";
import SearchFiltersModal from "@/components/SearchFiltersModal";
import SearchResultsPane from "@/components/SearchResultsPane";
import UserProfileModal from "@/views/FriendsView/UserProfileModal";
import ReportDialog from "@/views/FriendsView/ReportDialog";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import GroupDMCreateModal from "@/components/GroupDMCreateModal";
import AddFriendToDmModal from "@/components/GroupDMCreateModal/AddFriendToDmModal";
import CreatePollModal from "@/components/CreatePollModal";
import UserPopoutCard from "@/components/UserPopoutCard";
import type { ProfilePopoutUser } from "@/components/MessageItem";
import GroupDMInviteModal from "@/components/GroupDMInviteModal";
import EditGroupModal from "@/components/EditGroupModal";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { useUserSettings } from "@/lib/useUserSettings";
import { useBlockedUsers, invalidateBlockState } from "@/lib/useBlockedUsers";
import { useFriendNicknames, resolveDmName } from "@/lib/useFriendNicknames";
import LeaveGroupModal, { type BlockedGroupMember } from "@/components/LeaveGroupModal";
import {
  PhoneCallIcon,
  VideoIcon,
  PinIcon,
  NewGroupDmIcon,
  ShowUserProfileIcon,
  InvitePersonIcon,
  MembersIcon,
  EditIcon,
} from "@/components/icons";
import { MESSAGE_SEARCH_ENDPOINTS } from "@/api/endpoints";
import type { GuildMember, SearchFilters } from "@/lib/discord";
import styles from "./DMChatView.module.css";

interface Props {
  channelId: number;
  /** When set (DM deep-link `/channels/@me/<channelId>/<messageId>`), load the
   *  feed AROUND this message and scroll/flash it, instead of opening at the
   *  bottom. Forwarded straight to `MessageList`. */
  targetMessageId?: number;
}

interface DmChannel {
  channel_id: number;
  type: "dm" | "group_dm" | string;
  name: string | null;
  recipient_ids: number[];
  /** Group-DM owner's user id (null for 1:1 DMs). Drives the member-list
   *  context menu's owner-only rows + the crown on the owner's row. */
  owner_id?: number | null;
  /** Custom group-DM icon (path or data-URL). Static images render via
   *  `<Image>`; `.webm`/`.mp4` and `data:video/...` URIs render via
   *  `<video>` so animated icons keep looping on the chat page. */
  icon?: string | null;
  /** Up to 2 user ids of the most recent distinct non-self speakers,
   *  used to pick the facepile when no custom icon is set. */
  recent_speaker_ids?: number[];
  /** Whether the 1:1 recipient is an accepted friend (drives the
   *  Remove Friend / Add Friend control in the welcome intro). */
  recipient_is_friend?: boolean;
  /** Number of servers shared with the 1:1 recipient — rendered as the
   *  "N Mutual Servers" line in the welcome intro. */
  recipient_mutual_server_count?: number;
  /** Relationship of the current user toward the 1:1 recipient. Drives the
   *  welcome-intro action buttons and the blocked composer state. */
  recipient_relationship?: DmRelationship;
}

type DmRelationship =
  | "none"
  | "friend"
  | "pending_outgoing"
  | "pending_incoming"
  | "blocked";

interface DmUser {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  status?: string;
  account_created_at?: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  online: "Online",
  idle: "Idle",
  dnd: "Do Not Disturb",
  invisible: "Offline",
  offline: "Offline",
};
const STATUS_DOT: Record<string, string> = {
  online: "dotOnline",
  idle: "dotIdle",
  dnd: "dotDnd",
  invisible: "dotOffline",
  offline: "dotOffline",
};

export default function DMChatView({ channelId, targetMessageId }: Props) {
  const { user: me, userId: meId } = useCurrentUser();
  const { settings } = useUserSettings();
  const { data: channels } = useSWR<DmChannel[]>(DM_CHANNEL_ENDPOINTS.list, fetcher);
  const channel = channels?.find((c) => c.channel_id === channelId);

  // 1:1 DM has exactly one recipient; group DM has many. We render the header
  // for the first recipient (DM) or the group name (group DM).
  const primaryRecipientId = channel?.recipient_ids[0];
  const { data: recipient } = useSWR<DmUser>(
    primaryRecipientId !== undefined
      ? USER_ENDPOINTS.byId(primaryRecipientId)
      : null,
    fetcher,
  );
  // The current user's private friend nicknames — overlaid over the recipient's
  // display name in the DM header / intro / profile pane. Never in servers.
  const { nicknames, nicknameMeta } = useFriendNicknames();

  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinBtnEl, setPinBtnEl] = useState<HTMLButtonElement | null>(null);
  const [groupDMOpen, setGroupDMOpen] = useState(false);
  // Group DMs require friendship — opening the creator from a 1:1 with a
  // non-friend shows the "Add Friends to DM" gate instead of the picker.
  const [addFriendGateOpen, setAddFriendGateOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [profilePopout, setProfilePopout] = useState<{
    rect: DOMRect;
    user: ProfilePopoutUser;
  } | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFocusNote, setProfileFocusNote] = useState(false);
  // Which profile-modal tab to open on mount. The welcome intro's "N Mutual
  // Servers" text opens the modal directly on its Mutual Servers tab.
  const [profileInitialTab, setProfileInitialTab] = useState<
    "activity" | "mutualFriends" | "mutualServers"
  >("activity");
  // Open the right-side profile pane immediately when arrived via the
  // user-popout "Message" action (it appends `?profile=1`).
  const searchParams = useSearchParams();
  const [profilePaneOpen, setProfilePaneOpen] = useState(
    () => searchParams?.get("profile") === "1",
  );
  const [searchFilters, setSearchFilters] = useState<SearchFilters | null>(null);
  const [filtersModalOpen, setFiltersModalOpen] = useState(false);
  const [removeFriendOpen, setRemoveFriendOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // Confirm gate for accepting an incoming friend request ("Accept friend
  // request?" — Discord warns when there are no mutual friends/servers).
  const [acceptConfirmOpen, setAcceptConfirmOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  // Persist the group-DM member-list toggle across navigations (mirrors
  // ServerView's member panel).
  React.useEffect(() => {
    const saved = window.localStorage.getItem("discord:dmMembersPanelOpen");
    if (saved === "1") setMembersOpen(true);
  }, []);
  React.useEffect(() => {
    window.localStorage.setItem(
      "discord:dmMembersPanelOpen",
      membersOpen ? "1" : "0",
    );
  }, [membersOpen]);

  // Close any stale profile popout when switching conversations — the old
  // anchored card must not persist into the next DM.
  React.useEffect(() => {
    setProfilePopout(null);
  }, [channelId]);

  // Keep the right-side pane in sync with the `?profile=1` intent across
  // client-side query/route changes (initial state only reads it once).
  React.useEffect(() => {
    setProfilePaneOpen(searchParams?.get("profile") === "1");
  }, [searchParams, channelId]);

  // Hydrate every DM participant so `from:` / `mentions:` pickers have all the
  // members visible — for a 1:1 that's just the other user, for a group DM
  // that's everyone in the channel.
  const router = useRouter();
  const recipientIds = channel?.recipient_ids ?? [];
  const { data: dmMembersData } = useSWR<DmUser[]>(
    recipientIds.length > 0 ? USER_ENDPOINTS.byIds(recipientIds) : null,
    fetcher,
  );

  // Opening a group DM that contains someone you've blocked surfaces the
  // "Leave group?" confirmation (Discord behaviour).
  const { blockedIds, blockedAt } = useBlockedUsers();
  const groupBlockedMembers = React.useMemo<BlockedGroupMember[]>(() => {
    if (!channel || channel.type !== "group_dm") return [];
    return channel.recipient_ids
      .filter((id) => blockedIds.has(id))
      .map((id) => {
        const u = dmMembersData?.find((x) => x.user_id === id);
        return {
          user_id: id,
          name: u?.display_name ?? u?.username ?? "Unknown",
          avatar_url: u?.avatar_url ?? null,
        };
      });
  }, [channel, blockedIds, dmMembersData]);
  const [leaveGroupOpen, setLeaveGroupOpen] = useState(false);
  // Show the gate ONCE per block "event". The key includes each block's
  // `created_at`, so unblocking then re-blocking the same person produces a new
  // timestamp → a new key → the prompt re-arms (once). Persisted in localStorage
  // so it survives reloads.
  const blockedMemberKey = React.useMemo(
    () =>
      groupBlockedMembers
        .map((m) => `${m.user_id}:${blockedAt.get(m.user_id) ?? ""}`)
        .sort()
        .join(","),
    [groupBlockedMembers, blockedAt],
  );
  React.useEffect(() => {
    if (
      !channel ||
      channel.type !== "group_dm" ||
      blockedMemberKey === "" ||
      typeof window === "undefined"
    )
      return;
    const storeKey = `discord:leave-group-prompted:${channelId}`;
    if (window.localStorage.getItem(storeKey) === blockedMemberKey) return;
    window.localStorage.setItem(storeKey, blockedMemberKey);
    setLeaveGroupOpen(true);
  }, [channel, channelId, blockedMemberKey]);

  async function leaveGroup() {
    setLeaveGroupOpen(false);
    try {
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.close(channelId), { method: "DELETE" });
      void mutate(DM_CHANNEL_ENDPOINTS.list);
      router.push("/channels/@me");
    } catch {
      // best-effort — SWR reconciles on next revalidation.
    }
  }
  // Header facepile participants: prefer the last two distinct non-self
  // speakers (via `recent_speaker_ids`); fall back to the first two
  // recipients. Used when a group_dm has no custom icon set.
  const headerFacepile = React.useMemo(() => {
    if (!channel || channel.type !== "group_dm") return [];
    const seen = new Set<number>();
    const ids: number[] = [];
    const push = (id: number) => {
      if (ids.length >= 2 || seen.has(id)) return;
      seen.add(id);
      ids.push(id);
    };
    for (const id of channel.recent_speaker_ids ?? []) push(id);
    for (const id of channel.recipient_ids ?? []) push(id);
    return ids.map((id) => {
      const u = dmMembersData?.find((x) => x.user_id === id);
      return {
        userId: id,
        avatarUrl: u?.avatar_url ?? null,
        displayName: u?.display_name ?? u?.username ?? null,
      };
    });
  }, [channel, dmMembersData]);

  const searchMembers: GuildMember[] = React.useMemo(() => {
    // Shape every DM recipient into the GuildMember the search pickers
    // expect. `member_id` / `server_id` / `joined_at` are sentinel values
    // since DMs have no real guild membership — the pickers only read
    // `user_id`, `display_name`, `username`, `avatar_url`, `status`.
    // A group DM is a DM context, so a recipient's private friend nickname is
    // surfaced via the (otherwise-unused-in-DMs) `nickname` slot — `memberName`
    // reads it first, so the group member list + @-mention picker show it.
    return (dmMembersData ?? []).map(
      (u): GuildMember => ({
        member_id: u.user_id,
        server_id: 0,
        user_id: u.user_id,
        nickname: nicknames.get(u.user_id) ?? null,
        avatar_url: u.avatar_url,
        joined_at: "",
        pending_verification: 0,
        join_method: null,
        username: u.username,
        display_name: u.display_name,
        user_avatar_url: u.avatar_url,
        status: u.status ?? "offline",
        top_role_color: null,
        is_owner: false,
      }),
    );
  }, [dmMembersData, nicknames]);

  // Full group-DM roster for the member-list panel: the current user plus every
  // recipient. Reuses the GuildMember-shaped `searchMembers`. `is_owner` reflects
  // the channel's actual `owner_id` (crown + owner-only context-menu rows); falls
  // back to the current user when `owner_id` is absent (undefined — legacy rows).
  // `null` means the API explicitly returned no owner, so no one gets the crown.
  const ownerId =
    channel?.owner_id === undefined ? meId : (channel?.owner_id ?? null);
  const groupMembers: GuildMember[] = React.useMemo(() => {
    if (meId === undefined) {
      return searchMembers.map((m) => ({
        ...m,
        is_owner: ownerId != null && m.user_id === ownerId,
      }));
    }
    const meRow: GuildMember = {
      member_id: meId,
      server_id: 0,
      user_id: meId,
      nickname: null,
      avatar_url: me?.avatar_url ?? null,
      joined_at: "",
      pending_verification: 0,
      join_method: null,
      username: me?.username ?? "",
      display_name: me?.display_name ?? null,
      user_avatar_url: me?.avatar_url ?? null,
      status: "online",
      top_role_color: null,
      is_owner: ownerId != null && ownerId === meId,
    };
    const recipients = searchMembers.map((m) => ({
      ...m,
      is_owner: ownerId != null && m.user_id === ownerId,
    }));
    return [meRow, ...recipients];
  }, [meId, me, searchMembers, ownerId]);

  // `<@userId>` mention lookup for the message feed. A DM has no guild
  // membership for MessageContent to fetch, so we hand it a pre-resolved map:
  // every participant plus the current user. The `name` follows the DM display
  // precedence — the viewer's private friend nickname first (already folded into
  // `nickname` by `searchMembers`), then display name, then username. This is
  // viewer-local by construction: the friend nickname lives only in the current
  // user's notes and is applied client-side, so a mention of someone you've
  // nicknamed shows your nickname to you while the message content (the raw
  // `<@id>` token) is untouched. The "me" row carries no nickname (you can't
  // nickname yourself), so a mention of you renders your own real name.
  const mentionUserMap = React.useMemo<Map<number, MentionUser>>(() => {
    const map = new Map<number, MentionUser>();
    for (const m of groupMembers) {
      map.set(m.user_id, {
        name: m.nickname || m.display_name || m.username || `User ${m.user_id}`,
        user_id: m.user_id,
        username: m.username ?? undefined,
        display_name: m.display_name,
        avatar_url: m.avatar_url ?? m.user_avatar_url,
        status: m.status ?? undefined,
      });
    }
    return map;
  }, [groupMembers]);

  if (!channel) {
    return (
      <div className={styles.root}>
        <div className={styles.notFound}>
          {channels ? "Conversation not found." : "Loading…"}
        </div>
      </div>
    );
  }

  const isGroupDm = channel.type === "group_dm";
  // Two independent names drive the 1:1 header (see images 2-4):
  //  • main slot  → friend nickname if set, else display name (via resolveDmName);
  //    no trailing username.
  //  • "AKA <X>"  → the recipient's SERVER nickname in the source server, shown
  //    whenever one exists, tooltipped to that server's name.
  const recipientId = recipient?.user_id;
  const nickMeta =
    !isGroupDm && recipientId !== undefined
      ? nicknameMeta.get(recipientId) ?? null
      : null;
  // The "AKA" value is the server nickname; only render the label when one is set.
  const akaName = nickMeta?.sourceServerNickname ?? null;
  const displayName = isGroupDm
    ? channel.name ?? "Group DM"
    : resolveDmName(recipient, nicknames, "Unknown user");
  // Group DM keeps its member-count subtitle; 1:1 DMs no longer trail the
  // username — the optional "AKA" label below replaces it.
  const subtitle = isGroupDm ? `${channel.recipient_ids.length + 1} members` : "";
  const status = (recipient?.status ?? "offline") as keyof typeof STATUS_LABEL;
  const statusDotClass = STATUS_DOT[status] ?? STATUS_DOT.offline;

  // 1:1-DM welcome-intro relationship affordances.
  const relationship: DmRelationship =
    channel.recipient_relationship ??
    (channel.recipient_is_friend ? "friend" : "none");
  const mutualServers = channel.recipient_mutual_server_count ?? 0;
  const isBlocked = relationship === "blocked";

  // Revalidate both the relationship list and the DM-channel list (the latter
  // carries the derived `recipient_relationship` the intro renders against).
  function revalidateRelationship() {
    void mutate(RELATIONSHIP_ENDPOINTS.list);
    void mutate(DM_CHANNEL_ENDPOINTS.list);
  }

  async function removeFriend() {
    if (primaryRecipientId === undefined) return;
    setRemoveFriendOpen(false);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.remove(primaryRecipientId), {
        method: "DELETE",
      });
      revalidateRelationship();
    } catch {
      // best-effort — SWR revalidate reconciles on the next focus.
    }
  }

  async function addFriend() {
    if (primaryRecipientId === undefined) return;
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.add(primaryRecipientId), {
        method: "PUT",
      });
      revalidateRelationship();
    } catch {
      // best-effort — SWR revalidate reconciles on the next focus.
    }
  }

  // Decline an incoming friend request — same DELETE as removing a friend
  // (drops the pending relationship row).
  async function ignoreRequest() {
    if (primaryRecipientId === undefined) return;
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.remove(primaryRecipientId), {
        method: "DELETE",
      });
      revalidateRelationship();
    } catch {
      // best-effort — SWR revalidate reconciles on the next focus.
    }
  }

  // Close the reported DM so it drops out of the sidebar list. We do NOT
  // navigate away — the Report-Submitted modal (Ignore/Block) stays open.
  async function closeReportedDm() {
    try {
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.close(channelId), {
        method: "DELETE",
      });
      void mutate(DM_CHANNEL_ENDPOINTS.list);
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch {
      // best-effort — SWR revalidate reconciles on the next focus.
    }
  }

  async function blockUser() {
    if (primaryRecipientId === undefined) return;
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.block(primaryRecipientId), {
        method: "PUT",
      });
      // Invalidate ALL block-affected caches (incl. blocksList) so the message
      // feed collapses the blocked author's messages too, not just the
      // composer / intro / profile pane.
      invalidateBlockState();
    } catch {
      // best-effort — SWR revalidate reconciles on the next focus.
    }
  }

  async function unblockUser() {
    if (primaryRecipientId === undefined) return;
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unblock(primaryRecipientId), {
        method: "DELETE",
      });
      invalidateBlockState();
    } catch {
      // best-effort — SWR revalidate reconciles on the next focus.
    }
  }

  return (
    <div className={styles.root}>
      <section className={styles.main}>
        {/* ── Header — DM counterpart's name + status ─────────────────── */}
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerAvatarWrap}>
              {isGroupDm ? (
                channel.icon ? (
                  <GroupDMIcon
                    src={channel.icon}
                    alt={displayName}
                    size={24}
                    className={styles.headerIconMedia}
                  />
                ) : (
                  <GroupAvatar size={24} participants={headerFacepile} />
                )
              ) : (
                <Avatar
                  src={recipient?.avatar_url ?? null}
                  alt={displayName}
                  size={24}
                  seed={recipient?.user_id ?? channel.channel_id}
                />
              )}
              {!isGroupDm && (
                <span
                  className={`${styles.statusDot} ${styles[statusDotClass]}`}
                  aria-hidden="true"
                />
              )}
            </div>
            {/* Display name doubles as a button that opens the full
                profile-modal popup. Group DMs aren't clickable — the name
                is just the channel name there. */}
            {!isGroupDm ? (
              <button
                type="button"
                className={styles.headerNameBtn}
                onClick={() => setProfileOpen(true)}
                aria-label={`View ${displayName}'s profile`}
              >
                {displayName}
              </button>
            ) : (
              <span className={styles.headerName}>{displayName}</span>
            )}
            {isGroupDm && subtitle && (
              <span className={styles.headerSub}>{subtitle}</span>
            )}
            {/* "· AKA <server nickname>" — shown whenever a server nickname is
                set for this person in the source server. The tooltip wraps just
                the NAME (not the "AKA" label) so it centers under the name. */}
            {!isGroupDm && akaName && (
              <span className={styles.headerAka}>
                <span className={styles.headerAkaDot} aria-hidden="true">·</span>
                <span className={styles.headerAkaInner}>
                  <span className={styles.headerAkaLabel}>AKA</span>
                  {nickMeta?.sourceServerName ? (
                    <Tooltip label={nickMeta.sourceServerName} position="bottom">
                      <span className={styles.headerAkaName}>{akaName}</span>
                    </Tooltip>
                  ) : (
                    <span className={styles.headerAkaName}>{akaName}</span>
                  )}
                </span>
              </span>
            )}
          </div>

          {/* Right cluster: voice/video (disabled), pin, group-DM, profile,
              search. Each button has a Discord-style hover tooltip. */}
          <div className={styles.headerRight}>
            <div className={styles.headerActions}>
              <Tooltip label="Start Voice Call">
                <button
                  type="button"
                  className={`${styles.headerAction} ${styles.headerActionDisabled}`}
                  aria-label="Start Voice Call"
                  disabled
                >
                  <PhoneCallIcon width={20} height={20} />
                </button>
              </Tooltip>
              <Tooltip label="Start Video Call">
                <button
                  type="button"
                  className={`${styles.headerAction} ${styles.headerActionDisabled}`}
                  aria-label="Start Video Call"
                  disabled
                >
                  <VideoIcon width={20} height={20} />
                </button>
              </Tooltip>
              <Tooltip label="Pinned Messages">
                <button
                  ref={setPinBtnEl}
                  type="button"
                  className={styles.headerAction}
                  aria-label="Pinned Messages"
                  onClick={() => setPinsOpen((v) => !v)}
                >
                  <PinIcon width={20} height={20} />
                </button>
              </Tooltip>
              {isGroupDm ? (
                <>
                  <Tooltip label="Add Friends to Group DM">
                    <button
                      type="button"
                      className={styles.headerAction}
                      aria-label="Add Friends to Group DM"
                      onClick={() => setInviteOpen(true)}
                    >
                      <InvitePersonIcon width={20} height={20} />
                    </button>
                  </Tooltip>
                  <Tooltip label={membersOpen ? "Hide Member List" : "Show Member List"}>
                    <button
                      type="button"
                      className={`${styles.headerAction} ${
                        membersOpen ? styles.headerActionActive : ""
                      }`}
                      aria-label={membersOpen ? "Hide Member List" : "Show Member List"}
                      aria-pressed={membersOpen}
                      onClick={() => setMembersOpen((v) => !v)}
                    >
                      <MembersIcon width={20} height={20} />
                    </button>
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip label="Create New Group DM">
                    <button
                      type="button"
                      className={styles.headerAction}
                      aria-label="Create New Group DM"
                      onClick={() => {
                        // From a 1:1 with a non-friend, gate behind a friend
                        // request; otherwise open the normal create picker.
                        if (!isGroupDm && relationship !== "friend") {
                          setAddFriendGateOpen(true);
                        } else {
                          setGroupDMOpen(true);
                        }
                      }}
                    >
                      <NewGroupDmIcon width={20} height={20} />
                    </button>
                  </Tooltip>
                  <Tooltip label="Show User Profile">
                    <button
                      type="button"
                      className={`${styles.headerAction} ${
                        profilePaneOpen ? styles.headerActionActive : ""
                      }`}
                      aria-label="Show User Profile"
                      aria-pressed={profilePaneOpen}
                      onClick={() => setProfilePaneOpen((v) => !v)}
                    >
                      <ShowUserProfileIcon width={20} height={20} />
                    </button>
                  </Tooltip>
                </>
              )}
            </div>

            <div className={styles.headerDivider} aria-hidden="true" />

            {/* DM message search — same dropdown as ServerView's header, but
                without the "Sent in a specific channel" row (a DM is itself
                a single channel) and using the channel-scoped backend
                endpoint. */}
            <MessageSearchBar
              guildName={recipient?.username ?? displayName}
              hasActiveSearch={searchFilters !== null}
              onSubmit={(f) => setSearchFilters(f)}
              onClear={() => setSearchFilters(null)}
              onOpenFilters={() => setFiltersModalOpen(true)}
              hideChannelFilter
              membersOverride={searchMembers}
            />
          </div>
        </header>

        {/* ── Welcome / intro + message feed ─────────────────────────── */}
        {meId !== undefined && (
          <>
            <MessageList
              channelId={channel.channel_id}
              serverId={0}
              me={meId}
              channelName={displayName}
              userMap={mentionUserMap}
              targetMessageId={targetMessageId}
              onReply={setReplyTarget}
              onForward={() => {
                /* Forwarding from a DM is out of scope for now. */
              }}
              onCreateThread={() => {
                /* Threads are not supported in DMs — no-op. */
              }}
              onOpenProfile={(rect, user) => setProfilePopout({ rect, user })}
              onEditGroup={isGroupDm ? () => setEditGroupOpen(true) : undefined}
              intro={
                <div className={styles.welcome}>
                  {isGroupDm ? (
                    channel.icon ? (
                      <GroupDMIcon
                        src={channel.icon}
                        alt={displayName}
                        size={80}
                        className={styles.welcomeIconMedia}
                      />
                    ) : (
                      <GroupAvatar size={80} participants={headerFacepile} />
                    )
                  ) : (
                    <Avatar
                      src={recipient?.avatar_url ?? null}
                      alt={displayName}
                      size={80}
                      seed={recipient?.user_id ?? channel.channel_id}
                    />
                  )}
                  <h2 className={styles.welcomeTitle}>{displayName}</h2>
                  {!isGroupDm && recipient?.username && (
                    <span className={styles.welcomeUsername}>
                      {recipient.username}
                    </span>
                  )}
                  {isGroupDm && (
                    <>
                      <p className={styles.welcomeSub}>
                        Welcome to the beginning of the{" "}
                        <strong>{displayName}</strong> group.
                      </p>
                      <div className={styles.welcomeMeta}>
                        <button
                          type="button"
                          className={styles.welcomeMetaBtnPrimary}
                          onClick={() => setInviteOpen(true)}
                        >
                          <InvitePersonIcon width={18} height={18} />
                          Invite Friends
                        </button>
                        <button
                          type="button"
                          className={styles.welcomeMetaBtn}
                          onClick={() => setEditGroupOpen(true)}
                        >
                          <EditIcon width={16} height={16} />
                          Edit Group
                        </button>
                      </div>
                    </>
                  )}
                  {!isGroupDm && (
                    <p className={styles.welcomeSub}>
                      This is the beginning of your direct message history with{" "}
                      <strong>{displayName}</strong>.
                    </p>
                  )}
                  {!isGroupDm && relationship === "pending_incoming" && (
                    <p className={styles.welcomeRequest}>
                      <strong>{displayName}</strong> sent you a friend request.
                    </p>
                  )}
                  {!isGroupDm && (
                    <div className={styles.welcomeMeta}>
                      {mutualServers > 0 ? (
                        <button
                          type="button"
                          className={styles.welcomeMutualBtn}
                          onClick={() => {
                            setProfileInitialTab("mutualServers");
                            setProfileOpen(true);
                          }}
                        >
                          {`${mutualServers} Mutual Server${
                            mutualServers === 1 ? "" : "s"
                          }`}
                        </button>
                      ) : (
                        <span className={styles.welcomeMutual}>
                          No servers in common
                        </span>
                      )}
                      <span
                        className={styles.welcomeMetaDot}
                        aria-hidden="true"
                      />

                      {relationship === "friend" && (
                        <button
                          type="button"
                          className={styles.welcomeMetaBtn}
                          onClick={() => setRemoveFriendOpen(true)}
                        >
                          Remove Friend
                        </button>
                      )}
                      {relationship === "none" && (
                        <button
                          type="button"
                          className={styles.welcomeMetaBtnPrimary}
                          onClick={addFriend}
                        >
                          Add Friend
                        </button>
                      )}
                      {relationship === "pending_incoming" && (
                        <>
                          <button
                            type="button"
                            className={styles.welcomeMetaBtnPrimary}
                            onClick={() => setAcceptConfirmOpen(true)}
                          >
                            Accept Request
                          </button>
                          <button
                            type="button"
                            className={styles.welcomeMetaBtn}
                            onClick={ignoreRequest}
                          >
                            Ignore Request
                          </button>
                        </>
                      )}
                      {relationship === "pending_outgoing" && (
                        <button
                          type="button"
                          className={styles.welcomeMetaBtnPrimary}
                          disabled
                        >
                          Friend Request Sent
                        </button>
                      )}

                      {isBlocked ? (
                        <button
                          type="button"
                          className={styles.welcomeMetaBtn}
                          onClick={unblockUser}
                        >
                          Unblock
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={styles.welcomeMetaBtn}
                          onClick={blockUser}
                        >
                          Block
                        </button>
                      )}

                      {(relationship === "none" ||
                        relationship === "pending_incoming" ||
                        relationship === "blocked") && (
                        <button
                          type="button"
                          className={styles.welcomeMetaBtnDanger}
                          onClick={() => setReportOpen(true)}
                        >
                          Report Spam
                        </button>
                      )}
                    </div>
                  )}
                </div>
              }
            />
            {isBlocked ? (
              <div className={styles.blockedBar}>
                <span className={styles.blockedBarText}>
                  You cannot send messages to a user you have blocked.
                </span>
                <button
                  type="button"
                  className={styles.blockedBarBtn}
                  onClick={unblockUser}
                >
                  Unblock
                </button>
              </div>
            ) : (
              <MessageComposer
                channelId={channel.channel_id}
                channelName={displayName}
                scope="dm"
                replyTarget={replyTarget}
                onClearReply={() => setReplyTarget(null)}
                onCreatePoll={() => setPollOpen(true)}
                onCreateThread={() => {
                  /* Threads in DMs are out of scope (Discord doesn't allow
                     threads outside guild text channels). */
                }}
              />
            )}
          </>
        )}
      </section>

      {/* Group-DM member list — toggled by the header "Show Member List"
          button. Sibling of `.main` so it sits beside the feed. */}
      {isGroupDm && membersOpen && (
        <MemberListPanel
          members={groupMembers}
          groupChannelId={channel.channel_id}
          groupOwnerId={ownerId ?? undefined}
          onOpenProfile={(rect, user) => setProfilePopout({ rect, user })}
        />
      )}

      {/* Right-side user profile inspector (slides in beside the feed when
          the user clicks "Show User Profile"). Sibling of `.main` so it
          shares the flex-row layout with the search pane. */}
      {profilePaneOpen && !isGroupDm && recipient && (
        <UserProfilePane
          key={recipient.user_id}
          user={{
            user_id: recipient.user_id,
            username: recipient.username,
            // Show the private friend nickname (if set) as the pane's name —
            // this is a DM-context surface. `displayName` already resolved it.
            display_name: displayName,
            avatar_url: recipient.avatar_url,
            account_created_at: recipient.account_created_at ?? undefined,
            status: recipient.status,
          }}
          isBlocked={isBlocked}
          onViewFullProfile={(opts) => {
            setProfilePaneOpen(false);
            setProfileFocusNote(opts?.focusNote ?? false);
            setProfileOpen(true);
          }}
          onClose={() => setProfilePaneOpen(false)}
        />
      )}

      {/* Search results — slides in to the right of the main feed when the
          user submits a search. Lives as a sibling of `.main` inside the
          flex-row `.root` so it sits beside the conversation, not below
          the composer. Uses the channel-scoped backend endpoint + routes
          jump-clicks back to the same DM (single-channel context). */}
      {searchFilters !== null && (
        <SearchResultsPane
          channels={undefined}
          filters={searchFilters}
          onClose={() => setSearchFilters(null)}
          onChangeFilters={(next) => setSearchFilters(next)}
          onOpenFilters={() => setFiltersModalOpen(true)}
          searchUrl={MESSAGE_SEARCH_ENDPOINTS.searchInChannel(
            channel.channel_id,
            searchFilters,
            settings.dm_search_scope === "all" ? "all_dms" : "channel",
          )}
          jumpPathBuilder={(msg) => `/channels/@me/${msg.channel_id}`}
        />
      )}

      {/* Multi-select Filters modal — DM mode hides the "In" section since
          a DM is implicitly a single channel. */}
      <SearchFiltersModal
        isOpen={filtersModalOpen}
        initial={searchFilters ?? EMPTY_FILTERS}
        onClose={() => setFiltersModalOpen(false)}
        onApply={(f) => {
          setSearchFilters(f);
          setFiltersModalOpen(false);
        }}
        hideChannelFilter
        membersOverride={searchMembers}
      />

      {pinsOpen && (
        <PinnedMessagesPopover
          channelId={channel.channel_id}
          onClose={() => setPinsOpen(false)}
          anchorEl={pinBtnEl}
        />
      )}
      {groupDMOpen && (
        <GroupDMCreateModal
          initialMemberId={!isGroupDm ? recipient?.user_id : undefined}
          onClose={() => setGroupDMOpen(false)}
        />
      )}
      {addFriendGateOpen && (
        <AddFriendToDmModal
          username={recipient?.username ?? ""}
          onClose={() => setAddFriendGateOpen(false)}
        />
      )}
      {pollOpen && (
        <CreatePollModal
          isOpen
          channelId={channel.channel_id}
          onClose={() => setPollOpen(false)}
        />
      )}
      {profilePopout && (
        <UserPopoutCard
          anchorRect={profilePopout.rect}
          user={profilePopout.user}
          onClose={() => setProfilePopout(null)}
        />
      )}
      {isGroupDm && inviteOpen && (
        <GroupDMInviteModal
          channelId={channel.channel_id}
          existingMemberIds={channel.recipient_ids}
          onClose={() => setInviteOpen(false)}
        />
      )}
      {isGroupDm && editGroupOpen && (
        <EditGroupModal
          channelId={channel.channel_id}
          initialName={displayName}
          initialIcon={channel.icon ?? null}
          onClose={() => setEditGroupOpen(false)}
        />
      )}
      <LeaveGroupModal
        isOpen={leaveGroupOpen}
        blockedMembers={groupBlockedMembers}
        onCancel={() => setLeaveGroupOpen(false)}
        onLeave={() => void leaveGroup()}
      />
      {recipient && (
        <>
          <ConfirmDialog
            open={removeFriendOpen}
            title={`Remove '${displayName}'`}
            body={
              <>
                Are you sure you want to permanently remove{" "}
                <strong>{displayName}</strong> from your friends?
              </>
            }
            confirmLabel="Remove Friend"
            cancelLabel="Cancel"
            intent="danger"
            onConfirm={removeFriend}
            onCancel={() => setRemoveFriendOpen(false)}
          />
          <ReportDialog
            open={reportOpen}
            user={{
              user_id: recipient.user_id,
              username: recipient.username,
              display_name: recipient.display_name,
              avatar_url: recipient.avatar_url,
              status: recipient.status,
            }}
            onClose={() => setReportOpen(false)}
            onSwitchToBlock={() => {
              setReportOpen(false);
              void blockUser();
            }}
            onSubmitted={() => {
              // Reporting a request removes the conversation from the DM list
              // (the Report-Submitted modal with Ignore/Block stays open).
              void closeReportedDm();
            }}
          />
          <ConfirmDialog
            open={acceptConfirmOpen}
            title="Accept friend request?"
            body={
              <>
                This may be someone you don&apos;t know. You don&apos;t share any
                mutual friends or small mutual servers with them.
              </>
            }
            confirmLabel="Accept"
            cancelLabel="Cancel"
            intent="primary"
            onConfirm={() => {
              setAcceptConfirmOpen(false);
              void addFriend();
            }}
            onCancel={() => setAcceptConfirmOpen(false)}
          />
        </>
      )}
      {profileOpen && recipient && (
        <UserProfileModal
          user={{
            user_id: recipient.user_id,
            username: recipient.username,
            display_name: recipient.display_name,
            avatar_url: recipient.avatar_url,
            account_created_at: recipient.account_created_at ?? undefined,
            status: recipient.status,
          }}
          focusNoteOnOpen={profileFocusNote}
          initialTab={profileInitialTab}
          onClose={() => {
            setProfileOpen(false);
            // Reset the focus-note flag + initial tab so the next open doesn't
            // inherit them from a previous Add-Note / Mutual-Servers path.
            setProfileFocusNote(false);
            setProfileInitialTab("activity");
          }}
        />
      )}
    </div>
  );
}
