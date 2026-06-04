"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
  READ_STATE_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import {
  FriendsIcon,
  NitroIcon,
  ShopIcon,
  QuestsIcon,
  PlusIcon,
  CloseIcon,
  BlockIcon,
} from "@/components/icons";
import { useBlockedUsers } from "@/lib/useBlockedUsers";
import { useFriendNicknames, resolveDmName } from "@/lib/useFriendNicknames";
import Avatar from "@/components/common/Avatar/Avatar";
import GroupAvatar from "@/components/common/GroupAvatar";
import GroupDMIcon from "@/components/common/GroupDMIcon";
import Tooltip from "@/components/common/Tooltip";
import GroupDMCreateModal from "@/components/GroupDMCreateModal";
import EditGroupModal from "@/components/EditGroupModal";
import GroupDMInviteModal from "@/components/GroupDMInviteModal";
import LeaveGroupConfirmModal from "@/components/LeaveGroupConfirmModal";
import DmContextMenu from "@/components/ServerRail/DmContextMenu";
import UserProfileModal, { type UserSummary } from "@/views/FriendsView/UserProfileModal";
import { useQuickSwitcher } from "@/components/QuickSwitcher";
import { groupPresence, statusLabel } from "@/lib/statusColor";
import { useReadState, isUnread } from "@/lib/unread";
import { useIsManuallyUnread } from "@/lib/manualUnread";
import styles from "./DMSidebar.module.css";

/** Backend presence string → which `.dot*` class we apply to the dot. The
 *  underlying colors are the shared CSS tokens declared in `globals.css`. */
const DOT_CLASS: Record<string, string> = {
  online: "dotOnline",
  idle: "dotIdle",
  dnd: "dotDnd",
  invisible: "dotOffline",
  offline: "dotOffline",
};

interface DmChannel {
  channel_id: number;
  type: "dm" | "group_dm" | string;
  name: string | null;
  last_message_id: number | null;
  recipient_ids: number[];
  icon: string | null;
  /** Up to 2 user ids of the most recent distinct non-self speakers,
   *  ordered most-recent first. Backend computes from the messages table. */
  recent_speaker_ids: number[];
  /** UTC timestamp the channel row was created (matches backend
   *  `DMChannelResponse.created_at`). Not rendered by the sidebar today,
   *  but kept so the TS interface aligns field-for-field with the
   *  response shape. */
  created_at: string;
  recipient_is_friend: boolean;
  recipient_shares_server: boolean;
  is_likely_spam: boolean;
  /** True when the DM has a message newer than the user's read marker. */
  unread: boolean;
  /** Unread @-mention count in this DM (red badge). */
  mention_count: number;
  /** Total unread messages (not just mentions) — drives the rail icon badge. */
  unread_count: number;
}

/** Slice of /api/users/@me/settings consumed by the DM sidebar. */
interface UserSettingsData {
  preferences: Record<string, unknown>;
}

type SpamFilterValue = "filter-all" | "filter-non-friends" | "do-not-filter";

interface SocialFilterSettings {
  dms_from_members: boolean;
  message_requests: boolean;
  dm_spam_filter:   SpamFilterValue;
}

const DEFAULT_SOCIAL_FILTER: SocialFilterSettings = {
  dms_from_members: true,
  message_requests: true,
  dm_spam_filter:   "filter-non-friends",
};

function parseSocialFilter(preferences: Record<string, unknown> | undefined): SocialFilterSettings {
  const cs = (preferences?.content_social ?? {}) as Record<string, unknown>;
  const global = (cs.social_global ?? {}) as Record<string, unknown>;
  const spam   = cs.dm_spam_filter;
  return {
    dms_from_members: typeof global.dms_from_members === "boolean" ? global.dms_from_members : DEFAULT_SOCIAL_FILTER.dms_from_members,
    message_requests: typeof global.message_requests === "boolean" ? global.message_requests : DEFAULT_SOCIAL_FILTER.message_requests,
    dm_spam_filter:   spam === "filter-all" || spam === "filter-non-friends" || spam === "do-not-filter"
      ? spam
      : DEFAULT_SOCIAL_FILTER.dm_spam_filter,
  };
}

interface DmUser {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  status?: string;
}

type ActiveNav = "friends" | "nitro" | "shop" | "quests";

const MIN_WIDTH = 200;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 240;
const STORAGE_KEY = "rl:dm-sidebar-width";

function activeFromPath(pathname: string | null): ActiveNav {
  if (pathname?.startsWith("/store")) return "nitro";
  return "friends";
}

function clampWidth(v: number): number {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, v));
}

