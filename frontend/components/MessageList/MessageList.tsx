"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher } from "@/lib/fetcher";
import { MESSAGE_ENDPOINTS } from "@/api/endpoints";
import { ChannelOverwriteEmbed, Message } from "@/lib/discord";
import { formatClock, formatDaySeparator, localDayKey } from "@/lib/time";
import { useChannelReadState, useReadState } from "@/lib/unread";
import { consumePendingJump, hasPendingJump } from "@/lib/pendingJump";
import { isManuallyUnread, useIsManuallyUnread } from "@/lib/manualUnread";
import { useChannelPermissions } from "@/lib/usePermissions";
import { useMessageShortcuts } from "@/lib/useMessageShortcuts";
import { jumpToMessage } from "@/lib/jumpToMessage";
import { useUserSettings } from "@/lib/useUserSettings";
import MessageItem, { type ProfilePopoutUser } from "@/components/MessageItem";
import type { MentionRole, MentionUser } from "@/components/MessageContent";
import CollapsedMessagesDivider, { type CollapseKind } from "@/components/CollapsedMessagesDivider";
import ActionToast from "@/components/ActionToast";
import EphemeralMessage from "@/components/EphemeralMessage";
import { useEphemeralMessages } from "@/lib/ephemeralMessages";
import { useBlockedUsers, useIgnoredUsers } from "@/lib/useBlockedUsers";
import UnreadBanner from "@/components/UnreadBanner";
import ChannelAccessSummary from "@/components/ChannelAccessSummary";
import { HashtagIcon, HashtagLockIcon, MembersIcon, PencilIcon } from "@/components/icons";
import styles from "./MessageList.module.css";

/** Pixels from the bottom under which we treat the feed as "at the present".
 *  Within this distance, new messages auto-scroll the user down and the
 *  "Viewing Older Messages" pill is dismissed. The pill itself never shows
 *  purely because the user scrolled up — see `discord:jumped-to-message`
 *  event handling and the new-messages-arrived branch below for the actual
 *  triggers. */
const NEAR_BOTTOM_PX = 120;

interface Props {
  channelId: number;
  serverId: number;
  me: number;
  channelName: string;
  /** Private channels render "…the #x private channel" in the welcome intro. */
  isPrivate?: boolean;
  /** The channel's permission overwrites — drives the private welcome access row. */
  channelOverwrites?: ChannelOverwriteEmbed[];
  /** Opens channel settings on Overview ("Edit Channel" welcome button). */
  onEditChannel?: () => void;
  /** Opens channel settings on Permissions ("Add members or roles" welcome button). */
  onAddMembers?: () => void;
  onReply: (m: Message) => void;
  onForward: (m: Message) => void;
  onCreateThread: (starterMessageId: number) => void;
  onShowThreads?: () => void;
  /** Open the user-profile popout for a clicked author avatar / name. */
  onOpenProfile?: (rect: DOMRect, user: ProfilePopoutUser) => void;
  onOpenRole?: (rect: DOMRect, role: MentionRole) => void;
  /**
   * Pre-resolved `<@userId>` lookup for mention pills, threaded down to each
   * MessageContent. DMs pass a map (participants + the current user) whose
   * `name` already folds in the viewer's private friend nicknames; servers
   * leave it undefined so MessageContent fetches guild members itself (server
   * nickname wins). Passed straight through to every MessageItem.
   */
  userMap?: Map<number, MentionUser>;
  /** Optional intro shown above the feed (thread view). Defaults to the channel welcome. */
  intro?: React.ReactNode;
  /** Forum post: the original poster's user id — their messages get an "OP" badge. */
  opOwnerId?: number;
  /** Forum post: a row (Follow / Copy Link) rendered right after the OP message. */
  afterFirstMessage?: React.ReactNode;
  /** Deep-link target (`/channels/<g>/<c>/<mid>`): load the feed AROUND this
   *  message and scroll/flash it once it renders. */
  targetMessageId?: number;
  /** Group DM: opens the Edit Group modal from a `group_name_change` system row. */
  onEditGroup?: () => void;
}

// System message types that render as standalone rows — they never group
// with neighbours (their layout has no author header / avatar to share).
const SYSTEM_MESSAGE_TYPES = new Set([
  "thread_starter",
  "user_join",
  "poll_result",
  "group_name_change",
]);

// Group a message under the previous one when same author within 5 minutes
// and the message has no reply/forward reference.
function isGrouped(curr: Message, prev: Message | undefined): boolean {
  if (!prev) return false;
  if (prev.user_id !== curr.user_id) return false;
  if (curr.referenced_message) return false;
  if (SYSTEM_MESSAGE_TYPES.has(curr.message_type)) return false;
  if (SYSTEM_MESSAGE_TYPES.has(prev.message_type)) return false;
  const gap = new Date(curr.created_at).getTime() - new Date(prev.created_at).getTime();
  return gap < 5 * 60 * 1000;
}

