"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  MESSAGE_ENDPOINTS,
  GUILD_ENDPOINTS,
  THREAD_ENDPOINTS,
  ROLE_ENDPOINTS,
} from "@/api/endpoints";
import { useChannelPermissions } from "@/lib/usePermissions";
import { useReadState } from "@/lib/unread";
import { pushEphemeral } from "@/lib/ephemeralMessages";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { Message, UploadedAttachment, Role } from "@/lib/discord";
import { roleColorHex } from "@/lib/roleColor";
import RolePill from "@/components/common/RolePill";
import Avatar from "@/components/common/Avatar";
import { searchEmoji, useEmojiData, EmojiEntry } from "@/lib/useEmojiData";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import ExpressionPicker, { ExpressionTab } from "@/components/ExpressionPicker";
import Twemoji from "@/components/Twemoji";
import SlashCommandPopup, {
  SlashCommand,
  SlashParam,
  SelectOption,
  SlashGifQuery,
  SlashStickerQuery,
  SlashOptionsPopup,
  SlashMembersPopup,
  SlashSelectPopup,
  visibleCommands,
  filterCommands,
} from "@/components/SlashCommandPopup";
import {
  useUserPickerSource,
  type MemberRow,
} from "@/components/SlashCommandPopup/SlashMembersPopup";
import slashQueryStyles from "@/components/SlashCommandPopup/SlashQuery.module.css";
import AttachmentTray from "./AttachmentTray";
import { useComposerFocus } from "./useComposerFocus";
import {
  PlusIcon,
  EmojiIcon,
  CloseIcon,
  GiftIcon,
  GifIcon,
  StickerIcon,
  AppsIcon,
  FileUploadIcon,
  CreateThreadIcon,
  PollIcon,
  SendIcon,
} from "@/components/icons";
import { useUserSettings } from "@/lib/useUserSettings";
import styles from "./MessageComposer.module.css";

/** Text emoticons Discord auto-converts to emoji on send (e.g. `:)` → 🙂).
 *  Gated by the "Automatically convert emoticons…" Chat Box setting. */
const EMOTICON_MAP: Record<string, string> = {
  ":)": "🙂", ":-)": "🙂",
  ":(": "🙁", ":-(": "🙁",
  ";)": "😉", ";-)": "😉",
  ":P": "😛", ":-P": "😛", ":p": "😛", ":-p": "😛",
  ":D": "😄", ":-D": "😄",
  ":O": "😮", ":-O": "😮", ":o": "😮", ":-o": "😮",
  ":|": "😐", ":-|": "😐",
  ":/": "😕", ":-/": "😕",
  ":'(": "😢",
  "<3": "❤️", "</3": "💔",
};

/** Convert whitespace-delimited emoticon tokens to emoji. Splitting on runs of
 *  whitespace preserves the original spacing and only replaces a token that is
 *  EXACTLY an emoticon — so `:)` glued inside a word or URL is left untouched,
 *  matching Discord. */
function emoticonsToEmoji(text: string): string {
  return text
    .split(/(\s+)/)
    .map((tok) => EMOTICON_MAP[tok] ?? tok)
    .join("");
}

interface Props {
  channelId: number;
  channelName: string;
  /** Active guild id when composing inside a server channel. `undefined` in
   *  DMs — Expression Picker treats that as "no current server" and locks every
   *  server-scoped emoji / sticker (mirrors Discord's Nitro gate). */
  serverId?: number;
  replyTarget: Message | null;
  onClearReply: () => void;
  onCreatePoll: () => void;
  onCreateThread: (starterMessageId: number | null) => void;
  /** True when the composer is rendered inside a thread — used to hide
   *  "Create Thread" from the "+" menu since Discord doesn't allow nested
   *  threads. */
  isThread?: boolean;
  scope?: "dm" | "server";
  /** Hide the gift / GIF / sticker action buttons (keeping only emoji + apps).
   *  Discord's voice-channel text-chat composer uses this slimmer action set. */
  hideRichActions?: boolean;
}

/** One row in the `@`-mention autocomplete. `token` is the canonical text
 *  spliced into the message content on pick — `<@USERID>` for a member,
 *  `<@&ROLEID>` for a role, the literal `@everyone` / `@here` for the two
 *  specials. The renderer (`MessageContent`) resolves these back into chips. */
type MentionSuggestion =
  | { kind: "member"; key: string; token: string; member: MemberRow }
  | { kind: "role"; key: string; token: string; role: Role }
  | { kind: "special"; key: string; token: string; name: "everyone" | "here" };

/** A mention the user picked from the @-popup. The textarea stores the human
 *  `label` (e.g. "@Moderators") so the raw `<@&id>` / `<@id>` token is NEVER
 *  shown to the user; `tokenizeMentions` resolves `label → token` at send time,
 *  and the mirror tints a picked role label via `color`. */
type MentionEntry = {
  /** Offset of the label's leading "@" within the textarea value. Mentions are
   *  position-anchored (not label-keyed) so two picks with the same display
   *  name map to their own distinct ids — duplicate nicknames stay correct. */
  start: number;
  label: string;
  token: string;
  isRole: boolean;
  color: string | null;
};

/** Escape a string for safe use inside a RegExp — mention labels come from
 *  role / display names and can contain `.`, `+`, `(`, etc. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Reconcile position-anchored mention segments after a free-text edit: keep
 *  segments before the changed span, shift those after it by the length delta,
 *  and drop any the edit overlapped (the mention text itself was altered). */
function reconcileMentionSegments(
  prev: MentionEntry[],
  oldVal: string,
  newVal: string,
): MentionEntry[] {
  if (oldVal === newVal) return prev;
  const minLen = Math.min(oldVal.length, newVal.length);
  let p = 0;
  while (p < minLen && oldVal[p] === newVal[p]) p++;
  let s = 0;
  while (s < minLen - p && oldVal[oldVal.length - 1 - s] === newVal[newVal.length - 1 - s]) s++;
  const oldChangeEnd = oldVal.length - s;
  const delta = newVal.length - oldVal.length;
  return prev.flatMap((e) => {
    const end = e.start + e.label.length;
    if (end <= p) return [e];
    if (e.start >= oldChangeEnd) return [{ ...e, start: e.start + delta }];
    return [];
  });
}

const MAX_LEN = 2000;
const COUNTER_THRESHOLD = MAX_LEN - 200;
/** Discord's "Frequently Used" slash row caps at 5 — bounded LRU queue:
 *  dedup on pick, enqueue at the head, tail-evict beyond the cap. Applied
 *  both on `rememberRecentSlash` writes AND on the localStorage hydration
 *  read (so a pre-cap legacy list with more entries is truncated on load). */
const RECENT_SLASH_CAP = 5;
/** Seed list so the "Frequently Used" section is visible on first open —
 *  before the user has actually picked anything. As soon as a real pick lands
 *  the LRU promotion will shuffle these toward the tail and evict them. */
const DEFAULT_RECENT_SLASH: readonly string[] = [
  "shrug",
  "me",
  "spoiler",
  "tableflip",
  "msg",
];