export default function DMSidebar() {
  const activeNav = activeFromPath(usePathname());
  const { open: openQuickSwitcher } = useQuickSwitcher();

  const [newMessageOpen, setNewMessageOpen] = useState(false);
  const [width, setWidth] = useState<number>(DEFAULT_WIDTH);
  const widthRef = useRef<number>(DEFAULT_WIDTH);
  const draggingRef = useRef(false);
  const sidebarRef = useRef<HTMLElement | null>(null);

  // Restore persisted width on mount.
  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = Number(stored);
      if (Number.isFinite(parsed)) {
        const clamped = clampWidth(parsed);
        setWidth(clamped);
        widthRef.current = clamped;
      }
    }
  }, []);

  // Publish the current sidebar width as a CSS custom property on the root
  // so layout-level overlays (the UserPanel — sits at the bottom of the
  // rail+sidebar strip) can size themselves to the sidebar's actual width
  // instead of a stale hardcoded value. When DMSidebar unmounts (route
  // change), the var is removed so consumers fall back to their default.
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--dm-sidebar-width",
      `${width}px`,
    );
    return () => {
      document.documentElement.style.removeProperty("--dm-sidebar-width");
    };
  }, [width]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!draggingRef.current) return;
      const el = sidebarRef.current;
      const left = el ? el.getBoundingClientRect().left : 0;
      const next = clampWidth(e.clientX - left);
      widthRef.current = next;
      setWidth(next);
    }
    function onUp() {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.localStorage.setItem(STORAGE_KEY, String(widthRef.current));
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);


  return (
    <aside
      ref={sidebarRef}
      className={styles.sidebar}
      style={{ width, minWidth: width }}
      aria-label="Direct Messages"
    >
      {/* Search */}
      <div className={styles.searchWrap}>
        <button
          type="button"
          className={styles.searchBtn}
          aria-label="Find or start a conversation"
          onClick={openQuickSwitcher}
        >
          Find or start a conversation
        </button>
      </div>

      {/* Nav */}
      <nav className={styles.navSection}>
        <Link href="/channels/@me"
          className={`${styles.navItem} ${activeNav === "friends" ? styles.navItemActive : ""}`}>
          <FriendsIcon className={styles.navIcon} />
          <span className={styles.navLabel}>Friends</span>
        </Link>
        <Link
          href="/store"
          className={`${styles.navItem} ${activeNav === "nitro" ? styles.navItemActive : ""}`}
        >
          <NitroIcon className={styles.navIcon} />
          <span className={styles.navLabel}>Nitro</span>
        </Link>
        <div
          className={`${styles.navItem} ${styles.navItemDisabled}`}
          role="link"
          aria-disabled="true"
          title="Coming soon"
        >
          <ShopIcon className={styles.navIcon} />
          <span className={styles.navLabel}>Shop</span>
        </div>
        <div
          className={`${styles.navItem} ${styles.navItemDisabled}`}
          role="link"
          aria-disabled="true"
          title="Coming soon"
        >
          <QuestsIcon className={styles.navIcon} />
          <span className={styles.navLabel}>Quests</span>
        </div>
      </nav>

      <div className={styles.divider} />

      {/* DM header */}
      <div className={styles.dmHeader}>
        <span className={styles.dmHeaderLabel}>Direct Messages</span>
        <Tooltip label="Create Message">
          <button
            type="button"
            className={styles.dmHeaderAdd}
            aria-label="Create Message"
            onClick={() => setNewMessageOpen(true)}
          >
            <PlusIcon width={16} height={16} />
          </button>
        </Tooltip>
      </div>

      {/* DM list (accepted friends) */}
      <div className={styles.dmList}>
        <DmFriendsList />
      </div>


      {/* Resize handle */}
      <div
        className={styles.resizeHandle}
        onMouseDown={handleMouseDown}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
      />

      {newMessageOpen && (
        <GroupDMCreateModal
          title="New Message"
          submitLabel="Create Message"
          onClose={() => setNewMessageOpen(false)}
        />
      )}
    </aside>
  );
}

/** Parse the active DM channel id from `/channels/@me/<id>` (or null elsewhere). */
function useActiveDmChannelId(): number | null {
  const pathname = usePathname() ?? "";
  const match = pathname.match(/^\/channels\/@me\/(\d+)(?:\/|$)/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) ? id : null;
}

