"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { MESSAGE_ENDPOINTS, REACTION_ENDPOINTS } from "@/api/endpoints";
import { useUserSettings } from "@/lib/useUserSettings";
import {
  Attachment,
  Message,
  isImageAttachment,
  isVideoAttachment,
  isLottieSticker,
  isJumboEmoji,
} from "@/lib/discord";
import LottiePlayer from "@/components/common/LottiePlayer";
import { formatClock, formatMessageTimestamp, formatFullTimestamp } from "@/lib/time";
import Tooltip from "@/components/common/Tooltip";
import Avatar from "@/components/common/Avatar";
import Twemoji from "@/components/Twemoji";
import MessageContent, { type MentionUser, type MentionRole } from "@/components/MessageContent";
import InviteEmbed from "@/components/InviteEmbed";
import { parseInviteCode } from "@/lib/invite";
import PollMessage from "@/components/PollMessage";
import EmojiPicker from "@/components/EmojiPicker";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import ReportMessageModal from "@/components/ReportMessageModal";
import ConfirmDangerModal from "@/components/ConfirmDangerModal";
import UserContextMenu from "@/components/UserContextMenu";
import { useFriendNicknames } from "@/lib/useFriendNicknames";
import MessagePreviewCard from "@/components/MessagePreviewCard";
import ImageViewerModal from "@/components/ImageViewerModal";
import { jumpToMessage } from "@/lib/jumpToMessage";
import { useReadState } from "@/lib/unread";
import { useShiftKey } from "@/lib/useShiftKey";
import type { MessageActions } from "@/lib/useMessageShortcuts";
import {
  AddReactionIcon,
  ReplyIcon,
  ForwardIcon,
  MoreIcon,
  FileIcon,
  EditIcon,
  ThreadsIcon,
  JoinArrowIcon,
  PollIcon,
  PencilIcon,
  CheckCircleIcon,
  CreateThreadIcon,
  AppsIcon,
  MarkUnreadIcon,
  LinkIcon,
  FlagIcon,
  CopyIcon,
  PinIcon,
  TrashIcon,
  ChevronRightIcon,
  SpeakMessageIcon,
} from "@/components/icons";
import StickerRenderer from "@/components/common/StickerRenderer";
import { useSpeak } from "./useSpeak";
import { useShortcutRegistration } from "./useShortcutRegistration";
import styles from "./MessageItem.module.css";

// Default quick-react emojis shown in the hover bar AND in the message
// context menu's top row (Discord's "frequently used" trio).
const QUICK_REACTIONS: { char: string; name: string }[] = [
  { char: "👍", name: "thumbsup" },
  { char: "🔥", name: "fire" },
  { char: "✅", name: "white_check_mark" },
];

/** Stable empty map for server messages — no friend-nickname overlay there. */
const EMPTY_NICKNAMES: Map<number, string> = new Map();

interface Props {
  message: Message;
  channelId: number;
  /** Channel name (without #) — used in the pin-confirm modal copy. */
  channelName?: string;
  serverId: number;
  me: number;
  /** Hide the avatar/header when this message is grouped under the previous one. */
  grouped: boolean;
  /** IRC-style compact layout — inline `[time] author: message` per line. */
  compact?: boolean;
  /** Current user's effective `manage_messages` perm in this channel (computed
   *  once in MessageList; true for owner/admin). Gates Delete on others' msgs. */
  canManageMessages: boolean;
  /** Current user's effective `pin_messages` perm in this channel. Gates the
   *  Pin/Unpin action everywhere it appears. */
  canPin: boolean;
  refresh: () => void;
  onReply: (m: Message) => void;
  onForward: (m: Message) => void;
  onCreateThread: (starterMessageId: number) => void;
  /** Open the channel's Threads popover (the "See all threads" link). */
  onShowThreads?: () => void;
  /** In a forum post, mark the original poster's messages with an "OP" badge. */
  isOriginalPoster?: boolean;
  /** True when this message is inside a forum post — hides "Create Thread"
   *  (you can't branch a thread off a forum reply). */
  inForumPost?: boolean;
  /** Open the user-profile popout anchored to the clicked avatar / name. */
  onOpenProfile?: (rect: DOMRect, user: ProfilePopoutUser) => void;
  /** Open the role-members popout anchored to a clicked `@role` mention pill. */
  onOpenRole?: (rect: DOMRect, role: MentionRole) => void;
  /**
   * Pre-resolved `<@userId>` lookup for mention pills. Servers leave this
   * undefined — MessageContent fetches guild members itself, so the server
   * nickname drives the mention. DMs pass a map keyed by user id whose `name`
   * already folds in the viewer's private friend nickname (DMChatView builds
   * it), since a DM has no guild membership for MessageContent to fetch.
   */
  userMap?: Map<number, MentionUser>;
  /** Group DM: opens the Edit Group modal from a `group_name_change` system row. */
  onEditGroup?: () => void;
  /** True when this row is the shortcut-focused message (hover / ↑↓ cursor) —
   *  shows the hover background + action bar. */
  focused?: boolean;
  /** True when this row is focused via the ↑/↓ keyboard cursor specifically —
   *  draws the bright-blue focus box (Discord shows it for keyboard nav only). */
  keyboardFocused?: boolean;
  /** Report this row as focused (hover-enter / click). */
  onFocusMessage?: (id: number) => void;
  /** Report this row blurred (hover-leave). */
  onBlurMessage?: (id: number) => void;
  /** Register this row's keyboard-shortcut action set; returns a cleanup. */
  registerShortcuts?: (id: number, actions: MessageActions) => () => void;
  /** Render variant. `"search"` = the Mod View → Server Activity result row:
   *  always ungrouped, no hover toolbar / reactions, just a single Jump
   *  affordance top-right. Defaults to the normal channel-feed row. */
  variant?: "default" | "search";
  /** Jump to this message in its channel (search variant's hover button). */
  onJump?: () => void;
}

/** Minimal user shape the popout needs — a subset of FriendsView's UserSummary. */
export interface ProfilePopoutUser {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_color?: string | null;
  status?: string;
}

/**
 * The author name to render. In a DM the current user's private friend
 * nickname (if set) wins over the author's display name — `dmNicknames` is the
 * map from `useFriendNicknames()`. In a server the caller passes an empty map,
 * so the overlay is a no-op and the server display name shows through.
 * Per-server nickname (`author.nickname`) wins over the global display name
 * (Discord behaviour) before the DM overlay is applied.
 */
function authorName(m: Message, dmNicknames: Map<number, string>): string {
  // Per-server nickname wins over the global display name (Discord behaviour).
  const base = m.author?.nickname ?? m.author?.display_name ?? m.author?.username ?? "Unknown";
  return dmNicknames.get(m.user_id) ?? base;
}


