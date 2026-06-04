"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, FORUM_ENDPOINTS, GUILD_ENDPOINTS, THREAD_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import { Channel, Guild, Message, ThreadSummary, VOICE_TYPES, FORUM_TYPES, CHANNEL_FLAG_PINNED } from "@/lib/discord";
import { useUserSettings } from "@/lib/useUserSettings";
import { useGuildPermissions } from "@/lib/usePermissions";
import {
  HashtagIcon,
  VolumeIcon,
  ThreadsIcon,
  NotificationSettingsIcon,
  ForumIcon,
  ChevronRightIcon,
  PinIcon,
  MembersIcon,
  MoreIcon,
  InfoIcon,
  ChannelLockBadgeIcon,
  AddToFavouritesIcon,
  ChatIcon,
  CloseIcon,
} from "@/components/icons";
import VoiceChannelStage from "@/components/VoiceChannelStage";
import MessageList from "@/components/MessageList";
import MessageComposer from "@/components/MessageComposer";
import MessageSearchBar, { EMPTY_FILTERS } from "@/components/MessageSearchBar";
import SearchResultsPane from "@/components/SearchResultsPane";
import SearchFiltersModal from "@/components/SearchFiltersModal";
import type { SearchFilters } from "@/lib/discord";
import CreatePollModal from "@/components/CreatePollModal";
import CreateThreadModal from "@/components/CreateThreadModal";
import ChannelSettingsModal, {
  ChannelSettingsSection,
} from "@/components/ChannelSettingsModal/ChannelSettingsModal";
import { ForumPostSettingsModal } from "@/components/ChannelSettingsModal";
import ForwardModal from "@/components/ForwardModal";
import PinnedMessagesPopover from "@/components/PinnedMessagesPopover";
import ThreadsPopover from "@/components/ThreadsPopover";
import ThreadPanel from "@/components/ThreadPanel";
import NewThreadPanel from "@/components/NewThreadPanel";
import ThreadIntro from "@/components/ThreadIntro";
import ForumPostIntro from "@/components/ForumPostIntro";
import ForumFollowRow from "@/components/ForumPostIntro/ForumFollowRow";
import MemberListPanel from "@/components/MemberListPanel";
import ForumView from "@/views/ForumView";
import UserPopoutCard from "@/components/UserPopoutCard";
import RoleMembersPopout from "@/components/RoleMembersPopout";
import type { ProfilePopoutUser } from "@/components/MessageItem";
import type { MentionRole } from "@/components/MessageContent";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import ConfirmDangerModal from "@/components/ConfirmDangerModal";
import CreateChannelModal from "@/components/CreateChannelModal";
import {
  applyMuteOption,
  ChannelNotifSettings,
  clearMute,
  formatMuteExpiry,
  MUTE_OPTIONS,
  setNotifLevel,
  useChannelNotifications,
} from "@/lib/channelNotifications";
import styles from "./ServerView.module.css";

interface Props {
  serverId: number;
  channelId: number | null;
  /** When set, the right-side thread panel renders alongside the channel. */
  threadId?: number | null;
  /** When set (deep link `/channels/<g>/<c>/<mid>`), load the feed around this
   *  message and scroll/flash it once it renders (jump-to-message). */
  targetMessageId?: number;
}

/** Build the thread "..." popover for the FULL-VIEW thread header. Discord
 *  shows a *shorter* menu here than the split-view variant — Notification
 *  Settings / Mute Thread / Search / Pins are reached from the header's other
 *  toolbar icons instead, so this menu collapses to:
 *    Leave Thread
 *    Edit Thread · Open in Split View
 *    Close Thread · Lock Thread · Delete Thread
 *    Copy Link
 *  The split-view variant (with the longer list) lives in ThreadPanel. */
function buildThreadMenu(opts: {
  threadChannelId: number;
  serverId: number;
  parentChannelId: number | null;
  router: { push: (href: string) => void };
  onDeleteRequest: () => void;
}): MenuItem[] {
  const { threadChannelId, serverId, parentChannelId, router, onDeleteRequest } = opts;

  const goToParent = () => {
    if (parentChannelId != null) router.push(`/channels/${serverId}/${parentChannelId}`);
    else router.push(`/channels/${serverId}`);
  };
  const threadUrl = `${typeof location !== "undefined" ? location.origin : ""}/channels/${serverId}/${threadChannelId}`;

  return [
    { label: "Leave Thread", onClick: () => goToParent() },
    // — second group —
    { label: "Edit Thread", separator: true, disabled: true, onClick: () => undefined },
    {
      label: "Open in Split View",
      onClick: () => {
        // Discord's split view: parent channel in the main column, thread in
        // the right panel. Falls back to staying on the thread page when we
        // don't know the parent (shouldn't happen in practice).
        if (parentChannelId != null) {
          router.push(`/channels/${serverId}/${parentChannelId}/threads/${threadChannelId}`);
        }
      },
    },
    // — third group: moderation actions —
    { label: "Close Thread", separator: true, disabled: true, onClick: () => undefined },
    { label: "Lock Thread", disabled: true, onClick: () => undefined },
    {
      label: "Delete Thread",
      danger: true,
      // Open the shared ConfirmDangerModal owned by ServerView — actual delete
      // happens on confirm.
      onClick: () => onDeleteRequest(),
    },
    // — fourth group —
    {
      label: "Copy Link",
      separator: true,
      onClick: () => {
        void navigator.clipboard?.writeText(threadUrl);
      },
    },
  ];
}