function DmFriendsList() {
  const { data: channels } = useSWR<DmChannel[]>(DM_CHANNEL_ENDPOINTS.list, fetcher);
  const { data: userSettings } = useSWR<UserSettingsData>(USER_ENDPOINTS.settings, fetcher);
  const social = useMemo(
    () => parseSocialFilter(userSettings?.preferences),
    [userSettings],
  );

  // Collect every recipient id across all open DMs (1:1 has one, group_dm has many).
  const allRecipientIds = useMemo(() => {
    if (!channels) return [] as number[];
    const seen = new Set<number>();
    for (const c of channels) for (const id of c.recipient_ids) seen.add(id);
    return Array.from(seen);
  }, [channels]);

  const { data: users } = useSWR<DmUser[]>(
    allRecipientIds.length > 0 ? USER_ENDPOINTS.byIds(allRecipientIds) : null,
    fetcher,
  );

  const userById = useMemo(() => {
    const map = new Map<number, DmUser>();
    for (const u of users ?? []) map.set(u.user_id, u);
    return map;
  }, [users]);

  // Every DM lives in a single flat list — no "Message Requests" / "Spam"
  // section split. We still drop channels the user's settings hide outright
  // (strangers when message_requests is OFF; co-server DMs when dms_from_members
  // is OFF), but everything visible renders together in one list.
  const dmChannels = useMemo(() => {
    return (channels ?? []).filter((c) => {
      // Group DMs + friends are always visible.
      if (c.type === "group_dm" || c.recipient_is_friend) return true;
      // Co-server stranger: visible only if "DMs from server members" is on.
      if (c.recipient_shares_server) return social.dms_from_members;
      // Pure stranger: visible only if "Message Requests" is on.
      return social.message_requests;
    });
  }, [channels, social]);

  if (!channels || channels.length === 0) return null;
  if (dmChannels.length === 0) return null;

  return (
    <ul className={styles.dmFriendList}>
      {dmChannels.map((channel) => (
        <DmRow key={channel.channel_id} channel={channel} userById={userById} />
      ))}
    </ul>
  );
}

/** Pick the (up to) two user ids whose avatars should fill a group-DM
 *  facepile. Most recent non-self speakers come first; if fewer than two have
 *  spoken yet, fall back to other channel recipients in their stored order so
 *  the bubble is always populated. */
function pickFacepileIds(channel: DmChannel): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const push = (id: number) => {
    if (out.length >= 2 || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const id of channel.recent_speaker_ids) push(id);
  for (const id of channel.recipient_ids) push(id);
  return out;
}

