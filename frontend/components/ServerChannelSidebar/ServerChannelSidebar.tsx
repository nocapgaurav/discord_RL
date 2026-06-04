"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, CHANNEL_ENDPOINTS } from "@/api/endpoints";
import {
  Category,
  Channel,
  Guild,
  VOICE_TYPES,
  FORUM_TYPES,
} from "@/lib/discord";
import { channelIcon } from "@/lib/channelIcon";
import {
  ChevronDownIcon,
  PlusIcon,
  NsfwBadgeIcon,
  ChannelLockBadgeIcon,
  CalendarIcon,
  BoostIcon,
  InvitePersonIcon,
  SettingsIcon,
  ChannelsRolesIcon,
  ChatIcon,
} from "@/components/icons";
import Tooltip from "@/components/common/Tooltip";
import ServerActionsMenu from "@/components/ServerActionsMenu";
import GuildContextMenu from "@/components/ServerRail/GuildContextMenu";
import ServerInviteModal from "@/components/ServerInviteModal";
import ServerSettingsModal from "@/components/ServerSettingsModal";
import CreateChannelModal from "@/components/CreateChannelModal";
import CreateCategoryModal from "@/components/CreateCategoryModal";
import ChannelSettingsModal from "@/components/ChannelSettingsModal";
import CategorySettingsModal from "@/components/CategorySettingsModal";
import ActiveThreadsHoverCard from "@/components/ActiveThreadsHoverCard";
import ActiveThreadsModal from "@/components/ActiveThreadsModal";
import { isUnread, useReadState } from "@/lib/unread";
import { useManualUnreadSet } from "@/lib/manualUnread";
import { useGuildNotifications, setHideMutedChannels } from "@/lib/guildNotifications";
import { useGuildPermissions } from "@/lib/usePermissions";
import { useDelayedUnmount } from "@/lib/useDelayedUnmount";
import { useResizableWidth } from "@/lib/useResizableWidth";
import ResizeHandle from "@/components/common/ResizeHandle";
import ContextMenu, { MenuItem } from "./ContextMenu";
import ChannelContextMenu from "./ChannelContextMenu";
import ForumPostContextMenu from "./ForumPostContextMenu";
import { ForumPostSettingsModal } from "@/components/ChannelSettingsModal";
import {
  categoryReorderDiff,
  channelReorderDiff,
  moveCategory,
  moveChannel,
} from "./reorder";
import styles from "./ServerChannelSidebar.module.css";

interface Props {
  serverId: number;
  activeChannelId: number | null;
}

type Menu = { x: number; y: number; items: MenuItem[] } | null;
type ChannelMenu = { x: number; y: number; channel: Channel } | null;
type ChannelTarget = {
  categoryId: number | null;
  categoryName?: string;
  /** When set, the create modal opens in "Duplicate Channel" mode prefilled
   *  with this source channel's name + type. */
  duplicateOf?: { name: string; type: "text" | "voice" | "forum" };
};