/** Build the FULL-VIEW header "..." menu for an opened forum POST (a thread
 *  under a forum). Distinct from `buildThreadMenu` (regular text-channel
 *  threads): forum posts get Follow / Edit / Pin / Close / Lock / Delete / Copy.
 *  "Open in Split View" only appears when the user enabled the Appearance
 *  setting (`threads_split_view`). Close/Lock are disabled (no backend yet). */
function buildForumPostMenu(opts: {
  postChannelId: number;
  serverId: number;
  parentChannelId: number | null;
  following: boolean;
  pinned: boolean;
  splitViewEnabled: boolean;
  router: { push: (href: string) => void };
  onToggleFollow: () => void;
  onTogglePin: () => void;
  onEdit: () => void;
  onDeleteRequest: () => void;
}): MenuItem[] {
  const {
    postChannelId,
    serverId,
    parentChannelId,
    following,
    pinned,
    splitViewEnabled,
    router,
    onToggleFollow,
    onTogglePin,
    onEdit,
    onDeleteRequest,
  } = opts;
  const postUrl = `${typeof location !== "undefined" ? location.origin : ""}/channels/${serverId}/${postChannelId}`;

  const items: MenuItem[] = [
    { label: following ? "Unfollow Post" : "Follow Post", onClick: onToggleFollow },
    // — second group —
    { label: "Edit Post", separator: true, onClick: onEdit },
    { label: pinned ? "Unpin Post" : "Pin Post", onClick: onTogglePin },
  ];
  if (splitViewEnabled) {
    items.push({
      label: "Open in Split View",
      onClick: () => {
        if (parentChannelId != null) {
          router.push(`/channels/${serverId}/${parentChannelId}/threads/${postChannelId}`);
        }
      },
    });
  }
  // — third group: moderation —
  items.push(
    { label: "Close Post", separator: true, disabled: true },
    { label: "Lock Post", disabled: true },
    { label: "Delete Post", danger: true, onClick: onDeleteRequest },
    // — fourth group —
    {
      label: "Copy Link",
      separator: true,
      onClick: () => void navigator.clipboard?.writeText(postUrl),
    },
  );
  return items;
}

/** Build the Notification Settings popover for a given channel. The top row
 *  swaps between "Mute Channel ›" (with duration submenu) and "Unmute Channel"
 *  (with a "Muted until …" sublabel) depending on the channel's current
 *  mute state — same as Discord. */
function buildNotifMenu(
  channelId: number,
  settings: ChannelNotifSettings,
): MenuItem[] {
  const { level, muted, muteUntil, muteForever } = settings;
  const muteSublabel = muteForever
    ? "Muted indefinitely"
    : muteUntil
      ? `Muted until ${formatMuteExpiry(muteUntil)}`
      : "Muted";
  const topRow: MenuItem = muted
    ? {
        label: "Unmute Channel",
        sublabel: muteSublabel,
        onClick: () => void clearMute(channelId),
      }
    : {
        label: "Mute Channel",
        submenu: MUTE_OPTIONS.map((opt) => ({
          label: opt.label,
          onClick: () => void applyMuteOption(channelId, opt),
        })),
      };

  return [
    topRow,
    {
      label: "Use Category Default",
      sublabel: "Only @mentions",
      separator: true,
      radio: { selected: level === "category" },
      onClick: () => void setNotifLevel(channelId, "category"),
    },
    {
      label: "All Messages",
      radio: { selected: level === "all" },
      onClick: () => void setNotifLevel(channelId, "all"),
    },
    {
      label: "Only @mentions",
      radio: { selected: level === "mentions" },
      onClick: () => void setNotifLevel(channelId, "mentions"),
    },
    {
      label: "Nothing",
      radio: { selected: level === "nothing" },
      onClick: () => void setNotifLevel(channelId, "nothing"),
    },
  ];
}

const NOTIF_LEVEL_LABEL = {
  category: "Use Category Default",
  all: "All Messages",
  mentions: "Only @mentions",
  nothing: "Nothing",
} as const;

const NOTIF_LEVELS: { label: string; value: keyof typeof NOTIF_LEVEL_LABEL }[] = [
  { label: "Use Category Default", value: "category" },
  { label: "All Messages", value: "all" },
  { label: "Only @mentions", value: "mentions" },
  { label: "Nothing", value: "nothing" },
];

/**
 * Build the channel header's right-click menu. Mirrors Discord's HEADER menu
 * (which differs in order + items from the sidebar channel menu — notably it
 * adds "Create Voice Channel" and leads with "Pin Channel to Top"). Management
 * rows (Add to Favourites, Edit, Duplicate, Create ×2, Delete) are gated behind
 * `canManageChannels`, matching the owner-vs-member variants. "Pin Channel to
 * Top" and "Add to Favourites" are visual-only placeholders for now.
 */