function DmRow({
  channel,
  userById,
}: {
  channel: DmChannel;
  userById: Map<number, DmUser>;
}) {
  const router = useRouter();
  const activeChannelId = useActiveDmChannelId();
  const isActive = activeChannelId === channel.channel_id;
  // Server-backed unread state — drives the left-edge pill + bolder name. The
  // active conversation is normally treated as read (you're looking at it),
  // EXCEPT right after the user "Mark[ed] Unread" it — then the pill stays put
  // until they navigate away (manual flag cleared on the next channel switch).
  const { byChannel } = useReadState();
  const manuallyUnread = useIsManuallyUnread(channel.channel_id);
  const unread =
    (!isActive || manuallyUnread) &&
    isUnread(
      channel.last_message_id,
      byChannel.get(channel.channel_id)?.last_read_message_id,
    );
  // 1:1 DM with a blocked recipient shows a ⊘ indicator (hidden on hover so the
  // close button can take its place).
  const { blockedIds } = useBlockedUsers();
  const isBlocked =
    channel.type !== "group_dm" &&
    channel.recipient_ids[0] !== undefined &&
    blockedIds.has(channel.recipient_ids[0]);
  // Right-click context menu position (null = closed) + the Edit Group modal.
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // Profile modal opened from the context menu (1:1 only). `focusNote` opens it
  // with the personal-note field focused (the "Add Note" menu item).
  const [profileOpen, setProfileOpen] = useState(false);
  const [focusNote, setFocusNote] = useState(false);
  const isGroup = channel.type === "group_dm";

  // Guilds for the context menu's "Invite to Server" submenu (lazy: only fetched
  // while the menu is open for a 1:1 DM).
  const { data: inviteGuilds } = useSWR<{ server_id: number; name: string }[]>(
    menuPos && !isGroup ? GUILD_ENDPOINTS.list : null,
    fetcher,
  );

  // The current user's private friend nicknames — overlaid over recipient names
  // in DMs (1:1 and group). Never used in servers.
  const { nicknames } = useFriendNicknames();

  // Group-DM labelling: explicit name if set, else "user1, user2, ...".
  // 1:1 DM: the single recipient's display name. The personal friend nickname
  // (if any) wins over the display name for each recipient.
  const primary = channel.recipient_ids[0]
    ? userById.get(channel.recipient_ids[0])
    : undefined;
  const displayName =
    channel.type === "group_dm"
      ? channel.name ??
        channel.recipient_ids
          .map((id) => resolveDmName(userById.get(id), nicknames, "…"))
          .join(", ")
      : resolveDmName(primary, nicknames, "Unknown");

  const open = () => router.push(`/channels/@me/${channel.channel_id}`);

  async function handleClose(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.close(channel.channel_id), {
        method: "DELETE",
      });
      // Refresh the DM list plus the surfaces that derive from the same
      // channel_reads rows: the read-state map and the quick-switcher (whose
      // keys are query-parameterised, so match by prefix).
      void mutate(DM_CHANNEL_ENDPOINTS.list);
      void mutate(READ_STATE_ENDPOINTS.list);
      void mutate(
        (key) =>
          typeof key === "string" && key.startsWith("/api/quick-switcher"),
      );
      // Closing the DM you're currently viewing would leave an empty chat pane
      // (its channel is gone). Route to Friends instead, which restores the
      // last opened tab. Closing a background DM leaves the current view alone.
      if (isActive) router.push("/channels/@me");
    } catch {
      // Best-effort — SWR will reconcile next revalidation.
    }
  }

  return (
    <>
    <li
      className={`${styles.dmFriendRow} ${isActive ? styles.dmFriendRowActive : ""} ${
        unread ? styles.dmRowUnread : ""
      } ${isBlocked ? styles.dmFriendRowBlocked : ""}`}
      onClick={open}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuPos({ x: e.clientX, y: e.clientY });
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        // Only open when the row itself has focus. Enter/Space on a nested
        // interactive control (close button, status dot) must not bubble up
        // and trigger a second action — the close button would close-then-open.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className={styles.dmRowPill} aria-hidden="true" />
      <div className={styles.dmAvatarWrap}>
        {channel.type === "group_dm" ? (
          channel.icon ? (
            <GroupDMIcon
              src={channel.icon}
              alt={displayName}
              size={32}
              className={styles.dmGroupIcon}
            />
          ) : (
            <GroupAvatar
              size={32}
              participants={pickFacepileIds(channel).map((id) => {
                const u = userById.get(id);
                return {
                  userId: id,
                  avatarUrl: u?.avatar_url ?? null,
                  displayName: u?.display_name ?? u?.username ?? null,
                };
              })}
            />
          )
        ) : (
          <Avatar
            src={primary?.avatar_url ?? null}
            alt={displayName}
            size={32}
            seed={primary?.user_id ?? channel.channel_id}
          />
        )}
        {(() => {
          // 1:1 → the other recipient's status verbatim.
          // group_dm → highest-availability rung among all non-self recipients
          //   (online > idle > dnd > offline; streaming counts as online,
          //   invisible counts as offline — see `groupPresence`).
          const dotStatus =
            channel.type === "group_dm"
              ? groupPresence(
                  channel.recipient_ids.map((id) => userById.get(id)?.status),
                )
              : primary?.status ?? "offline";
          return (
            <Tooltip label={statusLabel(dotStatus)} position="top">
              <span
                className={`${styles.dmStatusDot} ${
                  styles[DOT_CLASS[dotStatus] ?? "dotOffline"]
                }`}
                aria-label={statusLabel(dotStatus)}
                role="img"
                tabIndex={0}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") e.stopPropagation();
                }}
              />
            </Tooltip>
          );
        })()}
      </div>
      <span
        className={`${styles.dmFriendName} ${
          unread ? styles.dmFriendNameUnread : ""
        }`}
      >
        {displayName}
      </span>
      {isBlocked && (
        <BlockIcon className={styles.dmBlockIcon} width={16} height={16} />
      )}
      <button
        type="button"
        className={styles.dmFriendClose}
        aria-label={`Close conversation with ${displayName}`}
        onClick={handleClose}
      >
        <CloseIcon width={16} height={16} />
      </button>
    </li>
    {menuPos && (
      <DmContextMenu
        channelId={channel.channel_id}
        isGroup={isGroup}
        lastMessageId={channel.last_message_id}
        recipientId={!isGroup ? channel.recipient_ids[0] ?? null : null}
        isFriend={channel.recipient_is_friend}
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
            status: primary.status,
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
      groupName={displayName}
      onClose={() => setLeaveOpen(false)}
      onLeft={() => {
        // If the left group DM is the one currently open, navigate home.
        if (isActive) router.push("/channels/@me");
      }}
    />
    </>
  );
}