/**
 * Render a user_join line with the author name highlighted in the role color.
 * The backend hands us the line with the author name already substituted in
 * (e.g. "Hydra just slid into the server."); we split on that exact substring
 * to wrap it in a colored span. Falls back to plain text when the name is not
 * found (defensive — should not happen with server-side formatting).
 */
function renderJoinLine(
  text: string,
  name: string,
  color: string | undefined,
): React.ReactNode {
  const idx = text.indexOf(name);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className={styles.systemAuthor} style={color ? { color } : undefined}>
        {name}
      </span>
      {text.slice(idx + name.length)}
    </>
  );
}

export default function MessageItem({
  message,
  channelId,
  channelName,
  serverId,
  me,
  grouped,
  compact: compactProp = false,
  canManageMessages,
  canPin,
  refresh,
  onReply,
  onForward,
  onCreateThread,
  onOpenProfile,
  onOpenRole,
  userMap,
  onEditGroup,
  onShowThreads,
  isOriginalPoster = false,
  inForumPost = false,
  focused = false,
  keyboardFocused = false,
  onFocusMessage,
  onBlurMessage,
  registerShortcuts,
  variant = "default",
  onJump,
}: Props) {
  const isSearch = variant === "search";
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { settings } = useUserSettings();
  // Private friend nicknames overlay the author name in DMs only (serverId 0).
  // In a server we pass an empty map so the server display name shows through.
  const { nicknames } = useFriendNicknames();
  const dmNicknames = serverId === 0 ? nicknames : EMPTY_NICKNAMES;
  // Compact IRC-style layout — honour the prop OR read the setting directly, so
  // a single message renders compact even if the list's prop hasn't refreshed.
  const compact = compactProp || settings.chat_display === "compact";

  const openProfile = (
    e: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
  ) => {
    if (!onOpenProfile || !message.author) return;
    e.stopPropagation();
    // Use the DM-resolved name so the profile popout shows the same nickname
    // as the message row. In server channels dmNicknames is always empty so
    // this resolves to the author's display_name / username unchanged.
    const resolvedName = authorName(message, dmNicknames);
    onOpenProfile(e.currentTarget.getBoundingClientRect(), {
      user_id: message.user_id,
      username: message.author.username,
      display_name: resolvedName,
      avatar_url: message.author.avatar_url,
    });
  };

  // Right-click on the author's username opens Discord's member context menu
  // anchored at the cursor. `stopPropagation` keeps the whole-message menu
  // (the row's own onContextMenu) from also firing. Item behaviour (open
  // profile, mention, DM, role toggling, …) is stubbed for now — this lands
  // the UI; clicking an item just closes the menu.
  const openUserMenu = (e: React.MouseEvent<HTMLElement>) => {
    if (!message.author) return;
    e.preventDefault();
    e.stopPropagation();
    setUserMenu({ x: e.clientX, y: e.clientY });
  };

  // Clicking a `<@userId>` mention chip opens the same popout. The mention
  // lookup carries the popout fields (user_id/username/…), resolved from the
  // guild member list inside MessageContent.
  const handleMentionClick = (rect: DOMRect, u: MentionUser) => {
    if (!onOpenProfile || u.user_id === undefined) return;
    onOpenProfile(rect, {
      user_id: u.user_id,
      username: u.username ?? u.name,
      display_name: u.display_name ?? null,
      avatar_url: u.avatar_url ?? null,
      banner_color: u.banner_color ?? null,
      status: u.status,
    });
  };
  // Clicking a `<@&roleId>` role pill opens the role-members popout.
  const handleRoleClick = (rect: DOMRect, r: MentionRole) => {
    if (!onOpenRole) return;
    onOpenRole(rect, r);
  };
  // Shift held while hovering → swap the default action bar (quick reactions
  // + edit + forward + more) for the extended set that mirrors the right-
  // click menu. Matches Discord's "shift to reveal" UX.
  const shiftHeld = useShiftKey();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  // Right-click menu anchored to the author's username (distinct from the
  // whole-message menu above) — Discord's member context menu.
  const [userMenu, setUserMenu] = useState<{ x: number; y: number } | null>(null);
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content ?? "");
  const [waving, setWaving] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [unpinOpen, setUnpinOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [viewerAttachment, setViewerAttachment] = useState<Attachment | null>(null);

  const mine = message.user_id === me;
  const { markUnread } = useReadState();

  // Invite link in the body → render an invite-embed card below the text
  // (Discord auto-embeds discord.gg / /invite/ links).
  const inviteCode = parseInviteCode(message.content);

  async function toggleReaction(emoji: string, me_reacted: boolean) {
    const seg = encodeURIComponent(emoji);
    await mutationFetcher(REACTION_ENDPOINTS.me(channelId, message.message_id, seg), {
      method: me_reacted ? "DELETE" : "PUT",
    });
    refresh();
  }

  async function addReaction(char: string) {
    setPicker(null);
    await mutationFetcher(
      REACTION_ENDPOINTS.me(channelId, message.message_id, encodeURIComponent(char)),
      { method: "PUT" },
    );
    refresh();
  }

  function copy(text: string) {
    void navigator.clipboard?.writeText(text);
  }

  // Speak Message — reads the text aloud via the browser SpeechSynthesis API.
  const speak = useSpeak(message.content);

  // Open the emoji picker anchored to this row (used by the "+" / Add Reaction
  // keyboard shortcut, which has no pointer coordinates). Anchors to the row's
  // own DOM rect so the picker appears beside the focused message.
  function openPickerAtRow() {
    const el = document.getElementById(`msg-${message.message_id}`);
    const rect = el?.getBoundingClientRect();
    setPicker(rect ? { x: rect.right - 40, y: rect.top } : { x: 200, y: 200 });
  }

  async function saveEdit() {
    setEditing(false);
    if (draft.trim() === (message.content ?? "")) return;
    await mutationFetcher(MESSAGE_ENDPOINTS.update(channelId, message.message_id), {
      method: "PATCH",
      body: { content: draft },
    });
    refresh();
  }

  async function deleteMessage() {
    await mutationFetcher(MESSAGE_ENDPOINTS.delete(channelId, message.message_id), {
      method: "DELETE",
    });
    refresh();
  }

  // Performs the actual pin/unpin mutation. `requestPin` below gates this
  // behind the unpin-confirm modal; this never prompts.
  async function doTogglePin() {
    await mutationFetcher(MESSAGE_ENDPOINTS.pin(channelId, message.message_id), {
      method: message.is_pinned ? "DELETE" : "PUT",
    });
    refresh();
    await mutate(MESSAGE_ENDPOINTS.pins(channelId));
  }

  // Pin/unpin entry point used by every trigger (keyboard `P`, hover bar,
  // context menu). Discord confirms BOTH actions with their own dialog —
  // "Pin It. Pin It Good." for pinning, "Unpin Message" for unpinning. Holding
  // Shift skips the confirm (matches the delete-message PROTIP).
  function requestPin(skipConfirm = false) {
    if (skipConfirm) {
      void doTogglePin();
      return;
    }
    if (message.is_pinned) setUnpinOpen(true);
    else setPinOpen(true);
  }

  // Wave-to-say-hi: posts the previewed sticker as a single-attachment
  // message, mirroring how the Stickers picker sends. The previewed sticker
  // and the sent sticker are the same — the backend pre-picks it
  // deterministically. The `reply_to_message_id` points back at the join row
  // so the serializer tags the result as a `wave` reference and the channel
  // feed draws an L-shape connector linking the sticker to the join.
  async function sendWaveSticker() {
    if (waving) return;
    const wave = message.join_notice?.wave_sticker;
    if (!wave) return;
    setWaving(true);
    try {
      const isLottie = wave.format === "lottie";
      await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
        method: "POST",
        body: {
          content: null,
          reply_to_message_id: message.message_id,
          attachments: [
            {
              file_url: wave.asset,
              file_name: `${wave.name}.${isLottie ? "json" : "png"}`,
              file_size: null,
              mime_type: isLottie ? "application/json" : "image/png",
              width: 160,
              height: 160,
              description: wave.name,
            },
          ],
        },
      });
      refresh();
    } finally {
      setWaving(false);
    }
  }

  // This row's keyboard-shortcut actions, gated exactly like the context menu:
  // edit own-only, delete own-or-manage, pin needs the perm, copy/speak need
  // text. Absent entries make the shortcut a no-op. Registration lives in
  // useShortcutRegistration (ref-backed proxy, runs once per message id).
  const actions: MessageActions = {
    reply: () => onReply(message),
    forward: () => onForward(message),
    react: openPickerAtRow,
    markUnread: () => void markUnread(channelId, message.message_id, serverId),
  };
  if (mine) actions.edit = () => setEditing(true);
  if (mine || canManageMessages) actions.remove = () => setDeleteOpen(true);
  if (canPin) actions.pin = () => requestPin();
  if (message.content) {
    actions.copyText = () => copy(message.content as string);
    actions.speak = speak;
  }
  // The "search" variant (Mod View result rows) is read-only — only a Jump
  // affordance. Don't register message shortcuts or open the mutation context
  // menu, so reply/react/pin/delete entry points stay off this surface.
  useShortcutRegistration(
    message.message_id,
    isSearch ? {} : actions,
    isSearch ? undefined : registerShortcuts,
  );

  function openMenu(e: React.MouseEvent) {
    if (isSearch) return;
    e.preventDefault();
    const x = e.clientX;
    const y = e.clientY;
    // Shift held when opening means "skip Delete confirm" — captured at
    // open-time so the menu items only need to read it, not the live event.
    const shiftHeld = e.shiftKey;

    // Submenu for "Add Reaction": the same three quick reactions as the top
    // row, plus "View More" which opens the full emoji picker.
    const reactionSubmenu: MenuItem[] = [
      ...QUICK_REACTIONS.map((q) => ({
        label: `:${q.name}:`,
        onClick: () => void addReaction(q.char),
        trailingNode: <Twemoji char={q.char} size={20} />,
      })),
      {
        label: "View More",
        onClick: () => setPicker({ x, y }),
        trailingIcon: AddReactionIcon,
      },
    ];

    const items: MenuItem[] = [
      { label: "Add Reaction", submenu: reactionSubmenu },
    ];

    // Own-only: Edit Message sits right after Add Reaction in real Discord.
    if (mine) {
      items.push({
        label: "Edit Message",
        separator: true,
        onClick: () => setEditing(true),
        trailingIcon: EditIcon,
      });
    }

    // — section divider above Reply (only when no own-only Edit was added,
    // otherwise the Edit row already opened a separator) —
    items.push({
      label: "Reply",
      separator: !mine,
      onClick: () => onReply(message),
      trailingIcon: ReplyIcon,
    });
    items.push({ label: "Forward", onClick: () => onForward(message), trailingIcon: ForwardIcon });
    // "Create Thread" doesn't apply inside a forum post — the post is already a
    // thread and Discord omits it there.
    if (!inForumPost) {
      items.push({
        label: "Create Thread",
        onClick: () => onCreateThread(message.message_id),
        trailingIcon: CreateThreadIcon,
      });
    }

    // — Copy Text + Pin Message section —
    // Copy Text shows whenever there's text; Pin/Unpin shows only when the user
    // has `pin_messages` (owner/admin → always).
    if (message.content) {
      items.push({
        label: "Copy Text",
        separator: true,
        onClick: () => copy(message.content as string),
        trailingIcon: CopyIcon,
      });
      if (canPin) {
        items.push({
          label: message.is_pinned ? "Unpin Message" : "Pin Message",
          onClick: () => requestPin(shiftHeld),
          trailingIcon: PinIcon,
        });
      }
    } else if (canPin) {
      // No text content (attachment / sticker only) — Pin Message sits alone in
      // this section, so apply the separator here.
      items.push({
        label: message.is_pinned ? "Unpin Message" : "Pin Message",
        separator: true,
        onClick: () => requestPin(shiftHeld),
        trailingIcon: PinIcon,
      });
    }

    // — Apps / Mark Unread / Copy Message Link section —
    items.push({ label: "Apps", separator: true, disabled: true, trailingIcon: AppsIcon });
    items.push({
      label: "Mark Unread",
      onClick: () => void markUnread(channelId, message.message_id, serverId),
      trailingIcon: MarkUnreadIcon,
    });
    items.push({
      label: "Copy Message Link",
      disabled: true,
      trailingIcon: LinkIcon,
    });
    // Speak Message — reads the text aloud via the browser's SpeechSynthesis
    // API (no backend). Only meaningful when the message carries text.
    if (message.content) {
      items.push({
        label: "Speak Message",
        onClick: () => speak(),
        trailingIcon: SpeakMessageIcon,
      });
    }

    // — Final danger section — Discord's permission rules:
    //   • own message            → Delete (you can't report yourself)
    //   • other's msg + manage_messages → Delete + Report
    //   • other's msg, no perm   → Report only
    // Delete is gated on `mine || canManageMessages`; both come from the user's
    // effective channel-level permissions (computed once in MessageList). The
    // shift-click bypass on Delete is preserved.
    if (mine || canManageMessages) {
      items.push({
        label: "Delete Message",
        separator: true,
        danger: true,
        // Shift+right-click bypasses the confirm modal — Discord's "PROTIP".
        onClick: () => (shiftHeld ? void deleteMessage() : setDeleteOpen(true)),
        trailingIcon: TrashIcon,
      });
    }
    if (!mine) {
      items.push({
        label: "Report Message",
        danger: true,
        onClick: () => setReportOpen(true),
        trailingIcon: FlagIcon,
      });
    }

    setMenu({ x, y, items });
  }

  const ref = message.referenced_message;

  // Hover sets this row as the shortcut-focused message; leaving clears it
  // (clear is keyed by id so a fast hover→next-row doesn't wipe the new focus).
  // Applied to every row root so the keyboard shortcuts work on system rows too.
  const rowFocusHandlers = {
    onMouseEnter: () => onFocusMessage?.(message.message_id),
    onMouseLeave: () => onBlurMessage?.(message.message_id),
  };
  const focusedCls = `${focused ? styles.focused : ""} ${keyboardFocused ? styles.keyboardFocused : ""}`;

  // Hover action bar (quick reactions + Add Reaction + Edit/Reply + Forward +
  // More). Shared across every render branch so the bar also appears on
  // system rows (user_join / thread_starter / poll_result) — Discord shows
  // the bar there too. Shift held swaps to the extended set that mirrors the
  // right-click menu (Copy Link / Mark Unread / Pin | Thread / React / Reply
  // / Forward / Delete-or-Report).
  const hoverActions = isSearch ? (
    onJump ? (
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.jumpBtn}
          aria-label="Jump"
          onClick={onJump}
        >
          Jump
        </button>
      </div>
    ) : null
  ) : (
    <div className={styles.actions}>
      {shiftHeld ? (
        <>
          <button
            className={styles.action}
            aria-label="Copy Link"
            onClick={() =>
              copy(`${location.origin}/channels/${serverId}/${channelId}/${message.message_id}`)
            }
          >
            <LinkIcon width={20} height={20} />
          </button>
          <button
            className={styles.action}
            aria-label="Mark Unread"
            onClick={() => void markUnread(channelId, message.message_id, serverId)}
          >
            <MarkUnreadIcon width={20} height={20} />
          </button>
          {canPin && (
            <button
              className={styles.action}
              aria-label={message.is_pinned ? "Unpin Message" : "Pin Message"}
              onClick={(e) => requestPin(e.shiftKey)}
            >
              <PinIcon width={20} height={20} />
            </button>
          )}
          <span className={styles.actionsSeparator} aria-hidden="true" />
          {/* "Create Thread" is omitted inside a forum post (the post is
              already a thread) — mirrors the context-menu gate above. */}
          {!inForumPost && (
            <button
              className={styles.action}
              aria-label="Create Thread"
              onClick={() => onCreateThread(message.message_id)}
            >
              <CreateThreadIcon width={20} height={20} />
            </button>
          )}
          <button
            className={styles.action}
            aria-label="Add Reaction"
            onClick={(e) => setPicker({ x: e.clientX, y: e.clientY })}
          >
            <AddReactionIcon width={20} height={20} />
          </button>
          <button
            className={styles.action}
            aria-label="Reply"
            onClick={() => onReply(message)}
          >
            <ReplyIcon width={20} height={20} />
          </button>
          <button
            className={styles.action}
            aria-label="Forward"
            onClick={() => onForward(message)}
          >
            <ForwardIcon width={20} height={20} />
          </button>
          {mine || canManageMessages ? (
            <button
              className={`${styles.action} ${styles.actionDanger}`}
              aria-label="Delete Message"
              onClick={() => void deleteMessage()}
            >
              <TrashIcon width={20} height={20} />
            </button>
          ) : (
            <button
              className={`${styles.action} ${styles.actionDanger}`}
              aria-label="Report Message"
              onClick={() => setReportOpen(true)}
            >
              <FlagIcon width={20} height={20} />
            </button>
          )}
        </>
      ) : (
        <>
          {QUICK_REACTIONS.map((q) => (
            <button
              key={q.char}
              className={styles.action}
              aria-label={`React with :${q.name}:`}
              onClick={() => void addReaction(q.char)}
            >
              <Twemoji char={q.char} size={20} />
            </button>
          ))}
          <button
            className={styles.action}
            aria-label="Add Reaction"
            onClick={(e) => setPicker({ x: e.clientX, y: e.clientY })}
          >
            <AddReactionIcon width={20} height={20} />
          </button>
          {mine ? (
            <button className={styles.action} aria-label="Edit" onClick={() => setEditing(true)}>
              <EditIcon width={20} height={20} />
            </button>
          ) : (
            <button className={styles.action} aria-label="Reply" onClick={() => onReply(message)}>
              <ReplyIcon width={20} height={20} />
            </button>
          )}
          <button className={styles.action} aria-label="Forward" onClick={() => onForward(message)}>
            <ForwardIcon width={20} height={20} />
          </button>
          <button className={styles.action} aria-label="More" onClick={openMenu}>
            <MoreIcon width={20} height={20} />
          </button>
        </>
      )}
    </div>
  );

  // Portals — context menu, emoji picker, and confirm modals. Shared across
  // every render branch (system rows + normal message rows) so right-clicking
  // a user_join / thread_starter / poll_result system row also opens the menu.
  const portals = (
    <>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menu.items}
          onClose={() => setMenu(null)}
          minWidth={220}
          topSlot={
            <div className={styles.menuQuickReactions}>
              {QUICK_REACTIONS.map((q) => (
                <button
                  key={q.char}
                  type="button"
                  className={styles.menuQuickReact}
                  aria-label={`Add Reaction: ${q.name}`}
                  onClick={() => {
                    void addReaction(q.char);
                    setMenu(null);
                  }}
                >
                  <Twemoji char={q.char} size={20} />
                </button>
              ))}
            </div>
          }
        />
      )}
      {userMenu && message.author && (
        <UserContextMenu
          x={userMenu.x}
          y={userMenu.y}
          serverId={serverId}
          isSelf={mine}
          surface="chat"
          channelId={channelId}
          user={{
            user_id: message.user_id,
            username: message.author.username,
            display_name: message.author.display_name,
            avatar_url: message.author.avatar_url,
          }}
          onOpenProfile={(rect, u) => onOpenProfile?.(rect, u)}
          onClose={() => setUserMenu(null)}
        />
      )}
      {picker && (
        <EmojiPicker
          onSelect={addReaction}
          onClose={() => setPicker(null)}
          style={{
            left: Math.max(8, Math.min(picker.x, window.innerWidth - 498 - 8)),
            top: Math.max(8, Math.min(picker.y, window.innerHeight - 509 - 8)),
          }}
        />
      )}
      <ReportMessageModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        onConfirm={() => setReportOpen(false)}
        preview={{
          avatarUrl: message.author?.avatar_url ?? null,
          author: authorName(message, dmNicknames),
          authorColor: message.author?.color ?? undefined,
          timestamp: formatMessageTimestamp(message.created_at),
          content: message.content ?? "—",
        }}
      />
      <ConfirmDangerModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          setDeleteOpen(false);
          void deleteMessage();
        }}
        title="Delete Message"
        body="Are you sure you want to delete this message?"
        previewNode={<MessagePreviewCard message={message} />}
        cancelLabel="Cancel"
        dangerLabel="Delete"
      />
      <ConfirmDangerModal
        isOpen={pinOpen}
        onClose={() => setPinOpen(false)}
        onConfirm={() => {
          setPinOpen(false);
          void doTogglePin();
        }}
        title="Pin It. Pin It Good."
        body={
          <>
            Hey, just double-checking that you want to pin this message to{" "}
            <strong>#{channelName ?? "this channel"}</strong> for posterity and greatness?
          </>
        }
        previewNode={<MessagePreviewCard message={message} />}
        confirmVariant="brand"
        cancelLabel="Cancel"
        dangerLabel="Oh yeah. Pin it"
      />
      <ConfirmDangerModal
        isOpen={unpinOpen}
        onClose={() => setUnpinOpen(false)}
        onConfirm={() => {
          setUnpinOpen(false);
          void doTogglePin();
        }}
        title="Unpin Message"
        body="You sure you want to remove this pinned message?"
        previewNode={<MessagePreviewCard message={message} />}
        hint={
          <>
            You can hold down <strong>shift</strong> when clicking{" "}
            <strong>unpin message</strong> to bypass this confirmation entirely.
          </>
        }
        cancelLabel="Cancel"
        dangerLabel="Remove it please!"
      />
      <ImageViewerModal
        isOpen={viewerAttachment !== null}
        onClose={() => setViewerAttachment(null)}
        imageUrl={viewerAttachment?.file_url ?? ""}
        alt={viewerAttachment?.description ?? viewerAttachment?.file_name ?? undefined}
        fileName={viewerAttachment?.file_name ?? undefined}
        width={viewerAttachment?.width ?? null}
        height={viewerAttachment?.height ?? null}
        authorName={authorName(message, dmNicknames)}
        authorAvatarUrl={message.author?.avatar_url ?? null}
        authorSeed={message.user_id}
        authorColor={message.author?.color ?? null}
        timestamp={message.created_at}
        onForward={() => {
          setViewerAttachment(null);
          onForward(message);
        }}
      />
    </>
  );

  // Thread starter — system line + inline card. Rendered inline under a real
  // message (thread created from a message) or as a standalone system row.
  // Suppressed for a forum post's OP message: the post IS the thread, so the
  // "started a thread … See all threads" line + card would be self-referential.
  const threadBlock = message.thread && !isOriginalPoster ? (
    <div className={styles.threadBlock}>
      <span className={styles.threadConnector} aria-hidden="true" />
      <div className={styles.threadStarterLine}>
        <ThreadsIcon width={18} height={18} className={styles.threadStarterIcon} />
        <span className={styles.threadStarterText}>
          <span className={styles.threadStarterName}>{authorName(message, dmNicknames)}</span> started a thread:{" "}
          <strong className={styles.threadStarterLink}>{message.thread.name}</strong>. See all{" "}
          <button type="button" className={styles.threadStarterLink} onClick={onShowThreads}>
            threads
          </button>
          .<span className={styles.threadStarterTime}>{formatClock(message.created_at)}</span>
        </span>
      </div>
      <button
        type="button"
        className={styles.threadCard}
        onClick={() =>
          router.push(`/channels/${serverId}/${channelId}/threads/${message.thread!.channel_id}`)
        }
      >
        <div className={styles.threadCardTop}>
          <span className={styles.threadName}>{message.thread.name}</span>
          <span className={styles.threadCount}>
            {message.thread.message_count}{" "}
            {message.thread.message_count === 1 ? "Message" : "Messages"} ›
          </span>
        </div>
        <span className={styles.threadPreview}>
          {message.thread.last_message
            ? `${message.thread.last_message.author}: ${message.thread.last_message.content}`
            : "There are no recent messages in this thread."}
        </span>
      </button>
    </div>
  ) : null;

  // A standalone "started a thread" system message (thread created without an
  // anchor message) renders only the thread block — no avatar / header / body.
  // If the thread was deleted (`message.thread` is now absent), drop the row
  // entirely rather than render an empty placeholder.
  if (message.message_type === "thread_starter") {
    // No block to show (no thread, or suppressed for a forum-post OP) → render
    // nothing rather than an empty thread-starter row.
    if (!threadBlock) return null;
    return (
      <>
        <div
          id={`msg-${message.message_id}`}
          className={`${styles.row} ${styles.threadStarterRow} ${focusedCls}`}
          onContextMenu={openMenu}
          {...rowFocusHandlers}
        >
          {threadBlock}
          {hoverActions}
        </div>
        {portals}
      </>
    );
  }

  // group_name_change — pencil icon + "X changed the group name: Y." with an
  // inline "Edit Group" link that opens the Edit Group modal (group DMs only).
  if (message.message_type === "group_name_change") {
    return (
      <>
        <div
          id={`msg-${message.message_id}`}
          className={`${styles.row} ${styles.systemRow} ${focusedCls}`}
          onContextMenu={openMenu}
          {...rowFocusHandlers}
        >
          <div className={styles.systemLine}>
            <PencilIcon className={styles.systemPencil} width={18} height={18} />
            <span className={styles.systemText}>
              <span className={styles.systemAuthor}>{authorName(message, dmNicknames)}</span>{" "}
              changed the group name: <strong>{message.content}</strong>.{" "}
              {onEditGroup && (
                <button type="button" className={styles.editGroupLink} onClick={onEditGroup}>
                  Edit Group
                </button>
              )}
            </span>
            <Tooltip label={formatFullTimestamp(message.created_at)} position="top">
              <span className={styles.systemTime}>{formatClock(message.created_at)}</span>
            </Tooltip>
          </div>
          {hoverActions}
        </div>
        {portals}
      </>
    );
  }

  // user_join — green arrow + rotating "X just slid into the server" copy +
  // "Wave to say hi!" sticker button. The line text is pre-resolved by the
  // backend (server-side hash-pick) so the same row always reads the same.
  if (message.message_type === "user_join") {
    const notice = message.join_notice;
    const wave = notice?.wave_sticker;
    const authorColor = message.author?.color ?? undefined;
    return (
      <>
        <div
          id={`msg-${message.message_id}`}
          className={`${styles.row} ${styles.systemRow} ${focusedCls}`}
          onContextMenu={openMenu}
          {...rowFocusHandlers}
        >
          <div className={styles.systemLine}>
            <JoinArrowIcon className={styles.joinArrow} width={18} height={18} />
            <span className={styles.systemText}>
              {notice ? (
                renderJoinLine(notice.text, authorName(message, dmNicknames), authorColor)
              ) : (
                <>
                  <span className={styles.systemAuthor} style={authorColor ? { color: authorColor } : undefined}>
                    {authorName(message, dmNicknames)}
                  </span>{" "}
                  joined the server.
                </>
              )}
            </span>
            <Tooltip label={formatFullTimestamp(message.created_at)} position="top">
              <span className={styles.systemTime}>{formatClock(message.created_at)}</span>
            </Tooltip>
          </div>
          {wave && (
            <button
              type="button"
              className={styles.waveButton}
              onClick={() => void sendWaveSticker()}
              aria-label={`Wave to say hi to ${authorName(message, dmNicknames)}`}
            >
              <span className={styles.waveSticker}>
                <StickerRenderer asset={wave.asset} format={wave.format as "lottie" | "png" | "apng" | "gif"} size={32} alt={wave.name} />
              </span>
              <span className={styles.waveLabel}>Wave to say hi!</span>
            </button>
          )}
          {hoverActions}
        </div>
        {portals}
      </>
    );
  }

  // poll_result — closed-poll system row. Orange-tinted background, header
  // line "X's poll <Q> has closed. <time>", and a card with the winning
  // answer + "View Poll" link that jumps to the original poll message.
  if (message.message_type === "poll_result") {
    const snap = message.poll_result;
    const authorColor = message.author?.color ?? undefined;
    return (
      <>
        <div
          id={`msg-${message.message_id}`}
          className={`${styles.row} ${styles.systemRow} ${styles.pollResultRow} ${focusedCls}`}
          onContextMenu={openMenu}
          {...rowFocusHandlers}
        >
          <div className={styles.systemLine}>
            <PollIcon className={styles.pollResultIcon} width={20} height={20} />
            <span className={styles.systemText}>
              <span className={styles.systemAuthor} style={authorColor ? { color: authorColor } : undefined}>
                {authorName(message, dmNicknames)}
              </span>
              <span className={styles.pollResultPossessive}>’s poll </span>
              <strong className={styles.pollResultQuestion}>{snap?.question_text ?? "—"}</strong>
              <span> has closed.</span>
            </span>
            <Tooltip label={formatFullTimestamp(message.created_at)} position="top">
              <span className={styles.systemTime}>{formatClock(message.created_at)}</span>
            </Tooltip>
          </div>
          {snap && (
            <div className={styles.pollResultCard}>
              <div className={styles.pollResultAnswer}>
                {snap.winning_answer ? (
                  <>
                    {snap.winning_answer.emoji && (
                      <span className={styles.pollResultEmoji}>{snap.winning_answer.emoji}</span>
                    )}
                    <span className={styles.pollResultAnswerText}>{snap.winning_answer.text}</span>
                    <CheckCircleIcon className={styles.pollResultCheck} width={18} height={18} />
                    <span className={styles.pollResultMeta}>
                      Winning answer • {snap.winning_pct}%
                    </span>
                  </>
                ) : (
                  <span className={styles.pollResultMeta}>No votes were cast.</span>
                )}
              </div>
              <button
                type="button"
                className={styles.pollResultViewBtn}
                onClick={() => jumpToMessage(snap.poll_message_id)}
              >
                View Poll
              </button>
            </div>
          )}
          {hoverActions}
        </div>
        {portals}
      </>
    );
  }

  return (
    <div
      id={`msg-${message.message_id}`}
      className={`${styles.row} ${grouped ? styles.grouped : ""} ${compact ? styles.compact : ""} ${focusedCls}`}
      onContextMenu={openMenu}
      {...rowFocusHandlers}
    >
      {/* Wave-to-say-hi reply mini-header — Discord-style ┌-connector +
          green-arrow icon + the resolved "<name> is here." copy. Sits ABOVE
          the avatar like a normal reply header would, but with the join
          arrow + join text instead of "Replying to X: …". */}
      {ref?.ref_type === "wave" && (
        <div
          className={styles.waveRefHeader}
          aria-label={`${authorName(message, dmNicknames)} replying to ${ref.author?.nickname ?? ref.author?.display_name ?? ref.author?.username ?? "the join"}`}
        >
          <button
            type="button"
            className={styles.waveConnector}
            onClick={() => ref.message_id && jumpToMessage(ref.message_id)}
            aria-label="Jump to the join row this wave replied to"
          />
          <JoinArrowIcon className={styles.waveRefArrow} width={14} height={14} />
          <span className={styles.waveRefText}>
            {ref.content ?? `${ref.author?.nickname ?? ref.author?.display_name ?? ref.author?.username ?? "Someone"} joined.`}
          </span>
        </div>
      )}

      {/* Reply reference line — click to jump to the parent.
          (Forwards render their own card inside .main below.) */}
      {ref && ref.ref_type === "reply" && (
        <button
          type="button"
          className={styles.reference}
          onClick={() => ref.message_id && jumpToMessage(ref.message_id)}
        >
          <span className={styles.refSpine} />
          <ReplyIcon width={14} height={14} className={styles.refIcon} />
          {ref.author && (
            <Avatar
              alt={ref.author.nickname ?? ref.author.display_name ?? ref.author.username}
              src={ref.author.avatar_url}
              seed={ref.author.user_id}
              size={16}
            />
          )}
          <span
            className={`${styles.refAuthor} ${ref.author?.color ? "rc-name" : ""}`}
            style={ref.author?.color ? ({ "--role-color": ref.author.color } as React.CSSProperties) : undefined}
          >
            {ref.author?.nickname ?? ref.author?.display_name ?? ref.author?.username ?? "someone"}
          </span>
          <span className={styles.refContent}>{ref.content ?? "Original message"}</span>
        </button>
      )}

      <div className={styles.body}>
        {compact ? (
          // Left-gutter hover time — no tooltip (the full date lives on the
          // group-header timestamp instead).
          <span className={styles.gutterTime}>{formatClock(message.created_at)}</span>
        ) : grouped ? (
          <span className={styles.gutterTime}>{formatClock(message.created_at)}</span>
        ) : (
          <span
            className={styles.avatarClickable}
            role="button"
            tabIndex={0}
            onClick={openProfile}
            onContextMenu={openUserMenu}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openProfile(e);
              }
            }}
          >
            <Avatar alt={authorName(message, dmNicknames)} src={message.author?.avatar_url} seed={message.user_id} size={40} />
          </span>
        )}

        <div className={styles.main}>
          {compact ? (
            <span
              className={`${styles.compactAuthor} ${styles.authorClickable} ${message.author?.color ? "rc-name" : ""}`}
              style={message.author?.color ? ({ "--role-color": message.author.color } as React.CSSProperties) : undefined}
              role="button"
              tabIndex={0}
              aria-label={`Open profile for ${authorName(message, dmNicknames)}`}
              onClick={openProfile}
              onContextMenu={openUserMenu}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openProfile(e);
                }
              }}
            >
              {authorName(message, dmNicknames)}
            </span>
          ) : (
            !grouped && (
              <div className={styles.header}>
                <span
                  className={`${styles.author} ${styles.authorClickable} ${message.author?.color ? "rc-name" : ""}`}
                  style={message.author?.color ? ({ "--role-color": message.author.color } as React.CSSProperties) : undefined}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open profile for ${authorName(message, dmNicknames)}`}
                  onClick={openProfile}
                  onContextMenu={openUserMenu}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openProfile(e);
                    }
                  }}
                >
                  {authorName(message, dmNicknames)}
                </span>
                {isOriginalPoster && (
                  <span className={styles.opBadge} aria-label="Original Poster">
                    OP
                  </span>
                )}
                <Tooltip label={formatFullTimestamp(message.created_at)} position="top" openDelay={2000}>
                  <span className={styles.timestamp}>{formatMessageTimestamp(message.created_at)}</span>
                </Tooltip>
              </div>
            )
          )}

          {editing ? (
            <textarea
              className={styles.editBox}
              value={draft}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void saveEdit();
                }
                if (e.key === "Escape") {
                  setEditing(false);
                  setDraft(message.content ?? "");
                }
              }}
            />
          ) : (
            message.content && (
              <span>
                <MessageContent
                  content={message.content}
                  jumbo={isJumboEmoji(message.content)}
                  serverId={serverId}
                  userMap={userMap}
                  onMentionClick={onOpenProfile ? handleMentionClick : undefined}
                  onRoleClick={onOpenRole ? handleRoleClick : undefined}
                  compact={compact}
                />
                {message.edited_at && <span className={styles.edited}> (edited)</span>}
              </span>
            )
          )}

          {/* Invite-embed card — server preview + Join / Go to Server.
              "Go to Server" only when the current user sent the invite; an
              invite from someone else always shows "Join". */}
          {inviteCode && <InviteEmbed code={inviteCode} sentByMe={mine} />}

          {/* Forwarded card — Discord renders forwarded messages as an italic
              "Forwarded" label + the original content (text + attachments)
              + a clickable footer showing where it came from.
              The footer label is the channel name when the source is in the
              current guild, otherwise the source guild's name. */}
          {ref?.ref_type === "forward" && (
            <div className={styles.forwardCard}>
              <div className={styles.forwardLabel}>
                <ForwardIcon width={14} height={14} className={styles.forwardLabelIcon} />
                Forwarded
              </div>
              {ref.content && (
                <span>
                  <MessageContent
                    content={ref.content}
                    jumbo={isJumboEmoji(ref.content)}
                    serverId={ref.server_id ?? serverId}
                    // Only hand the DM userMap to a forward whose source is also
                    // a DM. A message forwarded FROM a server keeps its own
                    // guild-member fetch so the server nickname resolves; the DM
                    // map (participants + me) wouldn't contain that guild's
                    // members anyway.
                    userMap={(ref.server_id ?? serverId) === 0 ? userMap : undefined}
                    onMentionClick={onOpenProfile ? handleMentionClick : undefined}
                    onRoleClick={onOpenRole ? handleRoleClick : undefined}
                  />
                </span>
              )}
              {ref.attachments.length > 0 && (
                <div className={styles.attachments}>
                  {ref.attachments.map((a) => (
                    <AttachmentView
                      key={a.attachment_id}
                      attachment={a}
                      isDM={serverId === 0}
                      onOpenImage={() => setViewerAttachment(a)}
                    />
                  ))}
                </div>
              )}
              {(ref.channel_id || ref.server_id) && (
                <button
                  type="button"
                  className={styles.forwardFooter}
                  onClick={() => {
                    const sid = ref.server_id ?? serverId;
                    const cid = ref.channel_id;
                    if (!cid) return;
                    router.push(`/channels/${sid}/${cid}`);
                  }}
                >
                  <span className={styles.forwardFooterLabel}>
                    {ref.server_id === serverId && ref.channel_name
                      ? ref.channel_name
                      : ref.server_name ?? ref.channel_name ?? "source"}
                  </span>
                  {ref.created_at && (
                    <>
                      <span className={styles.forwardFooterDot}>·</span>
                      <span className={styles.forwardFooterTime}>
                        {formatClock(ref.created_at)}
                      </span>
                    </>
                  )}
                  <ChevronRightIcon
                    width={14}
                    height={14}
                    className={styles.forwardFooterChevron}
                  />
                </button>
              )}
            </div>
          )}

          {/* Attachments */}
          {message.attachments.length > 0 && (
            <div className={styles.attachments}>
              {message.attachments.map((a) => (
                <AttachmentView
                  key={a.attachment_id}
                  attachment={a}
                  isDM={serverId === 0}
                  onOpenImage={() => setViewerAttachment(a)}
                />
              ))}
            </div>
          )}

          {/* Poll */}
          {message.poll && (
            <PollMessage poll={message.poll} channelId={channelId} onChanged={refresh} />
          )}

          {/* Thread starter card (thread created from this message) */}
          {threadBlock}

          {/* Reactions — hidden in the search/Mod-View variant (read-only result
              row) AND when the user disables "Show emoji reactions". */}
          {!isSearch && settings.show_reactions === 1 && message.reactions.length > 0 && (
            <div className={styles.reactions}>
              {message.reactions.map((r, i) =>
                r.emoji ? (
                  <button
                    key={`${r.emoji}-${i}`}
                    type="button"
                    title={`${r.count} ${r.count === 1 ? "person" : "people"} reacted${r.me ? " (including you)" : ""}`}
                    className={`${styles.reaction} ${r.me ? styles.reactionMe : ""}`}
                    onClick={() => toggleReaction(r.emoji as string, r.me)}
                  >
                    <Twemoji char={r.emoji} size={16} />
                    <span className={styles.reactionCount}>{r.count}</span>
                  </button>
                ) : null,
              )}
              <button
                type="button"
                className={styles.reactionAdd}
                aria-label="Add Reaction"
                onClick={(e) => setPicker({ x: e.clientX, y: e.clientY })}
              >
                <AddReactionIcon width={16} height={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {hoverActions}
      {portals}
    </div>
  );
}

type SensitivePolicy = "show" | "blur" | "block";

/** The Content & Social sensitive-filter slice is read from the shared
 *  `useUserSettings()` `preferences` bag. Tolerates missing / malformed JSON by
 *  falling back to Discord's default ("blur" everywhere). */
function readSensitivePolicy(
  prefs: Record<string, unknown> | undefined,
  flag: "mature" | "graphic",
  isDM: boolean,
): SensitivePolicy {
  const cs = (prefs?.content_social ?? {}) as Record<string, unknown>;
  const sensitive = (cs.sensitive ?? {}) as Record<string, unknown>;
  const set = (sensitive[flag] ?? {}) as Record<string, unknown>;
  // DM messages use the DM bucket; server-channel messages use the server bucket.
  const v = isDM ? set.directMessages : set.serverChannels;
  if (v === "show" || v === "blur" || v === "block") return v;
  return "blur";
}

/** Uploaded media is served from our own `/api/media/` endpoint; everything
 *  else (the baked `/gifs` catalog inserted via the GIF picker, external URLs)
 *  counts as "media posted as a link to chat". The two are gated by the
 *  separate `render_media_uploads` / `render_media_links` settings. */
function isUploadedMedia(fileUrl: string): boolean {
  return fileUrl.startsWith("/api/media/");
}

// Sensitivity ordering — stricter wins when an attachment matches multiple flags.
const POLICY_RANK: Record<SensitivePolicy, number> = { show: 0, blur: 1, block: 2 };

function stricterPolicy(a: SensitivePolicy, b: SensitivePolicy): SensitivePolicy {
  return POLICY_RANK[a] >= POLICY_RANK[b] ? a : b;
}

function AttachmentView({
  attachment,
  isDM,
  onOpenImage,
}: {
  attachment: Attachment;
  isDM: boolean;
  onOpenImage?: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const { settings } = useUserSettings();

  // "Show images, videos and lolcats…" gates: uploaded media (served from our
  // /api/media endpoint) vs media posted as links (the baked /gifs catalog and
  // external URLs) are toggled independently. When the relevant toggle is off
  // we drop the inline preview and fall back to a plain file/link card.
  const mediaAllowed = isUploadedMedia(attachment.file_url)
    ? settings.render_media_uploads === 1
    : settings.render_media_links === 1;

  // Pick the stricter of the two policies when an attachment is flagged both
  // mature AND graphic — otherwise a "blur" mature setting could silently
  // override a stricter "block" graphic setting.
  const maturePolicy: SensitivePolicy = attachment.is_mature
    ? readSensitivePolicy(settings.preferences, "mature", isDM)
    : "show";
  const graphicPolicy: SensitivePolicy = attachment.is_graphic
    ? readSensitivePolicy(settings.preferences, "graphic", isDM)
    : "show";
  const sensitivePolicy: SensitivePolicy = stricterPolicy(maturePolicy, graphicPolicy);

  // Spoiler wins precedence over the sensitive blur (it's a deliberate hide).
  // Once the user clicks-to-reveal we honor both gates with a single reveal.
  // "Show spoiler content: Always" auto-reveals deliberate spoilers (but never
  // the separate sensitive-content blur, which has its own filter setting).
  const spoilerAutoReveal = settings.spoiler_reveal_mode === "always";
  const blocked    = sensitivePolicy === "block" && !revealed;
  const veiled     = ((attachment.is_spoiler && !spoilerAutoReveal) || sensitivePolicy === "blur") && !revealed;
  const veilLabel  = attachment.is_spoiler ? "SPOILER" : "SENSITIVE";

  if (isLottieSticker(attachment)) {
    return (
      <LottiePlayer src={attachment.file_url} size={160} />
    );
  }
  if (blocked) {
    return (
      <div className={styles.sensitiveBlocked} role="img" aria-label="Blocked sensitive content">
        <span className={styles.sensitiveBlockedLabel}>Blocked sensitive content</span>
      </div>
    );
  }
  if (isImageAttachment(attachment) && mediaAllowed) {
    if (veiled) {
      return (
        <button type="button" className={styles.spoilerWrap} onClick={() => setRevealed(true)}>
          <Image
            src={attachment.file_url}
            alt={attachment.description ?? attachment.file_name ?? "sensitive image"}
            width={attachment.width ?? 400}
            height={attachment.height ?? 300}
            className={`${styles.image} ${styles.spoilered}`}
            unoptimized
          />
          <span className={styles.spoilerLabel}>{veilLabel}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        className={styles.imageWrap}
        onClick={onOpenImage}
        aria-label={`Open expanded image view for ${attachment.file_name ?? "image"}`}
      >
        <Image
          src={attachment.file_url}
          alt={attachment.description ?? attachment.file_name ?? "image"}
          width={attachment.width ?? 400}
          height={attachment.height ?? 300}
          className={styles.image}
          unoptimized
        />
      </button>
    );
  }
  if (isVideoAttachment(attachment) && mediaAllowed) {
    // GIF-style videos (the baked /gifs/*.webm catalog and similar muted loops)
    // render as a one-shot autoplay with click-to-replay — no player chrome.
    const isGifLike =
      typeof attachment.file_url === "string" && attachment.file_url.startsWith("/gifs/");
    if (isGifLike) {
      return <GifVideo attachment={attachment} />;
    }
    return (
      <video className={styles.video} src={attachment.file_url} controls preload="metadata">
        <a href={attachment.file_url}>{attachment.file_name ?? "video"}</a>
      </video>
    );
  }
  return (
    <a href={attachment.file_url} download className={styles.fileCard}>
      <FileIcon width={28} height={28} className={styles.fileIcon} />
      <span className={styles.fileMeta}>
        <span className={styles.fileName}>{attachment.file_name ?? "file"}</span>
        {attachment.file_size != null && (
          <span className={styles.fileSize}>{Math.ceil(attachment.file_size / 1024)} KB</span>
        )}
      </span>
    </a>
  );
}

/**
 * GIF-style video — loops continuously while at least half of the tile is in
 * the viewport, pauses when scrolled past. Used for the baked /gifs/*.webm
 * catalog so chat messages look like real GIFs rather than a video player.
 */
function GifVideo({ attachment }: { attachment: Attachment }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.intersectionRatio >= 0.5) {
            void v.play().catch(() => {});
          } else {
            v.pause();
          }
        }
      },
      { threshold: [0, 0.5, 1] },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);

  return (
    <div className={styles.gifAttachment}>
      <video
        ref={videoRef}
        className={styles.gifAttachmentVideo}
        src={attachment.file_url}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        disablePictureInPicture
        disableRemotePlayback
        controls={false}
      />
    </div>
  );
}