function buildHeaderChannelMenu(opts: {
  channelId: number;
  serverId: number;
  settings: ChannelNotifSettings;
  canManageChannels: boolean;
  newBadge: React.ReactNode;
  onEdit: () => void;
  onCreate: (type: "text" | "voice") => void;
  onDuplicate: () => void;
  onDeleteRequest: () => void;
}): MenuItem[] {
  const {
    channelId,
    serverId,
    settings,
    canManageChannels,
    newBadge,
    onEdit,
    onCreate,
    onDuplicate,
    onDeleteRequest,
  } = opts;
  const { level, muted, muteUntil, muteForever } = settings;
  const channelUrl = `${typeof location !== "undefined" ? location.origin : ""}/channels/${serverId}/${channelId}`;

  const muteRow: MenuItem = muted
    ? {
        label: "Unmute Channel",
        separator: true,
        sublabel: muteForever
          ? "Muted indefinitely"
          : muteUntil
            ? `Muted until ${formatMuteExpiry(muteUntil)}`
            : "Muted",
        onClick: () => void clearMute(channelId),
      }
    : {
        label: "Mute Channel",
        separator: true,
        submenu: MUTE_OPTIONS.map((opt) => ({
          label: opt.label,
          onClick: () => void applyMuteOption(channelId, opt),
        })),
      };

  const items: MenuItem[] = [
    // Visual-only placeholder (Discord parity) — carries the "NEW" badge. Not
    // wired up yet, so it's disabled (cursor: not-allowed).
    { label: "Pin Channel to Top", trailingNode: newBadge, disabled: true },
    muteRow,
  ];

  if (canManageChannels) {
    items.push({
      label: "Add to Favourites",
      separator: true,
      icon: AddToFavouritesIcon,
      // Nitro feature — present for fidelity, intentionally disabled.
      disabled: true,
    });
  }

  items.push({
    label: "Notification Settings",
    separator: true,
    sublabel: muted && muteUntil ? `Muted until ${formatMuteExpiry(muteUntil)}` : NOTIF_LEVEL_LABEL[level],
    submenu: NOTIF_LEVELS.map((lvl) => ({
      label: lvl.label,
      radio: { selected: level === lvl.value },
      onClick: () => void setNotifLevel(channelId, lvl.value),
    })),
  });

  if (canManageChannels) items.push({ label: "Edit Channel", onClick: onEdit });

  // Invite to Channel has no invite-modal flow wired here yet → disabled.
  items.push({ label: "Invite to Channel", separator: true, disabled: true });
  items.push({
    label: "Copy Link",
    onClick: () => void navigator.clipboard?.writeText(channelUrl),
  });

  if (canManageChannels) {
    items.push({ label: "Duplicate Channel", onClick: onDuplicate });
    items.push({ label: "Create Text Channel", onClick: () => onCreate("text") });
    items.push({ label: "Create Voice Channel", onClick: () => onCreate("voice") });
    items.push({ label: "Delete Channel", danger: true, onClick: onDeleteRequest });
  }

  return items;
}

/** Forum-post variant of the bell menu: Follow/Unfollow · Mute Post › ·
 *  All Messages / Only @mentions / Nothing (radio). No "Use Category Default"
 *  row — a post's notifications are independent of the parent forum. */
function buildForumPostNotifMenu(
  postChannelId: number,
  settings: ChannelNotifSettings,
  following: boolean,
  onToggleFollow: () => void,
): MenuItem[] {
  const { level, muted, muteUntil, muteForever } = settings;
  const muteSublabel = muteForever
    ? "Muted indefinitely"
    : muteUntil
      ? `Muted until ${formatMuteExpiry(muteUntil)}`
      : "Muted";
  const muteRow: MenuItem = muted
    ? {
        label: "Unmute Post",
        sublabel: muteSublabel,
        onClick: () => void clearMute(postChannelId),
      }
    : {
        label: "Mute Post",
        submenu: MUTE_OPTIONS.map((opt) => ({
          label: opt.label,
          onClick: () => void applyMuteOption(postChannelId, opt),
        })),
      };

  return [
    { label: following ? "Unfollow Post" : "Follow Post", onClick: onToggleFollow },
    muteRow,
    {
      label: "All Messages",
      separator: true,
      radio: { selected: level === "all" },
      onClick: () => void setNotifLevel(postChannelId, "all"),
    },
    {
      label: "Only @mentions",
      radio: { selected: level === "mentions" },
      onClick: () => void setNotifLevel(postChannelId, "mentions"),
    },
    {
      label: "Nothing",
      radio: { selected: level === "nothing" },
      onClick: () => void setNotifLevel(postChannelId, "nothing"),
    },
  ];
}

interface Me {
  user_id: number;
}