export default function MessageComposer({
  channelId,
  channelName,
  serverId,
  replyTarget,
  onClearReply,
  onCreatePoll,
  onCreateThread,
  isThread = false,
  scope = "server",
  hideRichActions = false,
}: Props) {
  const { mutate } = useSWRConfig();
  // The backend auto-acks the channel for the sender on send (a user has
  // implicitly read their own message). Mirror that on the client so the
  // channel / DM / inbox unread indicators clear immediately rather than
  // briefly flagging the user's own message as unread.
  const { revalidate: revalidateReadState } = useReadState();
  const { user: currentUser } = useCurrentUser();
  const { settings } = useUserSettings();
  const { all: allEmoji, bySlug } = useEmojiData();

  // ── Send gate ──────────────────────────────────────────────────────────────
  // Server channels can deny the current user `send_messages` (via roles /
  // channel overwrites) or time them out. DMs / group DMs are never gated.
  const isServer = scope === "server";
  // `has()` is true for owner/admin; the backend already folds channel
  // overwrites + the active timeout into this result.
  const { has, isLoading: permsLoading } = useChannelPermissions(
    isServer ? channelId : null,
  );
  // The active member row carries `communication_disabled_until` so we can show
  // the timeout-specific copy (vs the generic no-permission copy). Only fetched
  // for server channels with a known guild id.
  const { data: selfMember } = useSWR<{ communication_disabled_until: string | null }>(
    isServer && serverId != null ? GUILD_ENDPOINTS.memberMe(serverId) : null,
    fetcher,
  );
  const isTimedOut = useMemo(() => {
    const until = selfMember?.communication_disabled_until;
    if (!until) return false;
    return new Date(until).getTime() > Date.now();
  }, [selfMember]);
  // `mention_everyone` grants @everyone / @here and lets the user mention any
  // role regardless of its own `mentionable` flag. Reuses the same channel-perm
  // hook the send-gate already loaded (no second fetch).
  const canMentionEveryone = isServer && has("mention_everyone");
  // Guild roles for the @-mention picker — server scope only. Ordered by
  // `position` ascending from the backend; rendered highest-first to match
  // Discord's mention list.
  const { data: guildRoles } = useSWR<Role[]>(
    isServer && serverId != null ? ROLE_ENDPOINTS.list(serverId) : null,
    fetcher,
  );
  // Fail OPEN while permissions are still loading so the composer isn't dead
  // during the fetch; DMs are always allowed.
  const canSend =
    !isServer || permsLoading || (has("send_messages") && !isTimedOut);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState<UploadedAttachment[]>([]);
  const [plusMenu, setPlusMenu] = useState<{ x: number; y: number } | null>(null);
  const [picker, setPicker] = useState<{ x: number; y: number; tab: ExpressionTab } | null>(null);
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Active `:query` emoji autocomplete (null when not typing a shortcode).
  const [autocomplete, setAutocomplete] = useState<{ query: string; start: number } | null>(null);
  // Active `/query` slash-command autocomplete (null unless message starts with `/word`).
  const [slash, setSlash] = useState<{ query: string } | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  // Active `@query` mention autocomplete. `start` is the index of the `@`
  // character in `value`, used to splice the picked username back in.
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  // Picked-mention label→token map (see MentionEntry). The textarea holds the
  // human label; this resolves it back to the canonical token on send so the
  // user never sees a raw `<@&id>` / `<@id>` token.
  const [mentionEntries, setMentionEntries] = useState<MentionEntry[]>([]);
  // Latest textarea value, mirrored into a ref so the cross-component
  // "insert-mention" listener (below) can append without re-binding per keystroke.
  const valueRef = useRef(value);
  valueRef.current = value;
  // Insert a member mention from outside (the chat "Mention" context-menu item
  // dispatches `discord:insert-mention` with the target channel + user). Appends
  // an `@name ` chip bound to `<@userId>`, matching a picked mention.
  useEffect(() => {
    function onInsertMention(e: Event) {
      const detail = (e as CustomEvent<{ channelId: number; userId: number; label: string }>).detail;
      if (!detail || detail.channelId !== channelId) return;
      const label = `@${detail.label}`;
      const cur = valueRef.current;
      const prefix = cur.length > 0 && !cur.endsWith(" ") ? `${cur} ` : cur;
      const start = prefix.length;
      const next = `${prefix}${label} `;
      setMentionEntries((prev) => [
        ...prev,
        { start, label, token: `<@${detail.userId}>`, isRole: false, color: null },
      ]);
      setValue(next);
      requestAnimationFrame(() => {
        const el = textRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(next.length, next.length);
        }
      });
    }
    window.addEventListener("discord:insert-mention", onInsertMention as EventListener);
    return () =>
      window.removeEventListener("discord:insert-mention", onInsertMention as EventListener);
  }, [channelId]);
  const [recentSlashNames, setRecentSlashNames] = useState<string[]>(() => {
    if (typeof window === "undefined") return [...DEFAULT_RECENT_SLASH];
    try {
      const raw = window.localStorage.getItem("rl_discord:recent_slash_commands");
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (!Array.isArray(parsed)) return [...DEFAULT_RECENT_SLASH];
      const cleaned = parsed
        .filter((n): n is string => typeof n === "string")
        .slice(0, RECENT_SLASH_CAP);
      // Empty/missing list → use the seed so the "Frequently Used" section
      // is visible on the user's very first open of the slash popup.
      return cleaned.length > 0 ? cleaned : [...DEFAULT_RECENT_SLASH];
    } catch {
      return [...DEFAULT_RECENT_SLASH];
    }
  });
  // Unified slash-command fill mode — replaces the textarea once the user
  // picks a command from the popup. Tracks the picked command, the values
  // entered per param, which param is focused, and which required params the
  // user advanced past without filling (those show a red border).
  const [fillMode, setFillMode] = useState<{
    command: SlashCommand;
    /** The displayed command name — editable as plain text. Starts as the
     *  picked command's name. Backspacing it to empty exits fill mode. */
    nameDraft: string;
    values: Record<string, string>;
    activeParam: string | null;
    missed: string[];
    /** Optional params the user explicitly expanded into chips. */
    expandedOptional: string[];
    /** Required params the user removed via backspace — hidden until submit
     *  validation re-adds them. */
    hiddenRequired: string[];
  } | null>(null);
  const fillInputRef = useRef<HTMLInputElement>(null);
  // Selected index inside the in-fill OPTIONS popup. Cleared whenever fill
  // mode opens or the user focuses an actual param.
  const [optionsIndex, setOptionsIndex] = useState(0);
  // Highlighted row in the member picker when a `user` param is active.
  const [memberIndex, setMemberIndex] = useState(0);
  // Highlighted row in the value-select picker (delete_messages, duration, …).
  const [selectIndex, setSelectIndex] = useState(0);
  // The query string for the active user-kind param (drives the friends fetch +
  // filter). Computed at top-level so the hook below can run unconditionally.
  const userPickerQuery = useMemo(() => {
    if (fillMode) {
      const active = fillMode.activeParam
        ? (fillMode.command.params ?? []).find((p) => p.name === fillMode.activeParam)
        : null;
      if (active?.kind === "user") return fillMode.values[active.name] ?? "";
      return "";
    }
    if (mention) return mention.query;
    return "";
  }, [fillMode, mention]);
  const friendsList = useUserPickerSource(scope, channelId, serverId, userPickerQuery);
  // Clamp memberIndex whenever the friends list changes.
  useEffect(() => {
    setMemberIndex((i) => {
      if (friendsList.length === 0) return 0;
      if (i >= friendsList.length) return friendsList.length - 1;
      if (i < 0) return 0;
      return i;
    });
  }, [friendsList.length]);

  // Unified @-mention suggestion list — members + mentionable roles +
  // @everyone/@here, filtered by the active `@query`. Each entry carries the
  // canonical token to insert plus enough fields to render its row. Members
  // come from the same `useUserPickerSource` the slash `/ban user` picker uses;
  // roles & everyone/here only appear in server scope.
  const mentionSuggestions = useMemo<MentionSuggestion[]>(() => {
    const q = (mention?.query ?? "").trim().toLowerCase();
    const members: MentionSuggestion[] = friendsList.map((u) => ({
      kind: "member",
      key: `u-${u.user_id}`,
      token: `<@${u.user_id}>`,
      member: u,
    }));
    if (!isServer) return members;

    const roles: MentionSuggestion[] = (guildRoles ?? [])
      // Skip the implicit @everyone role row — it's surfaced as the dedicated
      // @everyone entry below (and only when the user may mention everyone).
      .filter((r) => r.is_default !== 1)
      .filter((r) => r.mentionable === 1 || canMentionEveryone)
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      // Highest position first (Discord renders the mention list top-down).
      .sort((a, b) => b.position - a.position)
      .map((r) => ({
        kind: "role",
        key: `r-${r.role_id}`,
        token: `<@&${r.role_id}>`,
        role: r,
      }));

    const special: MentionSuggestion[] = [];
    if (canMentionEveryone) {
      for (const name of ["everyone", "here"] as const) {
        if (!q || name.includes(q)) {
          special.push({
            kind: "special",
            key: `s-${name}`,
            token: `@${name}`,
            name,
          });
        }
      }
    }

    // Discord ordering: members, then roles, then @everyone/@here.
    return [...members, ...roles, ...special];
  }, [mention?.query, friendsList, isServer, guildRoles, canMentionEveryone]);

  // Clamp mentionIndex whenever the combined suggestion list changes.
  useEffect(() => {
    setMentionIndex((i) => {
      if (mentionSuggestions.length === 0) return 0;
      if (i >= mentionSuggestions.length) return mentionSuggestions.length - 1;
      if (i < 0) return 0;
      return i;
    });
  }, [mentionSuggestions.length]);

  // "Focus text area" message shortcut (ESC while a message is focused) —
  // refocuses this textarea when the message list dispatches the event.
  useComposerFocus(textRef);


  // Reset selectIndex whenever the active select param changes — so jumping
  // between two different selects (e.g. /ban delete_messages → /timeout
  // duration) starts the highlight at row 0 again.
  const activeSelectParam = useMemo<SlashParam | null>(() => {
    if (!fillMode) return null;
    const p = fillMode.activeParam
      ? (fillMode.command.params ?? []).find(
          (x) => x.name === fillMode.activeParam,
        )
      : null;
    return p?.kind === "select" ? p : null;
  }, [fillMode]);
  useEffect(() => {
    setSelectIndex(0);
  }, [activeSelectParam?.name]);

  const matches = useMemo(
    () => (autocomplete ? searchEmoji(allEmoji, autocomplete.query) : []),
    [autocomplete, allEmoji],
  );

  const slashCommands = useMemo(() => visibleCommands(scope), [scope]);
  // Build the canonical visible list in popup render order: recent matches
  // first (most-recent-first), then the rest. `slashMatches` is the single
  // source of truth that BOTH the popup and the keyboard handler walk — no
  // separate "highlighted" vs "selected" indexing can drift apart.
  const slashMatches = useMemo<SlashCommand[]>(() => {
    if (!slash) return [];
    const filtered = filterCommands(slashCommands, slash.query);
    const matchByName = new Map(filtered.map((c) => [c.name, c]));
    const recent: SlashCommand[] = [];
    for (const name of recentSlashNames) {
      const c = matchByName.get(name);
      if (c) {
        recent.push(c);
        matchByName.delete(name);
      }
    }
    const rest = filtered.filter((c) => matchByName.has(c.name));
    return [...recent, ...rest];
  }, [slash, slashCommands, recentSlashNames]);
  const slashRecentCount = useMemo(() => {
    if (!slash) return 0;
    const recentSet = new Set(recentSlashNames);
    return slashMatches.filter((c) => recentSet.has(c.name)).length;
  }, [slash, slashMatches, recentSlashNames]);
  // Whenever the visible list shrinks/changes, clamp the selected index so
  // it can never point past the end (e.g. user types more, list narrows).
  useEffect(() => {
    setSlashIndex((i) => {
      if (slashMatches.length === 0) return 0;
      if (i >= slashMatches.length) return slashMatches.length - 1;
      if (i < 0) return 0;
      return i;
    });
  }, [slashMatches.length]);

  /** Recently-used queue — bounded LRU. Each pick:
   *   1. Dedup: drop any prior occurrence of `name`.
   *   2. Enqueue at the head (most recent first).
   *   3. Tail-evict beyond `RECENT_SLASH_CAP`.
   *  Persisted to localStorage so the order survives reload. */
  function rememberRecentSlash(name: string) {
    setRecentSlashNames((prev) => {
      const next = [name, ...prev.filter((n) => n !== name)].slice(0, RECENT_SLASH_CAP);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("rl_discord:recent_slash_commands", JSON.stringify(next));
        } catch {
          /* storage disabled — ignore */
        }
      }
      return next;
    });
  }

  const over = value.length > MAX_LEN;
  const showCounter = value.length >= COUNTER_THRESHOLD;

  // Convert any remaining :slug: tokens to their emoji char before sending.
  function resolveShortcodes(text: string): string {
    return text.replace(/:([a-z0-9_+-]+):/g, (full, slug) => bySlug.get(slug) ?? full);
  }

  /** Resolve picked mentions to their canonical tokens by POSITION, not by
   *  label text — so duplicate display names each map to the id the user
   *  actually selected. Replace right-to-left so earlier offsets stay valid;
   *  skip any segment whose text no longer matches (the user edited over it). */
  function tokenizeMentions(text: string): string {
    if (mentionEntries.length === 0) return text;
    const valid = mentionEntries
      .filter((e) => text.slice(e.start, e.start + e.label.length) === e.label)
      .sort((a, b) => b.start - a.start);
    let out = text;
    for (const e of valid) {
      out = out.slice(0, e.start) + e.token + out.slice(e.start + e.label.length);
    }
    return out;
  }

  async function send() {
    if (!canSend) return;
    let content = resolveShortcodes(tokenizeMentions(value)).trim();
    if (settings.emoticons_to_emoji === 1) content = emoticonsToEmoji(content);
    if ((!content && pending.length === 0) || sending || over) return;
    setSending(true);
    try {
      await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
        method: "POST",
        body: {
          content: content || null,
          reply_to_message_id: replyTarget?.message_id ?? null,
          attachments: pending.length > 0 ? pending : null,
        },
      });
      setValue("");
      setMentionEntries([]);
      setPending([]);
      setAutocomplete(null);
      setSlash(null);
      onClearReply();
      await mutate(MESSAGE_ENDPOINTS.list(channelId));
      // Sender implicitly read their own message (backend auto-acks) — refresh
      // read-state badges so the user's own send never shows as unread.
      await revalidateReadState();
    } finally {
      setSending(false);
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    if (!canSend) return; // gated channel / timeout — no attachment uploads
    // App scope: messages only accept images. Non-image uploads (PDFs, docs,
    // etc.) drop silently — drag-and-drop bypasses the file picker's accept
    // filter, so we re-check MIME type here too.
    const imagesOnly = Array.from(files).filter((f) => f.type.startsWith("image/"));
    for (const file of imagesOnly) {
      const form = new FormData();
      form.append("file", file);
      try {
        const uploaded = await mutationFetcher<UploadedAttachment>(
          MESSAGE_ENDPOINTS.attachments(channelId),
          { method: "POST", body: form },
        );
        setPending((p) => [...p, uploaded]);
      } catch {
        /* upload failed — skip this file */
      }
    }
  }

  // Track the `:query` token the caret currently sits in.
  function updateAutocomplete(text: string, caret: number) {
    const before = text.slice(0, caret);
    const m = before.match(/(?:^|\s):([a-z0-9_+-]{2,})$/i);
    if (m) {
      setAutocomplete({ query: m[1].toLowerCase(), start: caret - m[1].length - 1 });
    } else {
      setAutocomplete(null);
    }
  }

  // Show the slash popup whenever the textarea content is exactly `/word`
  // (no spaces, no other characters). Matches Discord behavior.
  function updateSlash(text: string) {
    const m = text.match(/^\/([a-zA-Z]*)$/);
    if (m) {
      setSlash({ query: m[1].toLowerCase() });
      setSlashIndex(0);
    } else if (slash) {
      setSlash(null);
    }
  }

  // Show the @-mention popup when the caret sits right after `@` or `@partial`
  // — anywhere in the text, not just at the start. Mirrors Discord behavior.
  function updateMention(text: string, caret: number) {
    const before = text.slice(0, caret);
    const m = before.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
    if (m) {
      // `start` points at the `@` character itself so the pick can splice
      // [start, caret) back out and replace it with `@username `.
      setMention({
        query: m[1].toLowerCase(),
        start: caret - m[1].length - 1,
      });
      setMentionIndex(0);
    } else if (mention) {
      setMention(null);
    }
  }

  function onChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    // Reconcile mention segment offsets against the edit (shifting/ dropping as
    // needed) before swapping in the new value.
    setMentionEntries((prev) => reconcileMentionSegments(prev, value, v));
    setValue(v);
    updateAutocomplete(v, e.target.selectionStart);
    updateSlash(v);
    updateMention(v, e.target.selectionStart);
  }

  function applySlash(cmd: SlashCommand) {
    setSlash(null);
    rememberRecentSlash(cmd.name);

    // Determine the initially-focused param. Required first (left-to-right).
    // If the command has only optional params AND one of them is a text
    // `message` (e.g. /shrug, /tableflip, /unflip), auto-expand + activate
    // it so the caret has an immediate landing spot. Without this, fillMode
    // opens with no active param and the caret silently vanishes — Enter
    // also breaks because there's no input attached to commit through.
    const params = cmd.params ?? [];
    const firstRequired = params.find((p) => p.required);
    // Auto-expand the first optional text param (e.g. /shrug's `message`,
    // /nick's `new_nick`) so the caret has an immediate landing spot.
    const autoMessage = !firstRequired
      ? params.find((p) => !p.required && p.kind === "text")
      : undefined;
    // Echo the picked command into the textarea as plain text so that exiting
    // fill mode (X / Escape) leaves `/cmd ` behind to keep editing — and the
    // user can always backspace through it character-by-character like text.
    setValue(`/${cmd.name} `);
    setOptionsIndex(0);
    setFillMode({
      command: cmd,
      nameDraft: cmd.name,
      values: {},
      activeParam: firstRequired ? firstRequired.name : autoMessage?.name ?? null,
      missed: [],
      expandedOptional: autoMessage ? [autoMessage.name] : [],
      hiddenRequired: [],
    });
    requestAnimationFrame(() => fillInputRef.current?.focus());
  }

  /** Compose the final message text from filled param values, or null when the
   *  command sends an attachment instead (the picker handles that path). */
  function buildFillText(): string | null {
    if (!fillMode) return null;
    const { command, values } = fillMode;
    const tail = (values.__tail__ ?? "").trim();
    const a = command.action;
    if (a.kind === "wrap") {
      const msg = values[a.messageParam] ?? "";
      const body = a.left + msg + a.right;
      return tail ? `${body} ${tail}` : body;
    }
    if (a.kind === "appendSuffix") {
      const msg = a.messageParam ? values[a.messageParam] ?? "" : "";
      const body = msg ? `${msg} ${a.suffix}` : a.suffix;
      return tail ? `${body} ${tail}` : body;
    }
    if (a.kind === "msgUser") {
      const u = values[a.userParam] ?? "";
      const m = values[a.messageParam] ?? "";
      const body = `@${u} ${m}`.trim();
      return tail ? `${body} ${tail}` : body;
    }
    if (a.kind === "serverAction") {
      // Echo back as `/cmd val1 val2 …` for the no-auth single-user clone.
      // Each filled param (in declaration order) contributes its value;
      // optional params with no value are skipped.
      const parts = (command.params ?? [])
        .map((p) => values[p.name])
        .filter((v): v is string => Boolean(v && v.trim()));
      const body = `/${command.name} ${parts.join(" ")}`.trim();
      return tail ? `${body} ${tail}` : body;
    }
    return null;
  }

  function setParamValue(name: string, val: string) {
    setFillMode((prev) =>
      prev
        ? {
            ...prev,
            values: { ...prev.values, [name]: val },
            missed: prev.missed.filter((n) => n !== name),
          }
        : prev,
    );
  }

  /** Set a param value AND auto-advance the cursor to the next pill so the
   *  user can keep filling the form without re-clicking. Used by the user +
   *  select pickers (both mouse and keyboard paths).
   *
   *  Next-param priority, scanning forward in declaration order from the
   *  current param:
   *    1. The next REQUIRED param that is still unfilled (skips hidden ones)
   *    2. Otherwise the next EXPANDED-OPTIONAL param that is still unfilled
   *    3. Otherwise `null` (defocus — submit is up to the user) */
  function setParamValueAndAdvance(name: string, val: string) {
    setFillMode((prev) => {
      if (!prev) return prev;
      const newValues = { ...prev.values, [name]: val };
      const params = prev.command.params ?? [];
      const idx = params.findIndex((p) => p.name === name);
      let next: string | null = null;
      if (idx >= 0) {
        for (let i = idx + 1; i < params.length; i++) {
          const p = params[i];
          if (
            p.required &&
            !prev.hiddenRequired.includes(p.name) &&
            !newValues[p.name]
          ) {
            next = p.name;
            break;
          }
        }
        if (!next) {
          for (let i = idx + 1; i < params.length; i++) {
            const p = params[i];
            if (
              !p.required &&
              prev.expandedOptional.includes(p.name) &&
              !newValues[p.name]
            ) {
              next = p.name;
              break;
            }
          }
        }
      }
      return {
        ...prev,
        values: newValues,
        missed: prev.missed.filter((n) => n !== name),
        activeParam: next,
      };
    });
  }

  // role_id → "#RRGGBB" (or null for no-colour roles) so the mirror can tint a
  // `<@&id>` chip the same way the chat renderer does.
  const roleColorById = useMemo<Map<number, string | null>>(() => {
    const map = new Map<number, string | null>();
    for (const r of guildRoles ?? []) map.set(r.role_id, roleColorHex(r.color));
    return map;
  }, [guildRoles]);

  /** Render `value` as styled text for the mirror overlay. The textarea holds
   *  the human LABEL of every picked mention (e.g. "@Moderators"), so the chip
   *  wraps exactly those label characters — the user never sees a raw token.
   *  Matching order:
   *    • picked labels (longest-first, whole-label only) → role/member chip
   *    • literal `@everyone` / `@here` → special chip
   *    • bare typed `@word` (not yet picked) → member chip
   *  CRITICAL: each chip renders the RAW matched characters with zero-width
   *  styling (background + radius only), so the painted glyphs line up 1:1 with
   *  the transparent textarea text and the caret never drifts. */
  const mentionMirror = useMemo<React.ReactNode>(() => {
    if (!value) return null;
    const labels = [...new Set(mentionEntries.map((e) => e.label))].sort(
      (a, b) => b.length - a.length,
    );
    const entryByLabel = new Map(mentionEntries.map((e) => [e.label, e] as const));
    const labelAlt = labels.map(escapeRegExp).join("|");
    // Picked labels match first, and only as a WHOLE label — `(?![\w.-])` stops
    // a short label (`@Mod`) from chipping a prefix of a longer typed word
    // (`@Moderators`). Then literal @everyone/@here, then a bare typed @word.
    const re = new RegExp(
      (labelAlt ? `(?:${labelAlt})(?![\\w.-])|` : "") +
        `(?:^|(?<=\\s))@(?:everyone|here)\\b|` +
        `(?:^|(?<=\\s))@[\\w.-]+`,
      "g",
    );
    const out: React.ReactNode[] = [];
    let last = 0;
    let k = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value))) {
      if (m.index > last) out.push(value.slice(last, m.index));
      const raw = m[0];
      const entry = entryByLabel.get(raw);
      if (entry?.isRole) {
        // Per-role dynamic colour via a custom property — the one legitimate
        // inline-style exception (mirrors MessageContent's roleMention).
        const style = entry.color
          ? ({ "--role-mention-color": entry.color } as React.CSSProperties)
          : undefined;
        out.push(
          <span key={`m-${k++}`} className={styles.roleMentionChip} style={style}>
            {raw}
          </span>,
        );
      } else {
        out.push(
          <span key={`m-${k++}`} className={styles.mentionChip}>
            {raw}
          </span>,
        );
      }
      last = m.index + raw.length;
    }
    if (last < value.length) out.push(value.slice(last));
    // Trailing newline doesn't render a height in a block — add a ZWSP so
    // the mirror's vertical extent matches the textarea's.
    if (value.endsWith("\n")) out.push("​");
    return out;
  }, [value, mentionEntries]);

  /** Pick a suggestion from the @-mention popup — splice the human LABEL
   *  (`@Moderators` / `@username` / `@everyone` / `@here`) over the `@partial`
   *  the user was typing, record its `label → token` mapping, move the caret
   *  past the inserted text, and close the popup. The user only ever sees the
   *  name; `tokenizeMentions` swaps the label for the canonical token on send. */
  function applyMention(suggestion: MentionSuggestion) {
    if (!mention) return;
    // Human label the user sees — never the raw token.
    const label =
      suggestion.kind === "role"
        ? `@${suggestion.role.name}`
        : suggestion.kind === "member"
          ? `@${suggestion.member.display_name ?? suggestion.member.username}`
          : suggestion.token; // special: "@everyone" / "@here" (label === token)
    const before = value.slice(0, mention.start);
    const caret = textRef.current?.selectionStart ?? value.length;
    const after = value.slice(caret);
    const inserted = `${label} `;
    const next = before + inserted + after;
    const nextCaret = before.length + inserted.length;
    const entry: MentionEntry = {
      start: mention.start,
      label,
      token: suggestion.token,
      isRole: suggestion.kind === "role",
      color:
        suggestion.kind === "role"
          ? (roleColorById.get(suggestion.role.role_id) ?? null)
          : null,
    };
    setValue(next);
    // Record a position-anchored segment bound to the SELECTED suggestion's id.
    // Shift later segments by the edit delta and drop any the replaced
    // `@partial` overlapped — two picks of the same display name keep their own
    // distinct ids (the duplicate-nickname fix).
    const delta = inserted.length - (caret - mention.start);
    setMentionEntries((prev) => {
      const kept = prev.flatMap((e) => {
        const end = e.start + e.label.length;
        if (end <= mention.start) return [e];
        if (e.start >= caret) return [{ ...e, start: e.start + delta }];
        return [];
      });
      return [...kept, entry];
    });
    setMention(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      const el = textRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function exitFill() {
    setFillMode(null);
    requestAnimationFrame(() => textRef.current?.focus());
  }

  // ── Slash-command → real API mappers ───────────────────────────────────────
  // /ban delete_messages value → Discord's delete_message_seconds window.
  function deleteMessagesSeconds(label: string | undefined): number {
    switch (label) {
      case "Previous Hour": return 3600;
      case "Previous 6 Hours": return 21600;
      case "Previous 12 Hours": return 43200;
      case "Previous 24 Hours": return 86400;
      case "Previous 3 Days": return 259200;
      case "Previous 7 Days": return 604800;
      default: return 0; // "Don't Delete Any" or unknown
    }
  }
  // /timeout duration value → seconds.
  function timeoutSeconds(label: string | undefined): number {
    switch (label) {
      case "60 secs": return 60;
      case "5 mins": return 300;
      case "10 mins": return 600;
      case "1 hour": return 3600;
      case "1 day": return 86400;
      case "1 week": return 604800;
      default: return 0;
    }
  }
  // Picker stored display_name (fall back to username). Reverse-map back to
  // the user_id for the moderation endpoints. Strips a leading `@` because
  // applyMention inserts one.
  function resolveUserIdByLabel(label: string | undefined): number | null {
    if (!label) return null;
    const clean = label.replace(/^@/, "").trim();
    const match = friendsList.find(
      (u) =>
        (u.display_name ?? "") === clean ||
        u.username === clean ||
        (u.display_name ?? u.username) === clean,
    );
    return match?.user_id ?? null;
  }

  /** Fires the real API for `serverAction` slash commands. Returns true when
   *  it owned the submit (so submitFill skips the chat-message POST). Returns
   *  false on either non-serverAction commands or recoverable validation
   *  failures (so the caller can fall through to the echo path). */
  async function tryServerAction(): Promise<boolean> {
    if (!fillMode || fillMode.command.action.kind !== "serverAction") return false;
    const cmd = fillMode.command.name;
    const v = fillMode.values;

    if (cmd === "nick") {
      if (serverId == null) return false;
      const typed = v.new_nick?.trim();
      // Empty submission resets to the user's username (Discord-parity).
      const fallback = currentUser?.username ?? "";
      const effective = typed || fallback;
      if (!effective) return false;
      const wasReset = !typed;
      await mutationFetcher(GUILD_ENDPOINTS.memberById(serverId, "@me"), {
        method: "PATCH",
        body: { nickname: effective },
      });
      await mutate(GUILD_ENDPOINTS.members(serverId));
      // Author names in the message feed carry the per-server nickname, so
      // refresh visible message lists too.
      await mutate(
        (key) => typeof key === "string" && key.includes("/messages"),
        undefined,
        { revalidate: true },
      );
      pushEphemeral(
        channelId,
        wasReset
          ? "Your nickname on this server has been reset."
          : `Your nickname on this server has been changed to **${effective}**.`,
      );
      return true;
    }

    if (cmd === "kick") {
      if (serverId == null) return false;
      const uid = resolveUserIdByLabel(v.user);
      if (uid == null) return false;
      const label = v.user?.replace(/^@/, "").trim() ?? "";
      await mutationFetcher(GUILD_ENDPOINTS.memberById(serverId, uid), {
        method: "DELETE",
      });
      await mutate(GUILD_ENDPOINTS.members(serverId));
      pushEphemeral(channelId, `**${label}** has been kicked from this server.`);
      return true;
    }

    if (cmd === "ban") {
      if (serverId == null) return false;
      const uid = resolveUserIdByLabel(v.user);
      if (uid == null) return false;
      const label = v.user?.replace(/^@/, "").trim() ?? "";
      await mutationFetcher(GUILD_ENDPOINTS.bans(serverId), {
        method: "PUT",
        body: {
          user_id: uid,
          reason: v.reason?.trim() || null,
          delete_message_seconds: deleteMessagesSeconds(v.delete_messages),
        },
      });
      await Promise.all([
        mutate(GUILD_ENDPOINTS.members(serverId)),
        mutate(GUILD_ENDPOINTS.bans(serverId)),
      ]);
      pushEphemeral(channelId, `**${label}** has been banned from this server.`);
      return true;
    }

    if (cmd === "timeout") {
      if (serverId == null) return false;
      const uid = resolveUserIdByLabel(v.user);
      if (uid == null) return false;
      const secs = timeoutSeconds(v.duration);
      if (secs <= 0) return false;
      const label = v.user?.replace(/^@/, "").trim() ?? "";
      const until = new Date(Date.now() + secs * 1000).toISOString();
      await mutationFetcher(GUILD_ENDPOINTS.memberById(serverId, uid), {
        method: "PATCH",
        body: { communication_disabled_until: until },
      });
      await mutate(GUILD_ENDPOINTS.members(serverId));
      pushEphemeral(
        channelId,
        `**${label}** has been timed out for ${v.duration}.`,
      );
      return true;
    }

    if (cmd === "thread") {
      const name = v.name?.trim();
      if (!name) return false;
      await mutationFetcher(THREAD_ENDPOINTS.create(channelId), {
        method: "POST",
        body: { name },
      });
      await Promise.all([
        mutate(THREAD_ENDPOINTS.list(channelId)),
        mutate(MESSAGE_ENDPOINTS.list(channelId)),
      ]);
      pushEphemeral(channelId, `Thread **${name}** was created.`);
      return true;
    }

    return false;
  }

  async function submitFill() {
    if (!fillMode || !canSend) return;
    const params = fillMode.command.params ?? [];
    const unfilledRequired = params.filter((p) => p.required && !fillMode.values[p.name]);
    if (unfilledRequired.length > 0) {
      // Mark every missed required param red, re-show any that were hidden via
      // backspace, and focus the first one.
      setFillMode((prev) =>
        prev
          ? {
              ...prev,
              missed: Array.from(new Set([...prev.missed, ...unfilledRequired.map((p) => p.name)])),
              hiddenRequired: prev.hiddenRequired.filter(
                (n) => !unfilledRequired.some((p) => p.name === n),
              ),
              activeParam: unfilledRequired[0].name,
            }
          : prev,
      );
      return;
    }

    // Server-scoped moderation/utility commands fire a real API call instead
    // of posting an echo message. If the call succeeds we drop the chat-send
    // path entirely; failures fall through so the user still sees their text.
    if (fillMode.command.action.kind === "serverAction") {
      if (sending) return;
      setSending(true);
      try {
        const handled = await tryServerAction();
        if (handled) {
          setFillMode(null);
          setValue("");
          setSlash(null);
          setOptionsIndex(0);
          return;
        }
      } finally {
        setSending(false);
        requestAnimationFrame(() => textRef.current?.focus());
      }
      return;
    }

    const text = buildFillText();
    if (text == null) return;
    if (sending || text.length > MAX_LEN) return;
    setSending(true);
    setFillMode(null);
    setValue("");
    setSlash(null);
    setOptionsIndex(0);
    try {
      await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
        method: "POST",
        body: {
          content: text || null,
          reply_to_message_id: replyTarget?.message_id ?? null,
          attachments: null,
        },
      });
      onClearReply();
      await mutate(MESSAGE_ENDPOINTS.list(channelId));
      // Sender implicitly read their own message (backend auto-acks) — refresh
      // read-state badges so the user's own send never shows as unread.
      await revalidateReadState();
    } finally {
      setSending(false);
      requestAnimationFrame(() => textRef.current?.focus());
    }
  }

  function applyEmoji(entry: EmojiEntry) {
    const el = textRef.current;
    if (!autocomplete || !el) return;
    const end = autocomplete.start + autocomplete.query.length + 1;
    const next = value.slice(0, autocomplete.start) + entry.char + value.slice(end);
    setValue(next);
    setAutocomplete(null);
    requestAnimationFrame(() => {
      el.focus();
      const pos = autocomplete.start + entry.char.length;
      el.selectionStart = el.selectionEnd = pos;
    });
  }

  function insertEmoji(char: string) {
    const el = textRef.current;
    setPicker(null);
    if (!el) {
      setValue((v) => v + char);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setValue((v) => v.slice(0, start) + char + v.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + char.length;
    });
  }

  // Send a GIF / sticker immediately as a single-attachment message (Discord
  // sends on click). The asset is a local public path baked into the repo.
  async function sendAttachment(attachment: UploadedAttachment) {
    if (!canSend || sending) return;
    setSending(true);
    setPicker(null);
    setFillMode(null);
    setValue("");
    try {
      await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
        method: "POST",
        body: {
          content: null,
          reply_to_message_id: replyTarget?.message_id ?? null,
          attachments: [attachment],
        },
      });
      onClearReply();
      await mutate(MESSAGE_ENDPOINTS.list(channelId));
      // Sender implicitly read their own message (backend auto-acks) — refresh
      // read-state badges so the user's own send never shows as unread.
      await revalidateReadState();
    } finally {
      setSending(false);
      requestAnimationFrame(() => textRef.current?.focus());
    }
  }

  // Open the expression picker on a given tab, anchored above the composer.
  // Gated channel / timeout → no GIF / sticker / emoji insertion either.
  function openPicker(e: React.MouseEvent, tab: ExpressionTab) {
    if (!canSend) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPicker({ x: r.right - 498, y: r.top - 486 - 8, tab });
  }

  // Discord's "+" menu inside a thread omits "Create Thread" (no nested
  // threads). Order in the parent channel is: Upload · Create Thread ·
  // Create Poll · Use Apps. Inside a thread it collapses to: Upload ·
  // Create Poll · Use Apps. DMs / group DMs also omit "Create Thread"
  // (Discord doesn't allow threads outside guild text channels) but keep
  // "Create Poll".
  const showCreateThread = !isThread && scope !== "dm";
  const plusItems: MenuItem[] = [
    { label: "Upload a File", icon: FileUploadIcon, onClick: () => fileRef.current?.click() },
    ...(showCreateThread
      ? [{ label: "Create Thread", icon: CreateThreadIcon, onClick: () => onCreateThread(null) }]
      : []),
    { label: "Create Poll", icon: PollIcon, onClick: onCreatePoll },
    { label: "Use Apps", icon: AppsIcon, onClick: () => {}, disabled: true },
  ];

  return (
    <div className={styles.wrap}>
      {replyTarget && (
        <div className={styles.replyBar}>
          <span className={styles.replyText}>
            Replying to{" "}
            <strong>
              {replyTarget.author?.display_name ?? replyTarget.author?.username ?? "someone"}
            </strong>
          </span>
          <button className={styles.replyClose} aria-label="Cancel reply" onClick={onClearReply}>
            <CloseIcon width={16} height={16} />
          </button>
        </div>
      )}


      {slash && slashMatches.length > 0 && !fillMode && (
        <SlashCommandPopup
          commands={slashMatches}
          recentCount={slashRecentCount}
          selectedIndex={slashIndex}
          onHover={setSlashIndex}
          onSelect={applySlash}
        />
      )}

      {mention && !fillMode && mentionSuggestions.length > 0 && (
        <MentionPopup
          suggestions={mentionSuggestions}
          selectedIndex={Math.min(
            mentionIndex,
            Math.max(0, mentionSuggestions.length - 1),
          )}
          onHover={setMentionIndex}
          onPick={applyMention}
        />
      )}

      {fillMode && (() => {
        const { command, values, activeParam } = fillMode;
        const params = command.params ?? [];
        const active = activeParam ? params.find((p) => p.name === activeParam) : null;
        const hiddenRequiredParams = params.filter(
          (p) => p.required && fillMode.hiddenRequired.includes(p.name),
        );
        const optionalAvailable = params.filter(
          (p) => !p.required && !fillMode.expandedOptional.includes(p.name) && !values[p.name],
        );
        const availableToAdd = [...hiddenRequiredParams, ...optionalAvailable];
        const popupHeader =
          availableToAdd.length > 0 && availableToAdd.every((p) => p.required)
            ? "Required Options"
            : "Options";
        const popupQuery = active ? values[active.name] ?? "" : "";

        return (
          <>
            {/* Top-of-stack popup: depends on the active param's kind. */}
            {active?.kind === "gifQuery" && (
              <SlashGifQuery query={popupQuery} onSend={sendAttachment} />
            )}
            {active?.kind === "stickerQuery" && (
              <SlashStickerQuery query={popupQuery} onSend={sendAttachment} />
            )}
            {active?.kind === "user" && (
              <SlashMembersPopup
                members={friendsList}
                selectedIndex={Math.min(
                  memberIndex,
                  Math.max(0, friendsList.length - 1),
                )}
                onHover={setMemberIndex}
                onPick={(u) => {
                  const label = u.display_name ?? u.username;
                  setMemberIndex(0);
                  // Set value + auto-advance to the next unfilled param so
                  // the user can keep filling without re-clicking. If there
                  // is no next param, activeParam clears (popup closes).
                  setParamValueAndAdvance(active.name, label);
                }}
              />
            )}
            {active?.kind === "select" && active.options && (
              <SlashSelectPopup
                options={active.options}
                selectedIndex={Math.min(
                  selectIndex,
                  Math.max(0, active.options.length - 1),
                )}
                onHover={setSelectIndex}
                onPick={(opt: SelectOption) => {
                  setSelectIndex(0);
                  setParamValueAndAdvance(active.name, opt.value);
                }}
              />
            )}
            {!active && availableToAdd.length > 0 && (
              <SlashOptionsPopup
                options={availableToAdd}
                headerLabel={popupHeader}
                selectedIndex={Math.min(optionsIndex, availableToAdd.length - 1)}
                onHover={setOptionsIndex}
                onPick={(p) => {
                  setFillMode((prev) =>
                    prev
                      ? p.required
                        ? {
                            ...prev,
                            hiddenRequired: prev.hiddenRequired.filter((n) => n !== p.name),
                            activeParam: p.name,
                          }
                        : {
                            ...prev,
                            expandedOptional: [...prev.expandedOptional, p.name],
                            activeParam: p.name,
                          }
                      : prev,
                  );
                  setOptionsIndex(0);
                  requestAnimationFrame(() => fillInputRef.current?.focus());
                }}
              />
            )}

            {/* Arg-hint banner — switches between the focused param and the
                command itself depending on whether anything is focused. */}
            <div className={slashQueryStyles.hintBar}>
              <span className={slashQueryStyles.hintArgChip}>
                {active ? active.name : `/${command.name}`}
              </span>
              <span className={slashQueryStyles.hintDesc}>
                {active ? active.description ?? "" : command.description}
              </span>
              <button
                type="button"
                className={slashQueryStyles.hintClose}
                aria-label="Exit command"
                onClick={exitFill}
              >
                <CloseIcon width={16} height={16} />
              </button>
            </div>
          </>
        );
      })()}

      {autocomplete && matches.length > 0 && (
        <div className={styles.autocomplete}>
          <div className={styles.autocompleteHeader}>Emoji matching :{autocomplete.query}</div>
          {matches.map((e) => (
            <button key={e.code + e.slug} className={styles.autocompleteRow} onClick={() => applyEmoji(e)}>
              <Twemoji char={e.char} size={20} />
              <span className={styles.autocompleteName}>:{e.slug}:</span>
            </button>
          ))}
        </div>
      )}

      {/* Stickers in the `:query` autocomplete — only when the Chat Box setting
          is enabled. Renders nothing when no sticker matches the query. */}
      {autocomplete && canSend && settings.stickers_in_autocomplete === 1 && (
        <SlashStickerQuery query={autocomplete.query} onSend={sendAttachment} />
      )}

      <div
        className={`${styles.composerCard} ${dragging ? styles.composerDragging : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files);
        }}
      >
        {pending.length > 0 && <AttachmentTray attachments={pending} onChange={setPending} />}
        <div className={styles.composer}>
        {!fillMode && (
          <button
            className={styles.plus}
            aria-label="Open actions"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setPlusMenu({ x: r.left, y: r.top - 8 });
            }}
          >
            <PlusIcon width={24} height={24} />
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="image/*"
          onChange={(e) => {
            if (e.target.files) void uploadFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {!canSend ? (
          <div
            className={styles.disabledInput}
            aria-disabled="true"
            role="textbox"
          >
            {isTimedOut
              ? "You are timed out and can't send messages."
              : "You do not have permission to send messages in this channel."}
          </div>
        ) : fillMode ? (
          <FillBar
            fillMode={fillMode}
            firstInputRef={fillInputRef}
            onChangeValue={(name, val) => setParamValue(name, val)}
            onFocusParam={(name) =>
              setFillMode((prev) => (prev ? { ...prev, activeParam: name } : prev))
            }
            onMarkMissed={(name) =>
              setFillMode((prev) =>
                prev && !prev.missed.includes(name)
                  ? { ...prev, missed: [...prev.missed, name] }
                  : prev,
              )
            }
            onShowOptions={() => {
              setFillMode((prev) => (prev ? { ...prev, activeParam: null } : prev));
            }}
            onCollapseOptional={(paramName) => {
              setFillMode((prev) =>
                prev
                  ? {
                      ...prev,
                      expandedOptional: prev.expandedOptional.filter((n) => n !== paramName),
                      activeParam: null,
                    }
                  : prev,
              );
            }}
            onHideRequired={(paramName) => {
              setFillMode((prev) =>
                prev
                  ? {
                      ...prev,
                      hiddenRequired: prev.hiddenRequired.includes(paramName)
                        ? prev.hiddenRequired
                        : [...prev.hiddenRequired, paramName],
                      missed: prev.missed.filter((n) => n !== paramName),
                      activeParam: prev.activeParam === paramName ? null : prev.activeParam,
                    }
                  : prev,
              );
            }}
            onChangeNameDraft={(v) => {
              // Live regex check — if the typed name matches a command exactly,
              // swap to that command's spec (resetting values for its params).
              // If it doesn't match any built-in command's full name, drop
              // back into slash-popup mode using the draft as the query.
              const exact = slashCommands.find((c) => c.name === v);
              if (exact) {
                setFillMode((prev) => {
                  if (!prev) return prev;
                  if (exact.name === prev.command.name) {
                    return { ...prev, nameDraft: v };
                  }
                  const firstReq = (exact.params ?? []).find((p) => p.required);
                  return {
                    command: exact,
                    nameDraft: v,
                    values: {},
                    activeParam: firstReq ? firstReq.name : null,
                    missed: [],
                    expandedOptional: [],
                    hiddenRequired: [],
                  };
                });
                return;
              }
              // No exact match — exit fill mode and show the slash popup
              // filtered by the partial name.
              setFillMode(null);
              setValue(`/${v}`);
              setSlash({ query: v.toLowerCase() });
              setSlashIndex(0);
              requestAnimationFrame(() => {
                textRef.current?.focus();
                const len = textRef.current?.value.length ?? 0;
                textRef.current?.setSelectionRange(len, len);
              });
            }}
            onBackspaceToSlash={() => {
              setFillMode(null);
              setValue("/");
              setSlash({ query: "" });
              setSlashIndex(0);
              requestAnimationFrame(() => {
                textRef.current?.focus();
                const len = textRef.current?.value.length ?? 0;
                textRef.current?.setSelectionRange(len, len);
              });
            }}
            onSubmit={() => void submitFill()}
            onExit={exitFill}
            onMoveOptionsIndex={(delta) => {
              if (!fillMode) return;
              const params = fillMode.command.params ?? [];
              const list = params.filter(
                (p) =>
                  (p.required && fillMode.hiddenRequired.includes(p.name)) ||
                  (!p.required &&
                    !fillMode.expandedOptional.includes(p.name) &&
                    !fillMode.values[p.name]),
              );
              if (list.length === 0) return;
              setOptionsIndex((i) =>
                delta > 0 ? Math.min(i + 1, list.length - 1) : Math.max(i - 1, 0),
              );
            }}
            onPickCurrentOption={() => {
              if (!fillMode) return;
              const params = fillMode.command.params ?? [];
              const list = params.filter(
                (p) =>
                  (p.required && fillMode.hiddenRequired.includes(p.name)) ||
                  (!p.required &&
                    !fillMode.expandedOptional.includes(p.name) &&
                    !fillMode.values[p.name]),
              );
              if (list.length === 0) return;
              const picked = list[Math.min(Math.max(optionsIndex, 0), list.length - 1)];
              if (!picked) return;
              setFillMode((prev) =>
                prev
                  ? picked.required
                    ? {
                        ...prev,
                        hiddenRequired: prev.hiddenRequired.filter((n) => n !== picked.name),
                        activeParam: picked.name,
                      }
                    : {
                        ...prev,
                        expandedOptional: [...prev.expandedOptional, picked.name],
                        activeParam: picked.name,
                      }
                  : prev,
              );
              setOptionsIndex(0);
              requestAnimationFrame(() => fillInputRef.current?.focus());
            }}
            onMoveMemberIndex={(delta) => {
              if (friendsList.length === 0) return;
              setMemberIndex((i) =>
                delta > 0
                  ? Math.min(i + 1, friendsList.length - 1)
                  : Math.max(i - 1, 0),
              );
            }}
            onPickCurrentMember={() => {
              if (!fillMode) return;
              const active = fillMode.activeParam;
              if (!active) return;
              const picked = friendsList[
                Math.min(Math.max(memberIndex, 0), friendsList.length - 1)
              ];
              if (!picked) return;
              const label = picked.display_name ?? picked.username;
              setMemberIndex(0);
              setParamValueAndAdvance(active, label);
            }}
            memberPickerOpen={friendsList.length > 0}
            onMoveSelectIndex={(delta) => {
              if (!activeSelectParam?.options?.length) return;
              const len = activeSelectParam.options.length;
              setSelectIndex((i) =>
                delta > 0 ? Math.min(i + 1, len - 1) : Math.max(i - 1, 0),
              );
            }}
            onPickCurrentSelect={() => {
              if (!fillMode || !activeSelectParam?.options?.length) return;
              const opts = activeSelectParam.options;
              const picked =
                opts[Math.min(Math.max(selectIndex, 0), opts.length - 1)];
              if (!picked) return;
              setSelectIndex(0);
              setParamValueAndAdvance(activeSelectParam.name, picked.value);
            }}
            selectPickerOpen={(activeSelectParam?.options?.length ?? 0) > 0}
          />
        ) : (
        <div className={styles.inputWrap}>
          <div
            ref={mirrorRef}
            className={styles.inputMirror}
            aria-hidden="true"
          >
            {mentionMirror}
          </div>
        <textarea
          ref={textRef}
          className={styles.input}
          placeholder={`Message #${channelName}`}
          value={value}
          rows={1}
          onChange={onChange}
          onScroll={(e) => {
            const m = mirrorRef.current;
            if (m) m.scrollTop = e.currentTarget.scrollTop;
          }}
          onKeyDown={(e) => {
            if (mention && mentionSuggestions.length > 0) {
              if (e.key === "Escape") {
                e.preventDefault();
                setMention(null);
                return;
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setMentionIndex((i) =>
                  Math.min(i + 1, mentionSuggestions.length - 1),
                );
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setMentionIndex((i) => Math.max(i - 1, 0));
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                const idx = Math.min(
                  Math.max(mentionIndex, 0),
                  mentionSuggestions.length - 1,
                );
                const picked = mentionSuggestions[idx];
                if (picked) {
                  e.preventDefault();
                  applyMention(picked);
                }
                return;
              }
            }
            if (slash) {
              const list = slashMatches;
              if (e.key === "Escape") {
                e.preventDefault();
                setSlash(null);
                return;
              }
              if (list.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSlashIndex((i) => Math.min(i + 1, list.length - 1));
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSlashIndex((i) => Math.max(i - 1, 0));
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  // Guard against a stale index (e.g. list shrank between
                  // the last render and the Enter press).
                  const idx = Math.min(Math.max(slashIndex, 0), list.length - 1);
                  const picked = list[idx];
                  if (picked) {
                    e.preventDefault();
                    applySlash(picked);
                  }
                  return;
                }
              }
            }
            if (autocomplete && matches.length > 0 && (e.key === "Enter" || e.key === "Tab")) {
              e.preventDefault();
              applyEmoji(matches[0]);
              return;
            }
            if (e.key === "Escape" && autocomplete) {
              setAutocomplete(null);
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        </div>
        )}
        {showCounter && (
          <span className={`${styles.counter} ${over ? styles.counterOver : ""}`}>
            {MAX_LEN - value.length}
          </span>
        )}
        <div className={styles.actions}>
          {!hideRichActions && (
            <>
              <button className={styles.actionBtn} aria-label="Send a gift" disabled title="Gift (disabled)">
                <GiftIcon width={20} height={20} />
              </button>
              <button
                className={styles.actionBtn}
                aria-label="Open GIF picker"
                title="GIF"
                disabled={!canSend}
                onClick={(e) => openPicker(e, "gif")}
              >
                <GifIcon width={20} height={20} />
              </button>
              <button
                className={styles.actionBtn}
                aria-label="Open sticker picker"
                title="Stickers"
                disabled={!canSend}
                onClick={(e) => openPicker(e, "sticker")}
              >
                <StickerIcon width={20} height={20} />
              </button>
            </>
          )}
          <button
            className={styles.actionBtn}
            aria-label="Add Emoji"
            disabled={!canSend}
            onClick={(e) => openPicker(e, "emoji")}
          >
            <EmojiIcon width={20} height={20} />
          </button>
          <button className={styles.actionBtn} aria-label="Apps" disabled title="Apps (disabled)">
            <AppsIcon width={20} height={20} />
          </button>
          {settings.show_send_button === 1 && (
            <button
              className={`${styles.actionBtn} ${styles.sendBtn}`}
              aria-label="Send Message"
              title="Send"
              disabled={!canSend || sending || over || (value.trim().length === 0 && pending.length === 0)}
              onClick={() => void send()}
            >
              <SendIcon width={20} height={20} />
            </button>
          )}
        </div>
        </div>
      </div>

      {plusMenu && (
        <ContextMenu
          x={plusMenu.x}
          y={plusMenu.y}
          anchorBottom
          items={plusItems}
          onClose={() => setPlusMenu(null)}
        />
      )}
      {picker && (
        <ExpressionPicker
          initialTab={picker.tab}
          activeGuildId={serverId ?? null}
          onInsert={insertEmoji}
          onSendAttachment={sendAttachment}
          onClose={() => setPicker(null)}
          style={{ left: Math.max(8, picker.x), top: Math.max(8, picker.y) }}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// FillBar — the textarea-replacement that renders /cmd + a chip per param.
// Every pill is always an editable input; the user can click any pill or the
// tail input freely without focus enforcement. Empty required pills turn red
// on blur.
// ─────────────────────────────────────────────────────────────────────────────

interface FillBarProps {
  fillMode: {
    command: SlashCommand;
    nameDraft: string;
    values: Record<string, string>;
    activeParam: string | null;
    missed: string[];
    expandedOptional: string[];
    hiddenRequired: string[];
  };
  firstInputRef: React.RefObject<HTMLInputElement | null>;
  onChangeValue: (name: string, value: string) => void;
  onChangeNameDraft: (value: string) => void;
  onFocusParam: (name: string | null) => void;
  onMarkMissed: (name: string) => void;
  onShowOptions: () => void;
  onCollapseOptional: (name: string) => void;
  onHideRequired: (name: string) => void;
  onSubmit: () => void;
  onExit: () => void;
  onBackspaceToSlash: () => void;
  /** Pick the param the parent's `optionsIndex` is pointing at (Enter key). */
  onPickCurrentOption: () => void;
  /** Move the OPTIONS popup highlight by ±1. */
  onMoveOptionsIndex: (delta: 1 | -1) => void;
  /** Move the MEMBERS picker highlight by ±1 (only when active param is `user`). */
  onMoveMemberIndex: (delta: 1 | -1) => void;
  /** Pick the currently-highlighted member (Enter inside the user pill). */
  onPickCurrentMember: () => void;
  /** True iff the user picker has at least one selectable row. */
  memberPickerOpen: boolean;
  /** Move the value-SELECT picker highlight by ±1 (active param is `select`). */
  onMoveSelectIndex: (delta: 1 | -1) => void;
  /** Pick the currently-highlighted select option (Enter inside a select pill). */
  onPickCurrentSelect: () => void;
  /** True iff the active param is a `select` and has options. */
  selectPickerOpen: boolean;
}

function FillBar({
  fillMode,
  firstInputRef,
  onChangeValue,
  onChangeNameDraft,
  onFocusParam,
  onMarkMissed,
  onShowOptions,
  onCollapseOptional,
  onHideRequired,
  onSubmit,
  onExit,
  onBackspaceToSlash,
  onPickCurrentOption,
  onMoveOptionsIndex,
  onMoveMemberIndex,
  onPickCurrentMember,
  memberPickerOpen,
  onMoveSelectIndex,
  onPickCurrentSelect,
  selectPickerOpen,
}: FillBarProps) {
  const { command, values, missed, expandedOptional, hiddenRequired } = fillMode;
  const params = command.params ?? [];
  const required = params.filter((p) => p.required && !hiddenRequired.includes(p.name));
  const optional = params.filter((p) => !p.required);
  const expandedOptionalParams: SlashParam[] = optional.filter(
    (p) => expandedOptional.includes(p.name) || values[p.name],
  );
  const remainingOptional =
    optional.length - expandedOptionalParams.length + hiddenRequired.length;

  // Ordered list of visible pills, in render order — required first, then any
  // expanded optionals. Each gets an input the user can focus directly.
  const visiblePills: SlashParam[] = [...required, ...expandedOptionalParams];

  // Refs for every input (pills + tail) so arrow / backspace can move focus.
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  // Navigation chain — what ArrowLeft/Right move focus across, in left-to-right
  // visual order: the editable `/cmd` input, then each pill, then the trailing
  // free-text input. Backspace also walks back through this chain.
  const orderedNames = ["__name__", ...visiblePills.map((p) => p.name), "__tail__"];

  // Whenever the parent advances `activeParam` (e.g. after picking a member /
  // select option), move the caret to that pill's input so the user can keep
  // typing without re-clicking.
  //
  // Caret lands at the END of any existing value, not the start: if the RAF
  // happens to fire after the user's first keystroke (because typing started
  // before the auto-focus committed), placing the caret at 0 caused every
  // subsequent character to be inserted before the previous one — text came
  // out backwards. End-of-value also feels right when re-focusing a partially
  // typed chip.
  const activeParamName = fillMode.activeParam;
  useEffect(() => {
    if (!activeParamName) return;
    const el = inputRefs.current[activeParamName];
    if (!el) return;
    requestAnimationFrame(() => {
      el.focus();
      try {
        const end = el.value.length;
        el.setSelectionRange(end, end);
      } catch {
        /* some input types don't support selection ranges */
      }
    });
  }, [activeParamName]);

  function setInputRef(name: string, el: HTMLInputElement | null) {
    inputRefs.current[name] = el;
    if (name === visiblePills[0]?.name && firstInputRef && "current" in firstInputRef) {
      (firstInputRef as React.MutableRefObject<HTMLInputElement | null>).current = el;
    }
  }

  function focusByName(name: string, caret: "start" | "end") {
    const el = inputRefs.current[name];
    if (!el) return;
    el.focus();
    const pos = caret === "start" ? 0 : el.value.length;
    requestAnimationFrame(() => {
      try {
        el.setSelectionRange(pos, pos);
      } catch {
        /* some input types don't support selection ranges */
      }
    });
  }

  function neighborName(currentName: string, dir: -1 | 1): string | null {
    const idx = orderedNames.indexOf(currentName);
    if (idx < 0) return null;
    const j = idx + dir;
    if (j < 0 || j >= orderedNames.length) return null;
    return orderedNames[j];
  }

  function pillClass(p: SlashParam) {
    const filled = !!values[p.name];
    const isMissed = missed.includes(p.name);
    // Filled user pills render as a Discord mention chip (blurple-tinted bg).
    const isUserMention = p.kind === "user" && filled;
    return [
      slashQueryStyles.paramPill,
      filled ? slashQueryStyles.paramPillFilled : "",
      isMissed ? slashQueryStyles.paramPillMissed : "",
      isUserMention ? slashQueryStyles.paramPillMention : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  function commonKeyDown(name: string, e: React.KeyboardEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd =
      el.selectionStart === el.value.length && el.selectionEnd === el.value.length;

    if (e.key === "Escape") {
      e.preventDefault();
      onExit();
      return true;
    }
    // When the focused pill is a `user` param and the picker has results,
    // arrow keys drive the highlight and Enter picks the highlighted member.
    const focusedParam = (command.params ?? []).find((p) => p.name === name);
    if (focusedParam?.kind === "user" && memberPickerOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        onMoveMemberIndex(1);
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        onMoveMemberIndex(-1);
        return true;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        onPickCurrentMember();
        return true;
      }
    }
    // Same shape for `select`-kind params (delete_messages, duration, …).
    if (focusedParam?.kind === "select" && selectPickerOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        onMoveSelectIndex(1);
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        onMoveSelectIndex(-1);
        return true;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        onPickCurrentSelect();
        return true;
      }
    }
    // When no chip is focused, the in-fill OPTIONS popup drives arrow/Enter.
    const optionsCount =
      (command.params ?? []).filter(
        (p) =>
          (p.required && hiddenRequired.includes(p.name)) ||
          (!p.required && !expandedOptional.includes(p.name) && !values[p.name]),
      ).length;
    if (fillMode.activeParam === null && optionsCount > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        onMoveOptionsIndex(1);
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        onMoveOptionsIndex(-1);
        return true;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        onPickCurrentOption();
        return true;
      }
    }
    if (e.key === "Enter") {
      e.preventDefault();
      onSubmit();
      return true;
    }
    if (e.key === "ArrowLeft" && atStart) {
      const prev = neighborName(name, -1);
      if (prev) {
        e.preventDefault();
        focusByName(prev, "end");
        return true;
      }
    }
    if (e.key === "ArrowRight" && atEnd) {
      const next = neighborName(name, 1);
      if (next) {
        e.preventDefault();
        focusByName(next, "start");
        return true;
      }
    }
    if (e.key === "Backspace" && atStart && el.value === "") {
      // Tail backspace: remove the last chip entirely (optional → collapse;
      // required → hide until submit validation brings it back). `/cmd` stays.
      // If no chips are visible, the tail acts as a continuation of the command
      // name itself — one backspace eats one char of `/cmd` (e.g. /msg → /ms).
      if (name === "__tail__") {
        const lastPill = visiblePills[visiblePills.length - 1];
        if (lastPill) {
          e.preventDefault();
          onChangeValue(lastPill.name, "");
          if (lastPill.required) onHideRequired(lastPill.name);
          else onCollapseOptional(lastPill.name);
          return true;
        }
        if (fillMode.nameDraft) {
          e.preventDefault();
          onChangeNameDraft(fillMode.nameDraft.slice(0, -1));
          return true;
        }
      }
      // Pill backspace inside an empty box → remove the chip entirely.
      // Optional → collapse; required → hide (until submit validation re-adds
      // it). Either way `/cmd` stays visible. Focus jumps to the next neighbor
      // (or tail), so the cursor lands somewhere natural.
      const param = params.find((p) => p.name === name);
      if (param) {
        e.preventDefault();
        const next = neighborName(name, 1) ?? "__tail__";
        onChangeValue(param.name, "");
        if (param.required) onHideRequired(param.name);
        else onCollapseOptional(param.name);
        focusByName(next, "start");
        return true;
      }
      e.preventDefault();
      return true;
    }
    return false;
  }

  function renderPill(p: SlashParam) {
    const v = values[p.name] ?? "";
    return (
      <span
        key={p.name}
        className={pillClass(p)}
        // Clicking the label or empty area of the pill should focus the inner
        // input — a plain <span> label doesn't behave like a real <label
        // htmlFor>, so without this the caret never lands in the pill text
        // and arrow keys / typing go nowhere.
        onMouseDown={(e) => {
          const input = inputRefs.current[p.name];
          if (!input) return;
          if (e.target !== input) {
            e.preventDefault();
            input.focus();
            // Drop the caret at the end of whatever's already typed.
            requestAnimationFrame(() => {
              try {
                input.setSelectionRange(input.value.length, input.value.length);
              } catch {
                /* setSelectionRange unsupported on some input types */
              }
            });
          }
        }}
      >
        <span className={slashQueryStyles.paramPillLabel}>{p.name}</span>
        <input
          ref={(el) => setInputRef(p.name, el)}
          className={slashQueryStyles.paramPillInput}
          placeholder=""
          value={v}
          style={{ width: `${v.length + 1}ch` }}
          onFocus={() => onFocusParam(p.name)}
          onBlur={() => {
            if (p.required && !values[p.name]) onMarkMissed(p.name);
          }}
          onChange={(e) => onChangeValue(p.name, e.target.value)}
          onKeyDown={(e) => commonKeyDown(p.name, e)}
        />
      </span>
    );
  }

  return (
    <div className={slashQueryStyles.commandBar}>
      <span className={slashQueryStyles.commandSlashChip}>/</span>
      <input
        ref={(el) => setInputRef("__name__", el)}
        className={slashQueryStyles.commandNameInput}
        value={`/${fillMode.nameDraft}`}
        style={{ width: `${fillMode.nameDraft.length + 2}ch` }}
        onChange={(e) => {
          const v = e.target.value;
          // Strip the leading "/" the user can never delete; if they wipe it
          // out entirely we drop back into slash-popup mode.
          const draft = v.startsWith("/") ? v.slice(1) : v;
          onChangeNameDraft(draft);
        }}
        onKeyDown={(e) => {
          const el = e.currentTarget;
          if (
            e.key === "Backspace" &&
            (el.value === "/" || el.value === "")
          ) {
            e.preventDefault();
            onBackspaceToSlash();
            return;
          }
          // ArrowRight at the end of `/cmd` → jump to the next element (first
          // pill, or tail). ArrowLeft at the start is a no-op (nothing before).
          const atEnd =
            el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
          if (e.key === "ArrowRight" && atEnd) {
            const next = neighborName("__name__", 1);
            if (next) {
              e.preventDefault();
              focusByName(next, "start");
            }
          }
        }}
      />
      {visiblePills.map(renderPill)}
      {remainingOptional > 0 && (
        <span
          className={slashQueryStyles.commandPlusOptional}
          onMouseDown={(e) => {
            e.preventDefault();
            onShowOptions();
          }}
        >
          +{remainingOptional} option{remainingOptional > 1 ? "s" : ""}
        </span>
      )}
      {/* Tail input — gives the user a click-anywhere landing after the pills.
          Focus here clears activeParam so the arg-hint shows the command itself. */}
      <input
        ref={(el) => setInputRef("__tail__", el)}
        className={slashQueryStyles.commandInput}
        placeholder=""
        value={values.__tail__ ?? ""}
        onFocus={() => onFocusParam(null)}
        onChange={(e) => onChangeValue("__tail__", e.target.value)}
        onKeyDown={(e) => commonKeyDown("__tail__", e)}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MentionPopup — the `@`-mention autocomplete. Purely presentational; the
// parent owns the suggestion list + selected index (mirrors SlashMembersPopup's
// contract). Reuses SlashQuery.module.css popup chrome so it sits in the same
// visual family as the slash-command and `/ban user` pickers — NOT a new popup
// system. Member rows use the existing avatar-row style; role rows use RolePill;
// @everyone / @here render as a special row.
// ─────────────────────────────────────────────────────────────────────────────

interface MentionPopupProps {
  suggestions: MentionSuggestion[];
  selectedIndex: number;
  onHover: (index: number) => void;
  onPick: (suggestion: MentionSuggestion) => void;
}

function MentionPopup({ suggestions, selectedIndex, onHover, onPick }: MentionPopupProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.children[selectedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (suggestions.length === 0) return null;

  return (
    <div className={slashQueryStyles.popup}>
      <div className={slashQueryStyles.header}>
        <span className={slashQueryStyles.headerLabel}>Mentions</span>
      </div>
      <div ref={listRef} className={slashQueryStyles.memberList}>
        {suggestions.map((s, i) => {
          const active = i === selectedIndex;
          return (
            <button
              key={s.key}
              type="button"
              className={`${slashQueryStyles.memberRow} ${
                active ? slashQueryStyles.memberRowActive : ""
              }`}
              onMouseEnter={() => onHover(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(s);
              }}
            >
              {s.kind === "member" && (
                <>
                  <Avatar
                    src={s.member.avatar_url}
                    alt={s.member.display_name ?? s.member.username}
                    seed={s.member.user_id}
                    size={28}
                  />
                  <span className={slashQueryStyles.memberName}>
                    {s.member.display_name ?? s.member.username}
                  </span>
                  <span className={slashQueryStyles.memberHandle}>
                    {s.member.username}
                  </span>
                </>
              )}
              {s.kind === "role" && (
                <>
                  <span className={styles.mentionGlyph} aria-hidden="true">
                    @
                  </span>
                  <RolePill
                    name={s.role.name}
                    color={roleColorHex(s.role.color)}
                  />
                  <span className={slashQueryStyles.memberHandle}>Role</span>
                </>
              )}
              {s.kind === "special" && (
                <>
                  <span className={styles.mentionGlyph} aria-hidden="true">
                    @
                  </span>
                  <span className={slashQueryStyles.memberName}>
                    @{s.name}
                  </span>
                  <span className={slashQueryStyles.memberHandle}>
                    {s.name === "everyone"
                      ? "Notify everyone in this channel"
                      : "Notify online members in this channel"}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