export default function ServerChannelSidebar({
  serverId,
  activeChannelId,
}: Props) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { byChannel: readStateByChannel, ack } = useReadState();
  // Channels the user manually "Mark[ed] Unread" — these keep their white dot
  // even while active (overriding the usual `!active` hide) until the user
  // navigates away (the manual flag clears on the next channel switch).
  const manualUnreadSet = useManualUnreadSet();
  // Guild-level "Hide Muted Channels" toggle (from the server right-click menu).
  const { hideMutedChannels } = useGuildNotifications(serverId);
  // Drag-to-resize the channel column (persisted). Bounds mirror Discord.
  const { width, isResizing, handleProps } = useResizableWidth({
    storageKey: "rl:channel-sidebar-width",
    defaultWidth: 240,
    minWidth: 240,
    maxWidth: 400,
  });
  // Effective server-level permissions for the current user — gate the
  // create / edit / invite affordances below (owner & admin always pass).
  const { has: hasPermission } = useGuildPermissions(serverId);
  const canManageChannels = hasPermission("manage_channels");
  const canInvite = hasPermission("create_invite");
  // "Active Threads" (server-name dropdown) is gated on Manage Threads — owners
  // and admins pass via has()'s short-circuit. Members without it never see the row.
  const canManageThreads = hasPermission("manage_threads");
  // "Server Settings" is visible if the user can reach ANY settings section.
  // Owner/admin short-circuit to true inside has() for each key.
  const canOpenSettings =
    hasPermission("manage_server") ||
    hasPermission("manage_roles") ||
    hasPermission("kick_members") ||
    hasPermission("ban_members") ||
    hasPermission("manage_nicknames") ||
    hasPermission("manage_expressions") ||
    hasPermission("view_audit_log");
  const [menuOpen, setMenuOpen] = useState(false);
  // Keep the menu mounted for the exit animation after it's toggled closed.
  const menuMounted = useDelayedUnmount(menuOpen, 150);
  const serverNameBtnRef = useRef<HTMLButtonElement>(null);
  // Right-clicking the server header opens the same guild context menu as the
  // rail icon (Mark As Read / Mute / Notification Settings / Server Settings …).
  const [guildMenu, setGuildMenu] = useState<{ x: number; y: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  // When set, the invite modal targets this specific channel (its landing
  // channel); null = server-level invite (header button, picks the default).
  const [inviteChannelId, setInviteChannelId] = useState<number | null>(null);
  // Section the Settings overlay opens at (e.g. dropdown → Privacy / Edit
  // Profile opens "server-profile"). undefined = the modal's default section.
  const [settingsSection, setSettingsSection] = useState<string | undefined>(undefined);
  // "All Active Threads" modal (server-name dropdown → Active Threads).
  const [activeThreadsOpen, setActiveThreadsOpen] = useState(false);
  // User right-click "Open in Mod View" deep-links here: open Server Settings →
  // Members with the Mod View panel pre-opened for this member.
  const [modViewUserId, setModViewUserId] = useState<number | null>(null);
  // Close the Settings overlay on any route change (e.g. Mod View → Jump
  // navigates to a channel/message). Opening Settings never changes the path,
  // so this only fires on real navigations.
  const pathname = usePathname();
  useEffect(() => {
    setSettingsOpen(false);
  }, [pathname]);

  // User right-click "Open in Mod View" (chat / member list) dispatches
  // `discord:open-mod-view` { serverId, userId }. Open Settings → Members deep-
  // linked to that member (the panel reuses MembersSection's full moderation
  // wiring). Only the sidebar for the matching server reacts.
  // TODO: replace this with a standalone right-side Mod View overlay opened in
  // place (over chat / the member list), matching Discord — instead of routing
  // through Server Settings. Tracked as the "same page overlay" follow-up.
  useEffect(() => {
    const onOpenModView = (e: Event) => {
      const detail = (e as CustomEvent<{ serverId: number; userId: number }>).detail;
      if (!detail || detail.serverId !== serverId) return;
      setModViewUserId(detail.userId);
      setSettingsSection("members");
      setSettingsOpen(true);
    };
    window.addEventListener("discord:open-mod-view", onOpenModView);
    return () => window.removeEventListener("discord:open-mod-view", onOpenModView);
  }, [serverId]);

  const { data: guild } = useSWR<Guild>(GUILD_ENDPOINTS.detail(serverId), fetcher);
  const { data: categories } = useSWR<Category[]>(
    GUILD_ENDPOINTS.categories(serverId),
    fetcher,
  );
  const { data: channels } = useSWR<Channel[]>(
    GUILD_ENDPOINTS.channels(serverId),
    fetcher,
  );

  const [createChannelTarget, setCreateChannelTarget] = useState<ChannelTarget | null>(
    null,
  );
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [settingsChannelId, setSettingsChannelId] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [editCategory, setEditCategory] = useState<Category | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [channelMenu, setChannelMenu] = useState<ChannelMenu>(null);
  // Forum-post right-click menu (sidebar post rows) + the "Edit Post" modal it
  // can open. `forumChannelId` is the post's parent forum (for feed refresh).
  const [postMenu, setPostMenu] = useState<{
    x: number;
    y: number;
    channelId: number;
    forumChannelId: number;
  } | null>(null);
  const [editPost, setEditPost] = useState<{
    channelId: number;
    forumChannelId: number;
  } | null>(null);

  // Drag state — exactly one of these is set while dragging.
  const [dragChannel, setDragChannel] = useState<number | null>(null);
  const [dragCategory, setDragCategory] = useState<number | null>(null);
  const [dropHint, setDropHint] = useState<string | null>(null);

  // Hover card state — { channel_id, anchorRect } of the currently-hovered
  // thread-eligible channel row, or null when nothing is hovered. The grace
  // timer lets the user sweep diagonally from row to card without the card
  // closing mid-sweep (matches Discord's ~120ms close grace).
  const [hoverCard, setHoverCard] = useState<{
    channelId: number;
    anchorRect: DOMRect;
    isForum: boolean;
  } | null>(null);
  const hoverCloseTimer = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  function scheduleHoverClose() {
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    hoverCloseTimer.current = setTimeout(() => setHoverCard(null), 120);
  }
  function cancelHoverClose() {
    if (hoverCloseTimer.current) {
      clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  }
  React.useEffect(
    () => () => {
      // Cancel pending close on unmount to avoid setting state on a
      // dismounted component during a channel-switch.
      if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    },
    [],
  );

  const sortedCategories = useMemo(
    () => [...(categories ?? [])].sort((a, b) => a.position - b.position),
    [categories],
  );
  const channelsByCategory = useMemo(() => {
    const map = new Map<number | null, Channel[]>();
    for (const c of channels ?? []) {
      // Threads are channels too (parent_channel_id set) — they live inline in
      // the message feed, not in the channel list.
      if (c.parent_channel_id != null) continue;
      // "Hide Muted Channels" — drop muted channels, but never the one the user
      // is currently viewing (Discord keeps the active channel visible).
      if (hideMutedChannels && c.muted && c.channel_id !== activeChannelId) continue;
      // Browse Channels opt-out — hide channels the user unchecked, but keep the
      // active one visible (same rule as muted).
      if (c.hidden && c.channel_id !== activeChannelId) continue;
      const key = c.category_id;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
  }, [channels, hideMutedChannels, activeChannelId]);

  const uncategorized = channelsByCategory.get(null) ?? [];

  // Threads grouped by parent channel — rendered nested under the parent row
  // when the thread is the active (full-page) channel, mirroring Discord.
  const threadsByParent = useMemo(() => {
    const map = new Map<number, Channel[]>();
    for (const c of channels ?? []) {
      if (c.parent_channel_id == null) continue;
      if (!map.has(c.parent_channel_id)) map.set(c.parent_channel_id, []);
      map.get(c.parent_channel_id)!.push(c);
    }
    return map;
  }, [channels]);

  function toggleCollapse(catId: number) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  }

  // ── Persist reorders (optimistic) ──────────────────────────────────────
  async function persistChannelOrder(next: Channel[]) {
    const diff = channelReorderDiff(channels ?? [], next);
    if (diff.length === 0) return;
    await mutate(GUILD_ENDPOINTS.channels(serverId), next, false);
    try {
      await mutationFetcher<Channel[]>(GUILD_ENDPOINTS.reorderChannels(serverId), {
        method: "PATCH",
        body: { channels: diff },
      });
    } finally {
      await mutate(GUILD_ENDPOINTS.channels(serverId));
    }
  }

  async function persistCategoryOrder(next: Category[]) {
    const diff = categoryReorderDiff(categories ?? [], next);
    if (diff.length === 0) return;
    await mutate(GUILD_ENDPOINTS.categories(serverId), next, false);
    try {
      await mutationFetcher<Category[]>(GUILD_ENDPOINTS.reorderCategories(serverId), {
        method: "PATCH",
        body: { categories: diff },
      });
    } finally {
      await mutate(GUILD_ENDPOINTS.categories(serverId));
    }
  }

  function clearDrag() {
    setDragChannel(null);
    setDragCategory(null);
    setDropHint(null);
  }

  // Drop a dragged channel before `beforeChannelId` in `categoryId`.
  function dropChannel(categoryId: number | null, beforeChannelId: number | null) {
    if (dragChannel === null) return;
    const next = moveChannel(channels ?? [], dragChannel, categoryId, beforeChannelId);
    clearDrag();
    void persistChannelOrder(next);
  }

  // Drop a dragged category before `beforeCategoryId`.
  function dropCategory(beforeCategoryId: number | null) {
    if (dragCategory === null) return;
    const next = moveCategory(categories ?? [], dragCategory, beforeCategoryId);
    clearDrag();
    void persistCategoryOrder(next);
  }

  // ── Mutations: delete / rename ─────────────────────────────────────────
  async function deleteChannel(channelId: number) {
    await mutationFetcher(CHANNEL_ENDPOINTS.delete(channelId), { method: "DELETE" });
    if (channelId === activeChannelId) router.push(`/channels/${serverId}`);
    await mutate(GUILD_ENDPOINTS.channels(serverId));
  }

  async function deleteCategory(categoryId: number) {
    await mutationFetcher(GUILD_ENDPOINTS.category(serverId, categoryId), {
      method: "DELETE",
    });
    await Promise.all([
      mutate(GUILD_ENDPOINTS.categories(serverId)),
      mutate(GUILD_ENDPOINTS.channels(serverId)),
    ]);
  }

  // ── Context menus ──────────────────────────────────────────────────────
  // Only one context menu may be open at a time — opening any clears the rest
  // so a second right-click never stacks two menus on top of each other.
  function closeAllMenus() {
    setMenu(null);
    setChannelMenu(null);
    setPostMenu(null);
    setGuildMenu(null);
  }

  function openCategoryMenu(e: React.MouseEvent, cat: Category) {
    e.preventDefault();
    // Don't let the empty-area (server) menu on the panel also fire.
    e.stopPropagation();
    closeAllMenus();
    // Every category action (Create Channel / Edit / Delete) requires Manage
    // Channels — without it there's nothing to show, so don't open the menu.
    if (!canManageChannels) return;
    const items: MenuItem[] = [
      {
        label: "Create Channel",
        onClick: () =>
          setCreateChannelTarget({ categoryId: cat.category_id, categoryName: cat.name }),
      },
      {
        label: "Edit Category",
        onClick: () => setEditCategory(cat),
      },
      {
        label: "Delete Category",
        danger: true,
        onClick: () => void deleteCategory(cat.category_id),
      },
    ];
    setMenu({ x: e.clientX, y: e.clientY, items });
  }

  // Right-click anywhere in the channel-list panel that ISN'T a channel or
  // category row (those stop propagation and open their own menus) — the
  // server-area menu: Hide Muted Channels toggle + Create Channel / Create
  // Category (Manage Channels only) + Invite to Server. Matches Discord, which
  // shows this menu on empty space, the meta rows, and category content gaps.
  function openEmptyAreaMenu(e: React.MouseEvent) {
    e.preventDefault();
    closeAllMenus();
    const items: MenuItem[] = [
      {
        label: "Hide Muted Channels",
        separator: true,
        trailingNode: (
          <input
            type="checkbox"
            checked={hideMutedChannels}
            readOnly
            aria-label="Hide Muted Channels"
          />
        ),
        onClick: () => void setHideMutedChannels(serverId, !hideMutedChannels),
      },
    ];
    if (canManageChannels) {
      items.push({
        label: "Create Channel",
        onClick: () => setCreateChannelTarget({ categoryId: null }),
      });
      items.push({
        label: "Create Category",
        onClick: () => setCreateCategoryOpen(true),
      });
    }
    items.push({
      label: "Invite to Server",
      separator: canManageChannels,
      disabled: !canInvite,
      onClick: canInvite
        ? () => {
            setInviteChannelId(null);
            setInviteOpen(true);
          }
        : undefined,
    });
    setMenu({ x: e.clientX, y: e.clientY, items });
  }

  /** Open the invite modal targeting a specific channel as its landing channel. */
  function openChannelInvite(channelId: number) {
    setInviteChannelId(channelId);
    setInviteOpen(true);
  }

  // Channel right-click opens the reactive ChannelContextMenu (it reads live
  // mute state to swap Mute ↔ Unmute). We only stash the target + position here.
  function openChannelMenu(e: React.MouseEvent, ch: Channel) {
    e.preventDefault();
    // Don't let the empty-area (server) menu on the panel also fire.
    e.stopPropagation();
    closeAllMenus();
    setChannelMenu({ x: e.clientX, y: e.clientY, channel: ch });
  }

  function renderChannel(ch: Channel, index: number, list: Channel[]) {
    // The next channel in this same group — used to convert a "drop after this
    // row" into a "drop before the next" insert (null when this is the last,
    // which appends to the end of the category).
    const nextChannel = list[index + 1] ?? null;
    // A channel is unread when its last message is newer than the user's read
    // marker (server channel_reads). The active channel implicitly clears the
    // visual cue — same as Discord.
    const Icon = channelIcon(ch.type);
    const active = ch.channel_id === activeChannelId;
    const rs = readStateByChannel.get(ch.channel_id);
    const isVoice = VOICE_TYPES.has(ch.type);
    const isForum = FORUM_TYPES.has(ch.type);
    const kind = isVoice ? "voice" : isForum ? "forum" : "text";
    // Forums don't use the white-dot / red-pill unread model. Instead they show
    // a blue "N New" label = the count of their child posts (threads) that are
    // unread, matching Discord's forum sidebar. Each post is a child Channel
    // carrying its own last_message_id + read marker.
    const newPostCount = isForum
      ? (threadsByParent.get(ch.channel_id) ?? []).filter(
          (post) =>
            post.channel_id !== activeChannelId &&
            isUnread(
              post.last_message_id,
              readStateByChannel.get(post.channel_id)?.last_read_message_id ??
                null,
            ),
        ).length
      : 0;
    // Text/voice channels: white unread dot on the left, red mention pill on the
    // right. Forums skip both (newPostCount drives their blue "N New" label).
    const manuallyUnread = manualUnreadSet.has(ch.channel_id);
    const channelUnread =
      !isForum &&
      (!active || manuallyUnread) &&
      isUnread(ch.last_message_id, rs?.last_read_message_id ?? null);
    const mentionCount = isForum || active ? 0 : rs?.mention_count ?? 0;
    // Thread-eligible (shows the "Active Threads" hover card): text/announcement
    // channels only. Voice/stage have no threads; forums show their posts in the
    // main feed, so the hover card would be redundant/misleading there.
    const threadEligible = !isVoice && !isForum;
    // Threads nest under their parent when the parent channel is active (show
    // all its threads) or the thread itself is the active full-page channel.
    const childThreads =
      ch.channel_id === activeChannelId
        ? threadsByParent.get(ch.channel_id) ?? []
        : (threadsByParent.get(ch.channel_id) ?? []).filter(
            (t) => t.channel_id === activeChannelId,
          );
    // The wrapper carries drag + hover state; the <a> and action buttons are
    // flex siblings inside it (interactive buttons can't nest in an anchor).
    return (
      <React.Fragment key={ch.channel_id}>
      <div
        className={`${styles.channelRowWrap} ${
          active ? styles.channelRowWrapActive : ""
        } ${channelUnread ? styles.channelRowWrapUnread : ""} ${
          ch.muted ? styles.channelRowWrapMuted : ""
        } ${dropHint === `ch:${ch.channel_id}:before` ? styles.dropBefore : ""} ${
          dropHint === `ch:${ch.channel_id}:after` ? styles.dropAfter : ""
        }`}
        draggable
        onDragStart={() => setDragChannel(ch.channel_id)}
        onDragEnd={clearDrag}
        onDragOver={(e) => {
          if (dragChannel !== null) {
            e.preventDefault();
            // Cursor in the top half → drop before this row; bottom half → drop
            // after it (so the last row's bottom half appends to the category).
            const r = e.currentTarget.getBoundingClientRect();
            const after = e.clientY > r.top + r.height / 2;
            setDropHint(`ch:${ch.channel_id}:${after ? "after" : "before"}`);
          }
        }}
        onDrop={(e) => {
          if (dragChannel !== null) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            const after = e.clientY > r.top + r.height / 2;
            // "after this row" = "before the next row" (or append when last).
            const before = after ? nextChannel?.channel_id ?? null : ch.channel_id;
            dropChannel(ch.category_id, before);
          }
        }}
        onContextMenu={(e) => openChannelMenu(e, ch)}
        onMouseEnter={(e) => {
          if (!threadEligible || dragChannel !== null || dragCategory !== null)
            return;
          cancelHoverClose();
          setHoverCard({
            channelId: ch.channel_id,
            anchorRect: e.currentTarget.getBoundingClientRect(),
            isForum: FORUM_TYPES.has(ch.type),
          });
        }}
        onMouseLeave={() => {
          if (!threadEligible) return;
          scheduleHoverClose();
        }}
      >
        <Link
          href={`/channels/${serverId}/${ch.channel_id}`}
          className={styles.channelRow}
          aria-label={`${ch.name} (${kind}${ch.is_private ? ", private" : ""}${ch.is_nsfw ? ", age-restricted" : ""} channel)`}
        >
          <span className={styles.channelIconWrap}>
            <Icon width={20} height={20} className={styles.channelIcon} />
            {ch.is_private ? (
              <ChannelLockBadgeIcon width={10} height={10} className={styles.lockBadge} />
            ) : ch.is_nsfw ? (
              <NsfwBadgeIcon width={10} height={10} className={styles.nsfwBadge} />
            ) : null}
          </span>
          <span className={styles.channelName}>{ch.name}</span>
        </Link>
        <span className={styles.channelActions}>
          {isVoice && (
            <Tooltip label="Open Chat" position="top">
              <button
                type="button"
                className={styles.channelAction}
                aria-label="Open Chat"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  // `?chat=1` tells ServerView to open the voice text-chat panel.
                  router.push(`/channels/${serverId}/${ch.channel_id}?chat=1`);
                }}
              >
                <ChatIcon width={16} height={16} />
              </button>
            </Tooltip>
          )}
          {canInvite && (
            <Tooltip label="Invite to Channel" position="top">
              <button
                type="button"
                className={styles.channelAction}
                aria-label="Invite to Channel"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openChannelInvite(ch.channel_id);
                }}
              >
                <InvitePersonIcon width={16} height={16} />
              </button>
            </Tooltip>
          )}
          {canManageChannels && (
            <Tooltip label="Edit Channel" position="top">
              <button
                type="button"
                className={styles.channelAction}
                aria-label="Edit Channel"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSettingsChannelId(ch.channel_id);
                }}
              >
                <SettingsIcon width={16} height={16} />
              </button>
            </Tooltip>
          )}
        </span>
        {mentionCount > 0 && (
          <span className={styles.mentionBadge} aria-label={`${mentionCount} mentions`}>
            {mentionCount > 99 ? "99+" : mentionCount}
          </span>
        )}
        {newPostCount > 0 && (
          <span
            className={styles.forumNewLabel}
            aria-label={`${newPostCount} new ${newPostCount === 1 ? "post" : "posts"}`}
          >
            {newPostCount > 99 ? "99+" : newPostCount} New
          </span>
        )}
      </div>
      {childThreads.map((t) => (
        <Link
          key={t.channel_id}
          href={`/channels/${serverId}/${t.channel_id}`}
          className={`${styles.threadRow} ${
            t.channel_id === activeChannelId ? styles.threadRowActive : ""
          }`}
          aria-label={`${t.name} (${t.is_private ? "private " : ""}thread)`}
          // Forum posts (threads under a forum) get the same right-click menu
          // as the forum feed's post cards.
          onContextMenu={
            FORUM_TYPES.has(ch.type)
              ? (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  closeAllMenus();
                  setPostMenu({
                    x: e.clientX,
                    y: e.clientY,
                    channelId: t.channel_id,
                    forumChannelId: ch.channel_id,
                  });
                }
              : undefined
          }
        >
          <span className={styles.threadSpine} aria-hidden="true" />
          {t.is_private && (
            <ChannelLockBadgeIcon width={12} height={12} className={styles.threadLock} />
          )}
          <span className={styles.threadRowName}>{t.name}</span>
        </Link>
      ))}
      </React.Fragment>
    );
  }

  return (
    <aside
      className={styles.sidebar}
      style={{ width, minWidth: width }}
      aria-label={`${guild?.name ?? ""} (server)`}
    >
      <ResizeHandle onPointerDown={handleProps.onPointerDown} isResizing={isResizing} />
      {/* Server header — the name button opens the create-channel/category menu */}
      <header className={styles.serverHeader}>
        <button
          ref={serverNameBtnRef}
          className={styles.serverNameBtn}
          aria-label={`${guild?.name ?? ""}, server actions`}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          onContextMenu={(e) => {
            e.preventDefault();
            closeAllMenus();
            setGuildMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          <span className={styles.serverName}>{guild?.name ?? " "}</span>
          <ChevronDownIcon
            width={16}
            height={16}
            className={`${styles.headerChevron} ${menuOpen ? styles.headerChevronOpen : ""}`}
          />
        </button>
        <Tooltip
          label={canInvite ? "Invite People" : "You need the Create Invite permission"}
          position="bottom"
        >
          {/* Wrap the (possibly disabled) button in a span so the tooltip still
              fires on hover — disabled buttons don't emit pointer events. */}
          <span className={styles.headerActionWrap}>
            <button
              className={styles.headerAction}
              aria-label="Invite to Server"
              disabled={!canInvite}
              onClick={() => {
                setInviteChannelId(null);
                setInviteOpen(true);
              }}
            >
              <InvitePersonIcon width={20} height={20} />
            </button>
          </span>
        </Tooltip>
        {menuMounted && (
          <ServerActionsMenu
            serverId={serverId}
            open={menuOpen}
            triggerRef={serverNameBtnRef}
            canManageChannels={canManageChannels}
            canInvite={canInvite}
            canOpenSettings={canOpenSettings}
            canManageThreads={canManageThreads}
            onClose={() => setMenuOpen(false)}
            onOpenSettings={(section) => {
              setMenuOpen(false);
              setSettingsSection(section);
              setSettingsOpen(true);
            }}
            onInvite={() => {
              setMenuOpen(false);
              setInviteChannelId(null);
              setInviteOpen(true);
            }}
            onActiveThreads={() => {
              setMenuOpen(false);
              setActiveThreadsOpen(true);
            }}
            // Create actions require Manage Channels — guard the callbacks so
            // they're inert for members without the permission.
            onCreateChannel={() => {
              if (canManageChannels) setCreateChannelTarget({ categoryId: null });
            }}
            onCreateCategory={() => {
              if (canManageChannels) setCreateCategoryOpen(true);
            }}
          />
        )}
      </header>

      <ServerSettingsModal
        serverId={serverId}
        isOpen={settingsOpen}
        initialSection={settingsSection}
        initialModViewUserId={modViewUserId}
        onClose={() => {
          setSettingsOpen(false);
          setModViewUserId(null);
        }}
      />

      <ActiveThreadsModal
        serverId={serverId}
        open={activeThreadsOpen}
        onClose={() => setActiveThreadsOpen(false)}
      />

      {inviteOpen && (
        <ServerInviteModal
          guildId={serverId}
          guildName={guild?.name ?? ""}
          systemChannelId={inviteChannelId}
          onClose={() => {
            setInviteOpen(false);
            setInviteChannelId(null);
          }}
        />
      )}


      <div className={styles.channelList} onContextMenu={openEmptyAreaMenu}>
        {/* Events + Server Boosts meta rows */}
        <SidebarRow icon={<CalendarIcon width={20} height={20} />} label="Events" />
        <SidebarRow icon={<BoostIcon width={20} height={20} />} label="Server Boosts" />
        {/* Channels & Roles browse-and-filter row, matches Discord's TOON
            .s58 / .s67 — sits right above the first category. */}
        <SidebarRow
          icon={<ChannelsRolesIcon width={20} height={20} />}
          label="Channels & Roles"
          href={`/channels/${serverId}/channel-browser`}
        />
        <div className={styles.divider} aria-hidden="true" />

        {/* Uncategorized — always a drop target so channels can leave a category. */}
        <div
          className={`${styles.group} ${dragChannel !== null ? styles.dropZoneActive : ""}`}
          onDragOver={(e) => {
            if (dragChannel !== null) {
              e.preventDefault();
              setDropHint("cat:null");
            }
          }}
          onDrop={(e) => {
            if (dragChannel !== null) {
              e.preventDefault();
              dropChannel(null, null);
            }
          }}
        >
          {uncategorized.map(renderChannel)}
        </div>

        {sortedCategories.map((cat) => {
          const isCollapsed = collapsed.has(cat.category_id);
          const groupChannels = channelsByCategory.get(cat.category_id) ?? [];
          return (
            <div key={cat.category_id} className={styles.group}>
              <div
                className={`${styles.categoryHeader} ${
                  dropHint === `cat:${cat.category_id}` ? styles.dropInto : ""
                }`}
                draggable
                onDragStart={() => setDragCategory(cat.category_id)}
                onDragEnd={clearDrag}
                onDragOver={(e) => {
                  if (dragCategory !== null) {
                    e.preventDefault();
                    setDropHint(`cat:${cat.category_id}`);
                  } else if (dragChannel !== null) {
                    e.preventDefault();
                    setDropHint(`cat:${cat.category_id}`);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragCategory !== null) dropCategory(cat.category_id);
                  else if (dragChannel !== null) dropChannel(cat.category_id, null);
                }}
                onContextMenu={(e) => openCategoryMenu(e, cat)}
              >
                <button
                  type="button"
                  className={styles.categoryToggle}
                  onClick={() => toggleCollapse(cat.category_id)}
                  aria-expanded={!isCollapsed}
                >
                  <ChevronDownIcon
                    width={12}
                    height={12}
                    className={`${styles.categoryChevron} ${
                      isCollapsed ? styles.chevronCollapsed : ""
                    }`}
                  />
                  <span className={styles.categoryName}>{cat.name}</span>
                </button>
                {canManageChannels && (
                  <button
                    type="button"
                    className={styles.categoryAdd}
                    aria-label="Create Channel"
                    onClick={() =>
                      setCreateChannelTarget({
                        categoryId: cat.category_id,
                        categoryName: cat.name,
                      })
                    }
                  >
                    <PlusIcon width={16} height={16} />
                  </button>
                )}
              </div>
              {!isCollapsed && groupChannels.map(renderChannel)}
            </div>
          );
        })}
      </div>

      {createChannelTarget && (
        <CreateChannelModal
          isOpen
          onClose={() => setCreateChannelTarget(null)}
          serverId={serverId}
          categoryId={createChannelTarget.categoryId}
          categoryName={createChannelTarget.categoryName}
          duplicateOf={createChannelTarget.duplicateOf}
        />
      )}
      <CreateCategoryModal
        isOpen={createCategoryOpen}
        onClose={() => setCreateCategoryOpen(false)}
        serverId={serverId}
      />
      {settingsChannelId !== null && (
        <ChannelSettingsModal
          channelId={settingsChannelId}
          serverId={serverId}
          isOpen
          onClose={() => setSettingsChannelId(null)}
        />
      )}
      {editCategory && (
        <CategorySettingsModal
          category={editCategory}
          serverId={serverId}
          isOpen
          onClose={() => setEditCategory(null)}
        />
      )}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />
      )}
      {guildMenu && guild && (
        <GuildContextMenu
          guild={guild}
          x={guildMenu.x}
          y={guildMenu.y}
          onClose={() => setGuildMenu(null)}
        />
      )}
      {channelMenu && (
        <ChannelContextMenu
          channelId={channelMenu.channel.channel_id}
          lastMessageId={channelMenu.channel.last_message_id ?? null}
          x={channelMenu.x}
          y={channelMenu.y}
          canManageChannels={canManageChannels}
          canInvite={canInvite}
          onInvite={() => {
            openChannelInvite(channelMenu.channel.channel_id);
            setChannelMenu(null);
          }}
          onMarkRead={() => {
            const lm = channelMenu.channel.last_message_id;
            if (lm != null) void ack(channelMenu.channel.channel_id, lm);
            setChannelMenu(null);
          }}
          onEdit={() => {
            setSettingsChannelId(channelMenu.channel.channel_id);
            setChannelMenu(null);
          }}
          onCreateChannel={() => {
            // New text channel in the same category as the right-clicked channel.
            setCreateChannelTarget({ categoryId: channelMenu.channel.category_id });
            setChannelMenu(null);
          }}
          onDuplicate={() => {
            const ch = channelMenu.channel;
            const dupType: "text" | "voice" | "forum" = VOICE_TYPES.has(ch.type)
              ? "voice"
              : FORUM_TYPES.has(ch.type)
                ? "forum"
                : "text";
            setCreateChannelTarget({
              categoryId: ch.category_id,
              categoryName:
                dupType === "voice"
                  ? "Voice Channels"
                  : dupType === "forum"
                    ? "Forum Channels"
                    : "Text Channels",
              duplicateOf: { name: ch.name ?? "", type: dupType },
            });
            setChannelMenu(null);
          }}
          onDelete={() => {
            void deleteChannel(channelMenu.channel.channel_id);
            setChannelMenu(null);
          }}
          onClose={() => setChannelMenu(null)}
        />
      )}
      {hoverCard && (
        <ActiveThreadsHoverCard
          channelId={hoverCard.channelId}
          serverId={serverId}
          anchorRect={hoverCard.anchorRect}
          isForum={hoverCard.isForum}
          onMouseEnter={cancelHoverClose}
          onMouseLeave={scheduleHoverClose}
        />
      )}

      {/* Forum-post right-click menu (shared with the forum feed). */}
      {postMenu && (
        <ForumPostContextMenu
          channelId={postMenu.channelId}
          forumChannelId={postMenu.forumChannelId}
          serverId={serverId}
          x={postMenu.x}
          y={postMenu.y}
          canManageChannels={canManageChannels}
          onEdit={() => {
            setEditPost({
              channelId: postMenu.channelId,
              forumChannelId: postMenu.forumChannelId,
            });
            setPostMenu(null);
          }}
          onDeleted={() => {
            // If the deleted post was the open channel, fall back to the server.
            if (postMenu.channelId === activeChannelId) {
              router.push(`/channels/${serverId}`);
            }
          }}
          onClose={() => setPostMenu(null)}
        />
      )}

      {/* "Edit Post" settings modal opened from the sidebar post menu. */}
      {editPost && (
        <ForumPostSettingsModal
          channelId={editPost.channelId}
          forumChannelId={editPost.forumChannelId}
          serverId={serverId}
          isOpen
          onClose={() => setEditPost(null)}
        />
      )}
    </aside>
  );
}

/** Non-channel sidebar row (Events / Server Boosts / Channels & Roles).
 *  When `href` is set it renders as a navigation link (Channels & Roles →
 *  the channel browser); otherwise it's an inert label. */
function SidebarRow({
  icon,
  label,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  href?: string;
}) {
  const content = (
    <>
      <span className={styles.metaIcon}>{icon}</span>
      <span className={styles.metaLabel}>{label}</span>
    </>
  );
  if (href) {
    return (
      <Link className={styles.metaRow} href={href}>
        {content}
      </Link>
    );
  }
  return <div className={styles.metaRow}>{content}</div>;
}