export default function ServerView({
  serverId,
  channelId,
  threadId = null,
  targetMessageId,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Sidebar "Open Chat" on a voice row navigates here with `?chat=1` to open
  // the voice text-chat panel immediately.
  const wantsVoiceChat = searchParams.get("chat") === "1";
  const { data: channels } = useSWR<Channel[]>(GUILD_ENDPOINTS.channels(serverId), fetcher);
  const { data: guild, error: guildError } = useSWR<Guild>(GUILD_ENDPOINTS.detail(serverId), fetcher);
  const { data: me } = useSWR<Me>(USER_ENDPOINTS.me, fetcher);

  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [forwardTarget, setForwardTarget] = useState<Message | null>(null);
  const [pollChannel, setPollChannel] = useState<number | null>(null);
  const [threadStarter, setThreadStarter] = useState<{ id: number | null; channelId: number } | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinBtnEl, setPinBtnEl] = useState<HTMLButtonElement | null>(null);
  const [threadsOpen, setThreadsOpen] = useState(false);
  // Search state. `null` = no active search; results pane is hidden. When
  // the user submits, this becomes the SearchFilters and the pane mounts.
  const [searchFilters, setSearchFilters] = useState<SearchFilters | null>(null);
  // Multi-select "Filters" modal — opened from both the search dropdown's
  // "More filters" row and the results pane's Filters button.
  const [filtersModalOpen, setFiltersModalOpen] = useState(false);
  const [notifMenu, setNotifMenu] = useState<{ x: number; y: number } | null>(null);
  const [threadMenu, setThreadMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false);
  // Channel-name right-click menu (top bar). Distinct from the sidebar channel
  // menu — Discord's header variant has its own order + "Create Voice Channel".
  const [channelHeaderMenu, setChannelHeaderMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState(false);
  // Create/Duplicate channel modal target (opened from the header menu).
  const [createChannelTarget, setCreateChannelTarget] = useState<{
    categoryId: number | null;
    categoryName?: string;
    duplicateOf?: { name: string; type: "text" | "voice" | "forum" };
    initialType?: "text" | "voice" | "forum";
  } | null>(null);
  const { has: hasPermission } = useGuildPermissions(serverId);
  const canManageChannels = hasPermission("manage_channels");
  // "Edit Post" settings modal (forum-post header menu).
  const [editPostOpen, setEditPostOpen] = useState(false);
  // Bumped by the forum header info ("i") icon to (re)open the Get Started panel.
  const [getStartedSignal, setGetStartedSignal] = useState(0);
  const notifSettings = useChannelNotifications(channelId ?? 0);
  const { settings } = useUserSettings();
  const { has: hasGuildPermission } = useGuildPermissions(serverId);
  const canManageForum = hasGuildPermission("manage_channels");
  const { mutate: mutateSWR } = useSWRConfig();
  // Right-side Members panel — closed by default and reset to closed on every
  // channel change (see the channel-reset effect below); the toggle in the
  // header opens it for the current channel only.
  const [membersOpen, setMembersOpen] = useState(false);
  // Voice channel's text-chat side panel — CLOSED by default (Discord shows the
  // voice stage full-width); opened via the header chat toggle / sidebar "Open
  // Chat" icon, closed via the panel X.
  const [voiceChatOpen, setVoiceChatOpen] = useState(false);
  // Channel settings opened from the welcome buttons ("Edit Channel" → overview,
  // "Add members or roles" → permissions). Null when closed.
  const [channelSettings, setChannelSettings] = useState<ChannelSettingsSection | null>(null);
  const [profilePopout, setProfilePopout] = useState<{
    rect: DOMRect;
    user: ProfilePopoutUser;
    guildId?: number;
  } | null>(null);
  const openProfilePopout = React.useCallback(
    (rect: DOMRect, user: ProfilePopoutUser, gid?: number) =>
      // Toggle: clicking the already-open member closes the card; a different
      // member swaps to it.
      setProfilePopout((prev) =>
        prev && prev.user.user_id === user.user_id
          ? null
          : { rect, user, guildId: gid ?? serverId },
      ),
    [serverId],
  );
  // Role-members popout, opened by clicking an @role mention pill.
  const [rolePopout, setRolePopout] = useState<{
    rect: DOMRect;
    role: MentionRole;
  } | null>(null);
  const openRolePopout = React.useCallback(
    (rect: DOMRect, role: MentionRole) => setRolePopout({ rect, role }),
    [],
  );
  // First selectable text-like channel (by position), used for auto-selection.
  const firstTextChannel = useMemo(
    () =>
      [...(channels ?? [])]
        .sort((a, b) => a.position - b.position)
        .find((c) => !VOICE_TYPES.has(c.type) && c.parent_channel_id == null),
    [channels],
  );

  useEffect(() => {
    if (channelId === null && firstTextChannel) {
      router.replace(`/channels/${serverId}/${firstTextChannel.channel_id}`);
    }
  }, [channelId, firstTextChannel, serverId, router]);

  // Stale / inaccessible server (e.g. a bookmarked `/channels/<id>/<id>` for a
  // guild the current user isn't in) → fall back to the Friends home, matching
  // Discord redirecting an unknown channel route to `/channels/@me`.
  useEffect(() => {
    const status = (guildError as { status?: number } | undefined)?.status;
    if (status === 404 || status === 403) {
      router.replace("/channels/@me");
    }
  }, [guildError, router]);

  // Reset transient channel state when switching channels.
  useEffect(() => {
    setReplyTarget(null);
    setPinsOpen(false);
    setThreadsOpen(false);
    // Member list collapses on channel change — the user re-opens it per
    // channel via the header toggle.
    setMembersOpen(false);
    // Default closed; open immediately when arriving via the sidebar's
    // "Open Chat" voice affordance (`?chat=1`).
    setVoiceChatOpen(wantsVoiceChat);
  }, [channelId, wantsVoiceChat]);

  // Clear any open profile popout when the route context changes, so a stale
  // anchored card doesn't linger into a new channel / server / thread.
  useEffect(() => {
    setProfilePopout(null);
  }, [serverId, channelId, threadId]);

  const activeChannel = useMemo(
    () => (channels ?? []).find((c) => c.channel_id === channelId) ?? null,
    [channels, channelId],
  );
  const threadChannel = useMemo(
    () => (threadId ? (channels ?? []).find((c) => c.channel_id === threadId) ?? null : null),
    [channels, threadId],
  );
  // When viewing a thread full-page, the breadcrumb + Threads list use its parent.
  const isThread = activeChannel?.parent_channel_id != null;
  const parentChannel = useMemo(
    () =>
      isThread
        ? (channels ?? []).find((c) => c.channel_id === activeChannel?.parent_channel_id) ?? null
        : null,
    [channels, isThread, activeChannel],
  );

  const name = activeChannel?.name ?? "";
  const isVoice = activeChannel ? VOICE_TYPES.has(activeChannel.type) : false;
  const isForum = activeChannel ? FORUM_TYPES.has(activeChannel.type) : false;
  // A forum *post* is a thread whose parent is a forum/media channel — it gets
  // the forum-style intro (bubble icon + big title + Follow/Copy-Link row)
  // instead of the generic "Started by X" thread intro.
  const isForumPost =
    isThread && parentChannel != null && FORUM_TYPES.has(parentChannel.type);
  const { data: forumPostSummary } = useSWR<ThreadSummary>(
    isForumPost && activeChannel
      ? THREAD_ENDPOINTS.detail(activeChannel.channel_id)
      : null,
    fetcher,
  );
  const isPrivate = activeChannel?.is_private ?? false;
  const isPrivateThread = activeChannel?.type === "private_thread";
  const ChannelIcon = isForum ? ForumIcon : isVoice ? VolumeIcon : HashtagIcon;
  // Voice channels render the voice "stage" in the main column; their text chat
  // lives in a side panel (see below), not the inline feed+composer.
  const canChat = activeChannel !== null && !isForum && !isVoice;
  // The channel whose threads the popover lists (a thread's parent, else self).
  const threadsListChannelId = isThread
    ? parentChannel?.channel_id ?? null
    : activeChannel?.channel_id ?? null;

  const threadPanel =
    threadStarter && threadStarter.id === null && me ? (
      <NewThreadPanel
        channelId={threadStarter.channelId}
        serverId={serverId}
        onClose={() => setThreadStarter(null)}
      />
    ) : threadChannel && me ? (
      <ThreadPanel
        threadChannelId={threadChannel.channel_id}
        threadName={threadChannel.name ?? "Thread"}
        serverId={serverId}
        me={me.user_id}
        onClose={() => router.push(`/channels/${serverId}/${channelId}`)}
        onForward={setForwardTarget}
        onCreatePoll={(cid) => setPollChannel(cid)}
        onOpenSearch={() => {
          // Pre-seed an in:<thread> search and surface the results pane.
          setSearchFilters({
            ...EMPTY_FILTERS,
            channelIds: [threadChannel.channel_id],
          });
        }}
        onOpenPins={() => setPinsOpen(true)}
      />
    ) : null;

  return (
    <div className={styles.root}>
      <section className={`${styles.main} ${isVoice ? styles.mainVoice : ""}`}>
      <header className={`${styles.header} ${isVoice ? styles.headerVoice : ""}`}>
        <div className={styles.headerTitle}>
          {isThread ? (
            <>
              <button
                type="button"
                className={styles.crumbParent}
                aria-label={`Go to #${parentChannel?.name ?? "parent channel"}`}
                onClick={() =>
                  parentChannel &&
                  router.push(`/channels/${serverId}/${parentChannel.channel_id}`)
                }
              >
                <HashtagIcon width={24} height={24} className={styles.headerHash} />
                <span className={styles.headerName}>{parentChannel?.name ?? ""}</span>
              </button>
              <ChevronRightIcon width={16} height={16} className={styles.crumbSep} />
              <span className={styles.crumbThread}>
                <span className={styles.headerIconWrap}>
                  <ThreadsIcon width={20} height={20} className={styles.headerHash} />
                  {isPrivateThread ? (
                    <ChannelLockBadgeIcon width={10} height={10} className={styles.headerLockBadge} />
                  ) : null}
                </span>
                <span className={styles.headerName}>{name}</span>
              </span>
            </>
          ) : (
            <div
              className={styles.headerTitleTarget}
              onContextMenu={(e) => {
                if (!activeChannel) return;
                e.preventDefault();
                setChannelHeaderMenu({ x: e.clientX, y: e.clientY });
              }}
            >
              <span className={styles.headerIconWrap}>
                <ChannelIcon width={24} height={24} className={styles.headerHash} />
                {isPrivate ? (
                  <ChannelLockBadgeIcon width={11} height={11} className={styles.headerLockBadge} />
                ) : null}
              </span>
              <span className={styles.headerName}>{name || " "}</span>
            </div>
          )}
        </div>
        <div className={styles.headerActions}>
          {isVoice ? (
            /* Voice channel header is minimal — only a chat toggle (Discord
               hides Threads / Notif / Pins / Members / Search on the stage).
               When the chat panel is open, the toggle disappears from the main
               header — the panel's own X closes it (Discord parity). */
            !voiceChatOpen ? (
              <button
                className={styles.headerIcon}
                aria-label="Show Chat"
                aria-pressed={false}
                onClick={() => setVoiceChatOpen(true)}
              >
                <ChatIcon width={24} height={24} />
              </button>
            ) : null
          ) : (
            <>
              {/* Forum + moderator only: re-open the "Get Started" onboarding panel. */}
              {isForum && canManageForum && (
                <button
                  className={styles.headerIcon}
                  aria-label="Get Started"
                  onClick={() => setGetStartedSignal((n) => n + 1)}
                >
                  <InfoIcon width={24} height={24} />
                </button>
              )}
              {/* Threads doesn't apply on a forum's post list OR inside a forum
                  post — Discord's forum surfaces omit it there. */}
              {!isForum && !isForumPost && (
                <button
                  className={styles.headerIcon}
                  aria-label="Threads"
                  onClick={() => setThreadsOpen((v) => !v)}
                >
                  <ThreadsIcon width={24} height={24} />
                </button>
              )}
              <button
                className={styles.headerIcon}
                aria-label="Notification Settings"
                onClick={(e) => {
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  setNotifMenu({ x: r.right - 189, y: r.bottom + 8 });
                }}
              >
                <NotificationSettingsIcon width={24} height={24} />
              </button>
              {!isForum && (
                <button
                  ref={setPinBtnEl}
                  className={styles.headerIcon}
                  aria-label="Pinned Messages"
                  onClick={() => setPinsOpen((v) => !v)}
                >
                  <PinIcon width={24} height={24} />
                </button>
              )}
              <button
                className={`${styles.headerIcon} ${membersOpen ? styles.headerIconActive : ""}`}
                aria-label={membersOpen ? "Hide Member List" : "Show Member List"}
                aria-pressed={membersOpen}
                onClick={() => setMembersOpen((v) => !v)}
              >
                <MembersIcon width={24} height={24} />
              </button>
              {/* Thread-only "..." (Thread Actions) menu — shown when viewing a
                  thread full-page. Same icon set as Discord's TOON: Leave, Edit,
                  Open in Split View, Close, Lock, Delete, Copy Link. */}
              {isThread && (
                <button
                  className={styles.headerIcon}
                  aria-label="Thread Actions"
                  onClick={(e) => {
                    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    setThreadMenu({ x: r.right - 188, y: r.bottom + 8 });
                  }}
                >
                  <MoreIcon width={24} height={24} />
                </button>
              )}
              <MessageSearchBar
                guildId={serverId}
                channelId={threadId ?? channelId}
                guildName={guild?.name ?? ""}
                hasActiveSearch={searchFilters !== null}
                onSubmit={(f) => setSearchFilters(f)}
                onClear={() => setSearchFilters(null)}
                onOpenFilters={() => setFiltersModalOpen(true)}
              />
            </>
          )}
        </div>
      </header>

      <div className={styles.workspace}>
        <div className={styles.content}>{/* main column: feed + composer */}
          {isForum && activeChannel ? (
            <ForumView
              channelId={activeChannel.channel_id}
              channelName={name}
              serverId={serverId}
              openGetStartedSignal={getStartedSignal}
            />
          ) : isVoice && activeChannel ? (
            <VoiceChannelStage channelName={name} />
          ) : canChat && me ? (
            <>
              <MessageList
                channelId={activeChannel.channel_id}
                serverId={serverId}
                me={me.user_id}
                channelName={name}
                targetMessageId={targetMessageId}
                isPrivate={isPrivate}
                channelOverwrites={activeChannel.permission_overwrites}
                onEditChannel={() => setChannelSettings("overview")}
                onAddMembers={() => setChannelSettings("permissions")}
                onReply={setReplyTarget}
                onForward={setForwardTarget}
                onCreateThread={(id) => setThreadStarter({ id, channelId: activeChannel.channel_id })}
                onShowThreads={() => setThreadsOpen(true)}
                onOpenProfile={openProfilePopout}
                onOpenRole={openRolePopout}
                intro={
                  isForumPost ? (
                    <ForumPostIntro name={name} />
                  ) : isThread ? (
                    <ThreadIntro threadChannelId={activeChannel.channel_id} name={name} />
                  ) : undefined
                }
                opOwnerId={isForumPost ? forumPostSummary?.owner_id : undefined}
                afterFirstMessage={
                  isForumPost ? (
                    <ForumFollowRow
                      postChannelId={activeChannel.channel_id}
                      following={forumPostSummary?.following ?? false}
                    />
                  ) : undefined
                }
              />
              <MessageComposer
                channelId={activeChannel.channel_id}
                channelName={name}
                serverId={serverId}
                replyTarget={replyTarget}
                onClearReply={() => setReplyTarget(null)}
                onCreatePoll={() => setPollChannel(activeChannel.channel_id)}
                onCreateThread={(id) => setThreadStarter({ id, channelId: activeChannel.channel_id })}
                isThread={isThread}
              />
            </>
          ) : (
            <div className={styles.messages} />
          )}
        </div>
        {/* Search results pane — slides in between the feed and the
            member list when a search is active. Matches Discord's 419px
            right-of-feed pane. */}
        {searchFilters !== null && (
          <SearchResultsPane
            guildId={serverId}
            channels={channels}
            filters={searchFilters}
            onClose={() => setSearchFilters(null)}
            onChangeFilters={(next) => setSearchFilters(next)}
            onOpenFilters={() => setFiltersModalOpen(true)}
          />
        )}
        {/* Discord renders the guild member list in thread views too —
            sibling to the channel feed, not the thread panel. Scope the roster
            to the active channel so members who can't view it don't appear
            (threads resolve to their parent channel's visibility backend-side). */}
        {membersOpen && (
          <MemberListPanel
            serverId={serverId}
            channelId={channelId}
            onOpenProfile={openProfilePopout}
          />
        )}
      </div>

      {threadsOpen && threadsListChannelId !== null && (
        <ThreadsPopover
          channelId={threadsListChannelId}
          serverId={serverId}
          onClose={() => setThreadsOpen(false)}
          onCreate={() => setThreadStarter({ id: null, channelId: threadsListChannelId })}
        />
      )}
      {pinsOpen && activeChannel && (
        <PinnedMessagesPopover
          channelId={activeChannel.channel_id}
          onClose={() => setPinsOpen(false)}
          anchorEl={pinBtnEl}
        />
      )}
      {pollChannel !== null && (
        <CreatePollModal isOpen channelId={pollChannel} onClose={() => setPollChannel(null)} />
      )}
      {activeChannel && channelSettings !== null && (
        <ChannelSettingsModal
          channelId={activeChannel.channel_id}
          serverId={serverId}
          isOpen
          initialSection={channelSettings}
          onClose={() => setChannelSettings(null)}
        />
      )}
      {/* Anchored creation (from a message's context menu) keeps the quick modal;
          no-anchor creation uses the NewThreadPanel above. */}
      {threadStarter && threadStarter.id !== null && (
        <CreateThreadModal
          channelId={threadStarter.channelId}
          serverId={serverId}
          starterMessageId={threadStarter.id}
          onClose={() => setThreadStarter(null)}
        />
      )}
      {forwardTarget && (
        <ForwardModal
          message={forwardTarget}
          onClose={() => setForwardTarget(null)}
        />
      )}
      {notifMenu && channelId !== null && (
        <ContextMenu
          x={notifMenu.x}
          y={notifMenu.y}
          minWidth={189}
          onClose={() => setNotifMenu(null)}
          items={
            isForumPost
              ? buildForumPostNotifMenu(
                  channelId,
                  notifSettings,
                  Boolean(forumPostSummary?.following),
                  () => {
                    const isFollowing = Boolean(forumPostSummary?.following);
                    void mutationFetcher(THREAD_ENDPOINTS.follow(channelId), {
                      method: isFollowing ? "DELETE" : "PUT",
                    }).then(() => mutateSWR(THREAD_ENDPOINTS.detail(channelId)));
                  },
                )
              : buildNotifMenu(channelId, notifSettings)
          }
        />
      )}
      {channelHeaderMenu && activeChannel && channelId !== null && (
        <ContextMenu
          x={channelHeaderMenu.x}
          y={channelHeaderMenu.y}
          minWidth={220}
          onClose={() => setChannelHeaderMenu(null)}
          items={buildHeaderChannelMenu({
            channelId,
            serverId,
            settings: notifSettings,
            canManageChannels,
            newBadge: <span className={styles.newBadge}>NEW</span>,
            onEdit: () => {
              setChannelSettings("overview");
              setChannelHeaderMenu(null);
            },
            onCreate: (type) => {
              setCreateChannelTarget({
                categoryId: activeChannel.category_id,
                initialType: type,
              });
              setChannelHeaderMenu(null);
            },
            onDuplicate: () => {
              const dupType: "text" | "voice" | "forum" = VOICE_TYPES.has(activeChannel.type)
                ? "voice"
                : FORUM_TYPES.has(activeChannel.type)
                  ? "forum"
                  : "text";
              setCreateChannelTarget({
                categoryId: activeChannel.category_id,
                duplicateOf: { name: activeChannel.name ?? "", type: dupType },
              });
              setChannelHeaderMenu(null);
            },
            onDeleteRequest: () => {
              setChannelHeaderMenu(null);
              setConfirmDeleteChannel(true);
            },
          })}
        />
      )}
      {createChannelTarget && (
        <CreateChannelModal
          isOpen
          serverId={serverId}
          categoryId={createChannelTarget.categoryId}
          categoryName={createChannelTarget.categoryName}
          duplicateOf={createChannelTarget.duplicateOf}
          initialType={createChannelTarget.initialType}
          onClose={() => setCreateChannelTarget(null)}
        />
      )}
      {activeChannel && !isThread && (
        <ConfirmDangerModal
          isOpen={confirmDeleteChannel}
          onClose={() => setConfirmDeleteChannel(false)}
          onConfirm={async () => {
            try {
              await mutationFetcher(CHANNEL_ENDPOINTS.delete(activeChannel.channel_id), {
                method: "DELETE",
              });
              await mutateSWR(GUILD_ENDPOINTS.channels(serverId));
              setConfirmDeleteChannel(false);
              router.push(`/channels/${serverId}`);
            } catch {
              setConfirmDeleteChannel(true);
            }
          }}
          title={`Delete Channel`}
          body={
            <>
              Are you sure you want to delete <strong>#{name}</strong>? This cannot be undone.
            </>
          }
          cancelLabel="Cancel"
          dangerLabel="Delete Channel"
          width={400}
        />
      )}
      {threadMenu && activeChannel && (
        <ContextMenu
          x={threadMenu.x}
          y={threadMenu.y}
          minWidth={188}
          onClose={() => setThreadMenu(null)}
          items={
            isForumPost
              ? buildForumPostMenu({
                  postChannelId: activeChannel.channel_id,
                  serverId,
                  parentChannelId: parentChannel?.channel_id ?? null,
                  following: Boolean(forumPostSummary?.following),
                  pinned: Boolean((activeChannel.flags ?? 0) & CHANNEL_FLAG_PINNED),
                  splitViewEnabled: settings.threads_split_view === 1,
                  router,
                  onToggleFollow: () => {
                    const isFollowing = Boolean(forumPostSummary?.following);
                    void mutationFetcher(
                      THREAD_ENDPOINTS.follow(activeChannel.channel_id),
                      { method: isFollowing ? "DELETE" : "PUT" },
                    ).then(() =>
                      mutateSWR(THREAD_ENDPOINTS.detail(activeChannel.channel_id)),
                    );
                  },
                  onTogglePin: () => {
                    const current = activeChannel.flags ?? 0;
                    const pinned = Boolean(current & CHANNEL_FLAG_PINNED);
                    const nextFlags = pinned
                      ? current & ~CHANNEL_FLAG_PINNED
                      : current | CHANNEL_FLAG_PINNED;
                    void mutationFetcher(
                      CHANNEL_ENDPOINTS.update(activeChannel.channel_id),
                      { method: "PATCH", body: { flags: nextFlags } },
                    ).then(() =>
                      Promise.all([
                        mutateSWR(GUILD_ENDPOINTS.channels(serverId)),
                        parentChannel
                          ? mutateSWR(FORUM_ENDPOINTS.posts(parentChannel.channel_id))
                          : Promise.resolve(),
                      ]),
                    );
                  },
                  onEdit: () => {
                    setThreadMenu(null);
                    setEditPostOpen(true);
                  },
                  onDeleteRequest: () => {
                    setThreadMenu(null);
                    setConfirmDeleteThread(true);
                  },
                })
              : buildThreadMenu({
                  threadChannelId: activeChannel.channel_id,
                  serverId,
                  parentChannelId: parentChannel?.channel_id ?? null,
                  router,
                  onDeleteRequest: () => {
                    setThreadMenu(null);
                    setConfirmDeleteThread(true);
                  },
                })
          }
        />
      )}
      {editPostOpen && activeChannel && parentChannel && (
        <ForumPostSettingsModal
          channelId={activeChannel.channel_id}
          forumChannelId={parentChannel.channel_id}
          serverId={serverId}
          isOpen
          onClose={() => setEditPostOpen(false)}
          onDeleted={() => router.push(`/channels/${serverId}/${parentChannel.channel_id}`)}
        />
      )}
      {activeChannel && isThread && (
        <ConfirmDangerModal
          isOpen={confirmDeleteThread}
          onClose={() => setConfirmDeleteThread(false)}
          onConfirm={async () => {
            // Try/catch so a network failure doesn't silently dismiss the
            // modal as if the delete succeeded. On success, close the modal
            // and navigate to the parent; on failure, leave the modal open
            // so the user sees the delete didn't go through and can retry.
            try {
              await mutationFetcher(CHANNEL_ENDPOINTS.delete(activeChannel.channel_id), {
                method: "DELETE",
              });
              await mutateSWR(GUILD_ENDPOINTS.channels(serverId));
              setConfirmDeleteThread(false);
              if (parentChannel) router.push(`/channels/${serverId}/${parentChannel.channel_id}`);
              else router.push(`/channels/${serverId}`);
            } catch {
              // Re-surface the confirm modal so the failure is visible.
              setConfirmDeleteThread(true);
            }
          }}
          title="Delete Thread"
          body={
            <>
              Are you sure you want to delete <strong>&quot;{name}&quot;</strong>? This cannot be
              undone.
            </>
          }
          cancelLabel="Cancel"
          dangerLabel="Delete Thread"
          width={400}
        />
      )}
      </section>

      {/* Thread opens as its own column to the right (own header at the top),
          shifting the channel left — mirrors Discord's split layout. */}
      {threadPanel}

      {/* Voice channel's text chat — its OWN full-height column beside the voice
          stage (Discord parity), so its header aligns with the voice header. */}
      {isVoice && voiceChatOpen && activeChannel && me && (
        <aside className={styles.voiceChatPanel} aria-label={`Text chat for voice channel ${name}`}>
          <header className={styles.voiceChatHeader}>
            <ChatIcon width={20} height={20} className={styles.voiceChatHeaderIcon} />
            <span className={styles.voiceChatHeaderName}>{name}</span>
            <button
              type="button"
              className={styles.voiceChatClose}
              aria-label="Close chat"
              onClick={() => setVoiceChatOpen(false)}
            >
              <CloseIcon width={20} height={20} />
            </button>
          </header>
          <MessageList
            channelId={activeChannel.channel_id}
            serverId={serverId}
            me={me.user_id}
            channelName={name}
            onReply={setReplyTarget}
            onForward={setForwardTarget}
            onCreateThread={(id) => setThreadStarter({ id, channelId: activeChannel.channel_id })}
            onShowThreads={() => setThreadsOpen(true)}
            onOpenProfile={openProfilePopout}
            onOpenRole={openRolePopout}
          />
          <MessageComposer
            channelId={activeChannel.channel_id}
            channelName={name}
            serverId={serverId}
            replyTarget={replyTarget}
            onClearReply={() => setReplyTarget(null)}
            onCreatePoll={() => setPollChannel(activeChannel.channel_id)}
            onCreateThread={(id) => setThreadStarter({ id, channelId: activeChannel.channel_id })}
            hideRichActions
          />
        </aside>
      )}

      {/* Multi-select "Filters" modal — shared between the dropdown's
          "More filters" row and the results-pane Filters button. */}
      <SearchFiltersModal
        isOpen={filtersModalOpen}
        guildId={serverId}
        initial={searchFilters ?? EMPTY_FILTERS}
        onClose={() => setFiltersModalOpen(false)}
        onApply={(f) => {
          setSearchFilters(f);
          setFiltersModalOpen(false);
        }}
      />

      {profilePopout && (
        <UserPopoutCard
          anchorRect={profilePopout.rect}
          user={profilePopout.user}
          guildId={profilePopout.guildId}
          onClose={() => setProfilePopout(null)}
        />
      )}

      {rolePopout && rolePopout.role.role_id !== undefined && (
        <RoleMembersPopout
          serverId={serverId}
          roleId={rolePopout.role.role_id}
          roleName={rolePopout.role.name}
          roleColor={rolePopout.role.color}
          anchorRect={rolePopout.rect}
          onMemberClick={openProfilePopout}
          onClose={() => setRolePopout(null)}
        />
      )}
    </div>
  );
}