export default function MessageList({
  channelId,
  serverId,
  me,
  channelName,
  isPrivate = false,
  channelOverwrites,
  onEditChannel,
  onAddMembers,
  onReply,
  onForward,
  onCreateThread,
  onShowThreads,
  onOpenProfile,
  onOpenRole,
  userMap,
  intro,
  opOwnerId,
  afterFirstMessage,
  targetMessageId,
  onEditGroup,
}: Props) {
  const { mutate } = useSWRConfig();
  // Deep-linking to a message loads a window AROUND it (distinct SWR key so it
  // doesn't clobber the live feed cache); otherwise the normal newest-first feed.
  const key = targetMessageId
    ? MESSAGE_ENDPOINTS.around(channelId, targetMessageId)
    : MESSAGE_ENDPOINTS.list(channelId);
  const { data, isLoading } = useSWR<Message[]>(key, fetcher);
  // Deep-link mode: `data` is only a window AROUND the target, NOT the channel
  // tail. The unread banner / NEW divider / mark-read flows all assume the feed
  // ends at the channel's newest message, so they're disabled here — otherwise
  // they'd count against the slice and ack the channel only up to the slice's
  // newest message (losing real unread state past the window).
  const isAroundWindow = targetMessageId != null;
  // Effective channel-level permissions for the current user — computed ONCE
  // here (one SWR subscription per channel) and passed down to each row, so
  // MessageItem never subscribes per-message. `has()` is true for owner/admin.
  // DMs (serverId === 0) have no server channel-permissions — gating there
  // would suppress pin/delete and trigger spurious permission fetches. In a DM
  // either participant may pin; deleting others' messages is never allowed
  // (own-message delete is handled by `mine` in MessageItem).
  const isDM = serverId === 0;
  const { has } = useChannelPermissions(isDM ? null : channelId);
  const canManageMessages = !isDM && has("manage_messages");
  const canPin = isDM || has("pin_messages");
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const ephemerals = useEphemeralMessages(channelId);
  const readState = useChannelReadState(channelId);
  const { ack } = useReadState();
  // Reactive: true while the user has "Mark[ed] Unread" in THIS channel and not
  // yet navigated away. Drives the re-snap of the frozen read marker below so
  // the NEW divider repositions above the marked message immediately.
  const manuallyUnread = useIsManuallyUnread(channelId);
  // The read marker that anchors the "N new messages since…" banner. The
  // banner counts messages strictly newer than this; the channel's last message
  // sitting above it is what makes the channel "unread".
  const liveLastReadId = readState?.last_read_message_id ?? null;
  // FROZEN read marker for the NEW divider + "N new messages" banner. We snap it
  // once per channel (on first time we see a value for that channel) and keep
  // it stable, so the divider/banner stay anchored where they were when you
  // opened the channel — they do NOT jump or vanish when the deferred ack lands
  // a moment later. Matches Discord, where the NEW line persists for the
  // session even though the channel is marked read shortly after you arrive.
  const snapshotRef = useRef<{ channelId: number; lastReadId: number | null } | null>(
    null,
  );
  if (
    (snapshotRef.current === null || snapshotRef.current.channelId !== channelId) &&
    readState !== undefined
  ) {
    snapshotRef.current = { channelId, lastReadId: liveLastReadId };
  }
  const lastReadId =
    snapshotRef.current?.channelId === channelId
      ? snapshotRef.current.lastReadId
      : liveLastReadId;
  /** True only when there's a real reason to surface "Jump To Present":
   *  - The user explicitly jumped to an old message (pin Jump, reply-chain
   *    jump) and we are now far from the bottom.
   *  - A new message arrived while the user was scrolled away from the bottom.
   *  NEVER set by ordinary upward scrolling — that fired the pill on any
   *  history scroll and was the source of the "shows on normal scroll" bug. */
  const [showOlderPill, setShowOlderPill] = useState(false);
  /** Hides the "N new messages" banner once the user reaches the bottom of the
   *  feed (caught up). Reset per channel. Purely visual — distinct from the ack
   *  that clears the rail/sidebar badge. */
  const [bannerDismissed, setBannerDismissed] = useState(false);
  /** Snapshot of the previous render's message count, so we can detect "a new
   *  message arrived" without comparing to the SWR cache. */
  const prevMessageCountRef = useRef(0);
  const prevChannelIdRef = useRef<number | null>(null);
  // Tracks the deep-link target we've already scrolled to (jump once per target).
  const jumpedTargetRef = useRef<number | null>(null);
  /** Set when a deep-link jump (notification / pin / search) is in flight, so
   *  the channel-open handler does NOT auto-ack — the user is being sent to an
   *  OLD message and the channel must stay unread with the NEW divider visible
   *  until they scroll to the bottom themselves. Cleared once consumed. */
  const pendingJumpRef = useRef(false);
  /** True for a brief window right after a channel open, so the programmatic
   *  scroll-to-bottom doesn't instantly dismiss the "N new messages" banner —
   *  it should dismiss only on a genuine user scroll to the bottom. */
  const justOpenedRef = useRef(false);
  // Transient block/unblock confirmation pill shown at the top of the feed.
  // `seq` re-keys the toast so a rapid second action restarts the animation.
  const [toast, setToast] = useState<{ text: string; seq: number } | null>(null);
  const toastSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  // ── Infinite scroll-up ──────────────────────────────────────────────────
  // `data` is the live "present" page (latest 50, kept fresh by SWR + optimistic
  // sends). Older history is paged in on demand via the `before` cursor and
  // accumulated here (oldest→newest), prepended to the present page for display.
  const [older, setOlder] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const loadingOlderRef = useRef(false);
  const prevScrollHeightRef = useRef(0); // for scroll-anchoring after a prepend

  // Reset paged history whenever the channel OR the deep-link target changes —
  // the around-window fetch is keyed by targetMessageId, so stale older/hasMore
  // must not prepend to the new slice, and jumpedTargetRef must clear so the
  // same target re-jumps when reopened.
  useEffect(() => {
    setOlder([]);
    setHasMore(true);
    loadingOlderRef.current = false;
    jumpedTargetRef.current = null;
  }, [channelId, targetMessageId]);

  // Backend returns newest-first; display oldest→newest, with paged history
  // (already oldest→newest) prepended ahead of the live page.
  const messages = useMemo(() => {
    const present = [...(data ?? [])].reverse();
    return older.length ? [...older, ...present] : present;
  }, [data, older]);
  const refresh = () => mutate(key);

  // Users the current user has blocked / ignored. Runs of consecutive messages
  // from such authors collapse into a single "N blocked/ignored messages — Show"
  // divider (Discord behaviour); each run can be expanded inline. `me` can never
  // be blocked/ignored, so the current user's own messages are never collapsed.
  const { blockedIds } = useBlockedUsers();
  const { ignoredIds } = useIgnoredUsers();
  // Per-run reveal state, keyed by the first message_id of the run (stable).
  const [revealedRuns, setRevealedRuns] = useState<Set<number>>(new Set());
  const toggleRun = useCallback((runKey: number) => {
    setRevealedRuns((prev) => {
      const next = new Set(prev);
      if (next.has(runKey)) next.delete(runKey);
      else next.add(runKey);
      return next;
    });
  }, []);

  // Why a message collapses (block wins over ignore), or null when it renders
  // normally.
  const collapseKindOf = useCallback(
    (userId: number): CollapseKind | null =>
      blockedIds.has(userId) ? "blocked" : ignoredIds.has(userId) ? "ignored" : null,
    [blockedIds, ignoredIds],
  );

  // Collapse the flat message list into render groups: a normal message, or a
  // contiguous run of collapsed-author messages sharing the same kind (a run
  // breaks when the collapse-kind changes, so a blocked run and an adjacent
  // ignored run get their own dividers).
  const renderGroups = useMemo(() => {
    type Group =
      | { kind: "msg"; index: number }
      | { kind: "collapsed"; collapseKind: CollapseKind; indices: number[]; runKey: number };
    const groups: Group[] = [];
    let run: number[] = [];
    let runKind: CollapseKind | null = null;
    const flushRun = () => {
      if (run.length === 0 || runKind === null) return;
      groups.push({
        kind: "collapsed",
        collapseKind: runKind,
        indices: run,
        runKey: messages[run[0]].message_id,
      });
      run = [];
      runKind = null;
    };
    messages.forEach((m, i) => {
      const k = collapseKindOf(m.user_id);
      if (k === null) {
        flushRun();
        groups.push({ kind: "msg", index: i });
      } else {
        if (runKind !== null && runKind !== k) flushRun();
        runKind = k;
        run.push(i);
      }
    });
    flushRun();
    return groups;
  }, [messages, collapseKindOf]);

  // Keyboard-shortcut focus layer (Settings → Keybinds "Messages"). Drives the
  // hover/arrow-key "focused message" and the E/⌫/P/+/R/F/S/⌘C/⌥↵/ESC bindings.
  // ESC returns the caret to the composer via a window event it listens for.
  const orderedIds = useMemo(() => messages.map((m) => m.message_id), [messages]);
  const shortcuts = useMessageShortcuts(orderedIds, () =>
    window.dispatchEvent(new Event("discord:focus-composer")),
  );

  // Fetch the next older page (via `before` cursor) when the user nears the top.
  const loadOlder = useCallback(async () => {
    if (loadingOlderRef.current || !hasMore) return;
    const el = scrollRef.current;
    const present = [...(data ?? [])].reverse();
    const oldestId = (older[0] ?? present[0])?.message_id;
    if (!el || !oldestId) return;
    loadingOlderRef.current = true;
    prevScrollHeightRef.current = el.scrollHeight;
    try {
      const page = await fetcher<Message[]>(
        `${MESSAGE_ENDPOINTS.list(channelId)}?before=${oldestId}&limit=50`,
      );
      if (!page || page.length === 0) {
        setHasMore(false);
      } else {
        const olderAsc = [...page].reverse(); // newest-first → oldest-first
        // Pre-account for the growth so the "new message arrived" effect below
        // doesn't mistake an older-history prepend for a fresh bottom message.
        prevMessageCountRef.current += olderAsc.length;
        setOlder((prev) => [...olderAsc, ...prev]);
        if (page.length < 50) setHasMore(false);
      }
    } catch {
      /* transient — leave hasMore so the user can retry by scrolling */
    } finally {
      loadingOlderRef.current = false;
    }
  }, [channelId, older, data, hasMore]);

  // After older messages prepend, keep the viewport anchored (don't jump).
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && prevScrollHeightRef.current) {
      const delta = el.scrollHeight - prevScrollHeightRef.current;
      if (delta > 0) el.scrollTop += delta;
      prevScrollHeightRef.current = 0;
    }
  }, [older]);

  // Accessibility › Chat Message Display: "compact" renders every message in the
  // IRC-style single-line layout (timestamp + inline name + text, no avatars).
  const { settings: accessibilitySettings } = useUserSettings();
  const compactDisplay = accessibilitySettings.chat_display === "compact";

  // Unread banner — count messages strictly newer than the read marker.
  // Discord's copy is "N new messages since [time]" where [time] is the local
  // clock of the first unread message (the one just after the marker).
  //
  // A message is "unread" for the divider/banner purely by the marker:
  // `message_id > lastReadId` (frozen snapshot). We deliberately do NOT exclude
  // the user's own messages here — in a DM the conversation is mostly your own
  // messages, so an explicit "Mark Unread" on (or just before) one of them must
  // still float the NEW line, and on RE-ENTRY the divider must reappear even
  // though the manual flag has since cleared. The reason your own *just-sent*
  // message never spawns a NEW line is upstream: sending auto-acks the channel
  // (backend + the send re-snap effect below advance the marker past it), so it
  // is never left sitting after the marker — no author filter needed here.
  const isUnreadMsg = useCallback(
    (m: Message) => lastReadId == null || m.message_id > lastReadId,
    [lastReadId],
  );
  const unreadInfo = useMemo(() => {
    // Around-window mode (jump deep-link) shows a non-tail slice — suppress the
    // banner there (origin's guard). Otherwise count via `isUnreadMsg`, which
    // deliberately has NO author filter so an explicit "Mark Unread" on the
    // user's own DM message still floats the NEW line (branch intent).
    if (isAroundWindow) return null;
    const unreadMsgs = messages.filter(isUnreadMsg);
    if (unreadMsgs.length === 0) return null;
    return { count: unreadMsgs.length, since: formatClock(unreadMsgs[0].created_at) };
  }, [messages, isUnreadMsg, isAroundWindow]);

  // The first unread message's id — anchors the inline red "NEW" divider that
  // Discord renders between the last-read and first-unread message. Null when
  // the channel is fully read or only the user's own messages are new (no
  // divider, unless manually marked unread — see `isUnreadMsg`).
  const firstUnreadId = useMemo(() => {
    if (isAroundWindow) return null;
    const firstUnread = messages.find(isUnreadMsg);
    return firstUnread?.message_id ?? null;
  }, [messages, isUnreadMsg, isAroundWindow]);
  // Mirror into a ref so the open-time "is first-unread already visible?" check
  // reads the current value without re-running its effect on every change.
  const firstUnreadIdRef = useRef<number | null>(null);
  firstUnreadIdRef.current = firstUnreadId;

  // Window title `•` prefix when THIS channel is unread — matches Discord's
  // tab/window indicator. A non-null banner means there are unread messages.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const title = document.title;
    const channelUnread = unreadInfo !== null;
    if (channelUnread && !title.startsWith("• ")) {
      document.title = `• ${title}`;
    } else if (!channelUnread && title.startsWith("• ")) {
      document.title = title.slice(2);
    }
  }, [unreadInfo]);

  const jumpToPresent = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  // Scroll to and briefly highlight a message row. The row may not be mounted
  // yet right after a route push (notification deep-link), so retry briefly.
  const scrollToMessage = useCallback((messageId: number) => {
    let tries = 0;
    const tryScroll = () => {
      const row = document.getElementById(`msg-${messageId}`);
      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.classList.add(styles.flash);
        window.setTimeout(() => row.classList.remove(styles.flash), 1600);
        return;
      }
      if (tries++ < 20) window.setTimeout(tryScroll, 100);
    };
    tryScroll();
  }, []);

  // The newest message in the feed — what we ack the channel up to when the
  // user scrolls to the bottom (ack-on-scroll-to-bottom, per Discord).
  const newestMessageId = messages.length > 0 ? messages[messages.length - 1].message_id : null;

  // Ack the channel up to the newest message once the user reaches the bottom.
  // `ack` itself no-ops when the marker is already current with no mentions, so
  // calling it on every bottom-reach is cheap.
  const ackBottom = useCallback(() => {
    // In around-window mode the "bottom" is the slice's newest message, not the
    // channel's — acking here would mark the channel read short of its real tail.
    if (isAroundWindow) return;
    if (newestMessageId != null) void ack(channelId, newestMessageId);
  }, [ack, channelId, newestMessageId, isAroundWindow]);

  // Keep the latest (channel, newestMessageId, ack) in a ref so the ack timers
  // below read fresh values without re-subscribing.
  const ackInfoRef = useRef({ ack, channelId, newestMessageId });
  ackInfoRef.current = { ack, channelId, newestMessageId };

  // Discord-style ack: after a short dwell on the channel, mark it read so the
  // rail / sidebar unread badge clears — but the NEW divider + "N new messages"
  // banner stay put because they read the FROZEN snapshot above, not the live
  // marker. Also ack on leave (cleanup) as a safety net for quick switches that
  // beat the timer. A pending deep-link jump suppresses the dwell-ack so a
  // notification-opened old message stays unread until the user catches up.
  useEffect(() => {
    // message — don't auto-ack on dwell; the channel stays unread until they
    // scroll to the present themselves. Same for an around-window deep-link:
    // the feed isn't the channel tail, so acking its newest would under-ack.
    if (isAroundWindow || pendingJumpRef.current || hasPendingJump(channelId)) return;
    // The DWELL timer always fires: staying ~1.5s means you read the channel, so
    // it marks read and clears any "Mark Unread" hold — exactly like a normal
    // incoming notification clearing on visit. `ack` itself drops the manual
    // flag (see lib/unread). The ON-LEAVE cleanup, however, is suppressed for a
    // manually-unread channel: marking unread then immediately leaving must NOT
    // trip the safety-net ack, or the rewind is wiped before you revisit.
    const timer = window.setTimeout(() => {
      const { ack: a, channelId: cid, newestMessageId: nid } = ackInfoRef.current;
      if (nid != null) void a(cid, nid);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      const { ack: a, channelId: cid, newestMessageId: nid } = ackInfoRef.current;
      if (nid != null && !isManuallyUnread(cid)) void a(cid, nid);
    };
  }, [channelId, isAroundWindow]);

  // Scroll DISMISSES the pill and ACKS when the present is reached. Reaching the
  // present (within NEAR_BOTTOM_PX of the bottom) means the user has caught up.
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - (el.scrollTop + el.clientHeight);
    if (distance < NEAR_BOTTOM_PX) {
      // Reaching the present dismisses the "older messages" pill AND the
      // "N new messages" banner (the user has caught up) — but NOT the
      // programmatic scroll-to-bottom right after opening (justOpenedRef),
      // so the banner is still visible on open. We do NOT ack here — the dwell
      // timer / on-leave path own the read-marker advance.
      setShowOlderPill(false);
      if (!justOpenedRef.current) setBannerDismissed(true);
    }
    // Near the top → page in older history (infinite scroll-up).
    if (el.scrollTop < 200) void loadOlder();
  }, [loadOlder]);

  // Auto-scroll to the present on length change (messages or ephemerals) only
  // when the user was already there. If they're reading history and a new
  // message arrives, surface the pill instead of yanking them down.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const prev = prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    const distance = el.scrollHeight - (el.scrollTop + el.clientHeight);
    if (distance < NEAR_BOTTOM_PX) {
      bottomRef.current?.scrollIntoView();
    } else if (messages.length > prev) {
      // New message landed while the user was scrolled up — Discord-style
      // "new messages while you were away" affordance.
      setShowOlderPill(true);
    }
  }, [messages.length, ephemerals.length]);

  // Sending a message catches you up (Discord clears the NEW divider + banner
  // the moment you post). When the newest message is the current user's own,
  // re-snap the frozen read marker to it so `firstUnreadId`/`unreadInfo` go
  // null and both the divider and the "N new messages" banner disappear.
  const prevNewestIdRef = useRef<number | null>(null);
  useEffect(() => {
    const prevNewest = prevNewestIdRef.current;
    prevNewestIdRef.current = newestMessageId;
    if (newestMessageId == null || newestMessageId === prevNewest) return;
    const newest = messages[messages.length - 1];
    if (newest && newest.user_id === me && snapshotRef.current?.channelId === channelId) {
      snapshotRef.current = { channelId, lastReadId: newestMessageId };
      setBannerDismissed(true);
    }
  }, [newestMessageId, messages, me, channelId]);

  // "Mark Unread" rewinds the live server marker, but the divider/banner read
  // the FROZEN snapshot taken on open (which still points at the newest
  // message). Re-snap the frozen marker to the rewound live value so the NEW
  // divider jumps up to sit above the message the user just marked, the banner
  // re-appears, and it all stays put (the manual flag suppresses the dwell-ack)
  // until they leave or catch up.
  useEffect(() => {
    if (!manuallyUnread || snapshotRef.current?.channelId !== channelId) return;
    const frozen = snapshotRef.current.lastReadId;
    // Only react to a genuine rewind (live marker moved backwards below the
    // frozen one, or down to "never read"). Forward moves are normal acks.
    if (frozen != null && (liveLastReadId == null || liveLastReadId < frozen)) {
      snapshotRef.current = { channelId, lastReadId: liveLastReadId };
      setBannerDismissed(false);
    }
  }, [manuallyUnread, liveLastReadId, channelId]);

  // Reset to the present when the active channel changes. Opening a channel
  // scrolls to the newest message but does NOT ack — the unread marker + count
  // persist while you're viewing, and only clear when you leave (see the
  // ack-on-leave cleanup above). Two deep-link paths skip the bottom-scroll: a
  // `targetMessageId` (URL /channels/g/c/<mid>) is handled by the jump effect
  // below, and a pending in-app jump (notification / pin / search) sends the
  // user to an old message instead of the bottom.
  useEffect(() => {
    if (prevChannelIdRef.current === channelId) return;
    if (messages.length === 0) return; // messages not loaded yet — wait
    prevChannelIdRef.current = channelId;
    // NOTE: the manual-unread flag is intentionally NOT cleared on navigation —
    // it persists (localStorage) so a "Mark[ed] Unread" channel stays unread
    // across visits, exactly like a real notification, until the user genuinely
    // catches up (scroll-to-bottom / "Mark as Read" / send). See lib/manualUnread.
    setShowOlderPill(false);
    setBannerDismissed(false);
    // Suppress the open-scroll's auto-dismiss for a beat so the banner shows on
    // open; a genuine user scroll-to-bottom after this dismisses it.
    justOpenedRef.current = true;
    window.setTimeout(() => {
      justOpenedRef.current = false;
    }, 800);
    // Drop expanded blocked/ignored runs from the previous channel.
    setRevealedRuns(new Set());
    prevMessageCountRef.current = messages.length;
    // URL deep-link (/channels/g/c/<mid>): the dedicated jump effect below loads
    // the around-window and scrolls to the target — don't yank to the bottom
    // first.
    if (targetMessageId) return;
    const jumpTo = consumePendingJump(channelId);
    if (jumpTo != null || pendingJumpRef.current) {
      pendingJumpRef.current = false;
      if (jumpTo != null) scrollToMessage(jumpTo);
      return;
    }
    bottomRef.current?.scrollIntoView();
    // If, after settling at the bottom, the first unread message is already
    // visible (the unread block fits on screen with no scrollback needed),
    // there's nothing to "jump up to" — so don't show the banner at all.
    window.setTimeout(() => {
      const el = scrollRef.current;
      if (!el) return;
      const id = firstUnreadIdRef.current;
      const row = id != null ? document.getElementById(`msg-${id}`) : null;
      if (!row) return;
      const cRect = el.getBoundingClientRect();
      const rRect = row.getBoundingClientRect();
      const firstUnreadVisible =
        rRect.top >= cRect.top && rRect.bottom <= cRect.bottom;
      if (firstUnreadVisible) setBannerDismissed(true);
    }, 120);
  }, [channelId, messages.length, scrollToMessage, targetMessageId]);

  // Listen for explicit jump events (pin popover's Jump, search result jump).
  // Same-channel jumps land here live (the list is already mounted). The
  // cross-channel notification jump is bridged via lib/pendingJump and consumed
  // in the channel-switch effect above. After the scroll settles, surface the
  // "Jump To Present" pill if we ended up far from the bottom.
  useEffect(() => {
    function onJump(e: Event) {
      const messageId = (e as CustomEvent<{ messageId?: number }>).detail
        ?.messageId;
      if (messageId != null) scrollToMessage(messageId);
      // In around-window mode "the present" is only the slice's bottom, not the
      // channel tail, so the "Jump To Present" pill would be misleading — its
      // action can't actually reach the live feed. Suppress it here.
      if (isAroundWindow) return;
      window.setTimeout(() => {
        const el = scrollRef.current;
        if (!el) return;
        const distance = el.scrollHeight - (el.scrollTop + el.clientHeight);
        if (distance >= NEAR_BOTTOM_PX) setShowOlderPill(true);
      }, 600);
    }
    window.addEventListener("discord:jumped-to-message", onJump);
    return () => window.removeEventListener("discord:jumped-to-message", onJump);
  }, [scrollToMessage, isAroundWindow]);

  // Block / unblock confirmation pill: a MessageItem fires this event after the
  // mutation succeeds; show the pill for ~2.2s (matching the CSS fade) then
  // clear it.
  useEffect(() => {
    function onToast(e: Event) {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      if (!text) return;
      toastSeqRef.current += 1;
      setToast({ text, seq: toastSeqRef.current });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
    }
    window.addEventListener("discord:relationship-toast", onToast);
    return () => {
      window.removeEventListener("discord:relationship-toast", onToast);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Deep-link jump: once the around-window has loaded, scroll to the target row
  // and flash it (shared highlight). Runs once per target id.
  useEffect(() => {
    if (!targetMessageId || !data) return;
    if (jumpedTargetRef.current === targetMessageId) return;
    const t = window.setTimeout(() => {
      if (jumpToMessage(targetMessageId)) {
        jumpedTargetRef.current = targetMessageId;
      }
    }, 120);
    return () => window.clearTimeout(t);
  }, [targetMessageId, data]);

  // A day-separator pill ("June 1, 2026") shown above the first message of a
  // new local day.
  const dayLabel = (m: Message) => (
    <div className={styles.daySeparator}>
      <span className={styles.dayLabel}>{formatDaySeparator(m.created_at)}</span>
    </div>
  );

  // Render a single message row (no key — callers wrap it in a keyed Fragment).
  const renderItem = (i: number, grouped: boolean) => {
    const m = messages[i];
    return (
      <MessageItem
        message={m}
        channelId={channelId}
        channelName={channelName}
        serverId={serverId}
        me={me}
        grouped={grouped}
        compact={compactDisplay}
        canManageMessages={canManageMessages}
        canPin={canPin}
        refresh={refresh}
        onReply={onReply}
        onForward={onForward}
        onCreateThread={onCreateThread}
        onShowThreads={onShowThreads}
        isOriginalPoster={opOwnerId != null && m.user_id === opOwnerId}
        inForumPost={opOwnerId != null}
        onOpenProfile={onOpenProfile}
        onOpenRole={onOpenRole}
        userMap={userMap}
        onEditGroup={onEditGroup}
        focused={shortcuts.focusedId === m.message_id}
        keyboardFocused={shortcuts.keyboardFocusedId === m.message_id}
        onFocusMessage={shortcuts.focus}
        onBlurMessage={shortcuts.blur}
        registerShortcuts={shortcuts.register}
      />
    );
  };

  return (
    <div className={styles.wrapper}>
    <div
      className={styles.scroll}
      ref={scrollRef}
      onScroll={handleScroll}
      onContextMenu={(e) => {
        // Right-clicking a message row opens that message's menu (handled in
        // MessageItem). Right-clicking empty space in the feed should do
        // nothing — suppress the browser's native context menu so it doesn't
        // appear (matches Discord).
        if (!(e.target as HTMLElement).closest('[id^="msg-"]')) {
          e.preventDefault();
        }
      }}
    >
      {unreadInfo && !bannerDismissed && (
        <UnreadBanner
          text={`${unreadInfo.count} new ${unreadInfo.count === 1 ? "message" : "messages"} since ${unreadInfo.since}`}
          actionLabel="Mark as Read"
          onAction={() => {
            ackBottom();
            jumpToPresent();
          }}
        />
      )}
      {intro ?? (
        <div className={styles.welcome}>
          <div className={styles.welcomeIcon}>
            {isPrivate ? (
              <HashtagLockIcon width={42} height={42} />
            ) : (
              <HashtagIcon width={42} height={42} />
            )}
          </div>
          <h2 className={styles.welcomeTitle}>Welcome to #{channelName}!</h2>
          <p className={styles.welcomeSub}>
            This is the start of the #{channelName}{isPrivate ? <> <strong>private</strong></> : ""} channel.
          </p>
          {(onAddMembers || onEditChannel) && (
            <div className={styles.welcomeActions}>
              {isPrivate && onAddMembers && (
                <button type="button" className={styles.welcomeBtn} onClick={onAddMembers}>
                  <MembersIcon width={16} height={16} />
                  Add members or roles
                </button>
              )}
              {onEditChannel && (
                <button type="button" className={styles.welcomeBtn} onClick={onEditChannel}>
                  <PencilIcon width={16} height={16} />
                  Edit Channel
                </button>
              )}
            </div>
          )}
          {isPrivate && channelOverwrites && channelOverwrites.length > 0 && (
            <ChannelAccessSummary serverId={serverId} overwrites={channelOverwrites} />
          )}
        </div>
      )}

      {isLoading && <p className={styles.status}>Loading messages…</p>}

      {renderGroups.map((g) => {
        if (g.kind === "msg") {
          const i = g.index;
          const m = messages[i];
          const prev = messages[i - 1];
          const showDay = !prev || localDayKey(prev.created_at) !== localDayKey(m.created_at);
          const showNewDivider = m.message_id === firstUnreadId;
          // In a forum post, the Follow/Copy-Link row is injected after the OP
          // (index 0). The first comment (index 1) therefore starts a fresh
          // block — it must show its own avatar/author/time header, never group
          // under the OP across the divider.
          const breaksGroup = afterFirstMessage != null && i === 1;
          return (
            <React.Fragment key={m.message_id}>
              {/* When the first-unread message is also the day's first message,
                  merge the date separator and the NEW divider into one red line:
                  the date sits centered, the red rule runs through it, and the
                  NEW pill caps the right end (Discord parity). */}
              {showDay && showNewDivider ? (
                <div
                  className={`${styles.daySeparator} ${styles.daySeparatorNew}`}
                  role="separator"
                  aria-label="New messages"
                >
                  <span className={styles.dayLabel}>{formatDaySeparator(m.created_at)}</span>
                  <span className={styles.newPill}>NEW</span>
                </div>
              ) : (
                <>
                  {showDay && dayLabel(m)}
                  {showNewDivider && (
                    <div className={styles.newDivider} role="separator" aria-label="New messages">
                      <span className={styles.newPill}>NEW</span>
                    </div>
                  )}
                </>
              )}
              {/* The NEW divider (like a day separator) breaks the author group:
                  the first unread message must render its own avatar/name/time
                  header, never huddle headerless under the message above the
                  red line. */}
              {renderItem(i, !showDay && !showNewDivider && !breaksGroup && isGrouped(m, prev))}
              {i === 0 && afterFirstMessage}
            </React.Fragment>
          );
        }
        // A run of consecutive blocked/ignored-author messages → one divider.
        const first = messages[g.indices[0]];
        const prev = messages[g.indices[0] - 1];
        const showDay = !prev || localDayKey(prev.created_at) !== localDayKey(first.created_at);
        const expanded = revealedRuns.has(g.runKey);
        const divider = (
          <CollapsedMessagesDivider
            kind={g.collapseKind}
            count={g.indices.length}
            expanded={expanded}
            onToggle={() => toggleRun(g.runKey)}
          />
        );
        return (
          <React.Fragment key={`collapsed-${g.runKey}`}>
            {showDay && dayLabel(first)}
            {expanded ? (
              <div className={styles.blockedBand}>
                {divider}
                {g.indices.map((idx, pos) => {
                  const m = messages[idx];
                  const innerPrev = pos > 0 ? messages[g.indices[pos - 1]] : undefined;
                  const innerShowDay =
                    pos > 0 &&
                    !!innerPrev &&
                    localDayKey(innerPrev.created_at) !== localDayKey(m.created_at);
                  return (
                    <React.Fragment key={m.message_id}>
                      {innerShowDay && dayLabel(m)}
                      {renderItem(idx, pos > 0 && isGrouped(m, innerPrev))}
                    </React.Fragment>
                  );
                })}
              </div>
            ) : (
              divider
            )}
          </React.Fragment>
        );
      })}
      {ephemerals.map((eph) => (
        <EphemeralMessage key={eph.id} row={eph} />
      ))}
      <div ref={bottomRef} />
    </div>
      {/* Transient block/unblock confirmation pill, centered at the top of the
          message area. Auto-dismisses after ~2.2s (CSS fade + timer). */}
      {toast && (
        <div className={styles.toastAnchor}>
          <ActionToast key={toast.seq} message={toast.text} />
        </div>
      )}
      {/* Floating "viewing older messages" pill — only surfaces when there's
          an actual reason (explicit jump or new-messages-while-scrolled-up);
          ordinary upward scrolling does NOT trigger it. Click jumps to the
          present. */}
      {showOlderPill && (
        <div className={styles.olderPrompt} role="status">
          <span className={styles.olderPromptText}>You&apos;re Viewing Older Messages</span>
          <button
            type="button"
            className={styles.jumpToPresent}
            onClick={jumpToPresent}
          >
            Jump To Present
          </button>
        </div>
      )}
    </div>
  );
}
