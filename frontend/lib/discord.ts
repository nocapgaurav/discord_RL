/** Shared domain types mirroring the backend Pydantic response models. */

import { EMOJI_REGEX } from "@/lib/twemoji";

/** Channel discriminator. The UI currently creates `text` and `forum`. */
export type ChannelType =
  | "text"
  | "voice"
  | "forum"
  | "announcement"
  | "stage"
  | "media"
  | "category";

/** A permission overwrite in Discord's compact channel-object shape.
 *  Mirrors `ChannelOverwriteEmbed` in `backend/app/schemas/channels.py`:
 *  `id` is the target (role id or user id) as a string, `type` is `0` for a
 *  role / `1` for a member, and `allow`/`deny` are decimal-string bitfields. */
export interface ChannelOverwriteEmbed {
  id: string;
  /** `0` = role overwrite, `1` = member overwrite. */
  type: number;
  allow: string;
  deny: string;
}

/** Mirrors `ChannelResponse` in `backend/app/schemas/channels.py`. */
export interface Channel {
  channel_id: number;
  server_id: number | null;
  category_id: number | null;
  parent_channel_id?: number | null;
  name: string | null;
  type: string;
  position: number;
  topic?: string | null;
  is_nsfw?: number;
  rate_limit_per_user?: number;
  default_auto_archive_minutes?: number;
  /** Channel flags bitfield. Forum REQUIRE_TAG = bit 1<<4 (16). */
  flags?: number;
  /** Forum default layout: 0 = not set, 1 = list, 2 = gallery. */
  default_forum_layout?: number;
  /** Forum default sort: 0 = recent activity, 1 = creation date. */
  default_sort_order?: number | null;
  /** Forum tag matching: 0 = match some (OR), 1 = match all (AND). */
  default_tag_setting?: number;
  /** Per-post-thread message slowmode in seconds. */
  default_thread_rate_limit_per_user?: number;
  /** Forum default-reaction unicode emoji. */
  default_reaction_emoji?: string | null;
  default_reaction_emoji_id?: number | null;
  last_message_id?: number | null;
  created_at?: string;
  permission_overwrites?: ChannelOverwriteEmbed[];
  /** `true` when `@everyone` is denied `view_channels` — render the lock icon. */
  is_private?: boolean;
  /** True when the current user has muted this channel — drives the guild's
   *  "Hide Muted Channels" filter. Populated by the guild channel-list API. */
  muted?: boolean;
  /** True when the current user opted out of this channel in Browse Channels —
   *  the sidebar hides it. Populated by the guild channel-list API. */
  hidden?: boolean;
}

/** Forum REQUIRE_TAG flag bit (Discord ChannelFlags). */
export const CHANNEL_FLAG_REQUIRE_TAG = 1 << 4; // 16

/** PINNED flag bit (Discord ChannelFlags) — a forum post pinned to the top. */
export const CHANNEL_FLAG_PINNED = 1 << 1; // 2

/** Mirrors `ChannelInviteRow` in `backend/app/api/tail.py`. */
export interface ChannelInvite {
  invite_id: number;
  code: string;
  server_id: number;
  channel_id: number;
  inviter_id: number | null;
  inviter_name: string | null;
  inviter_avatar_url: string | null;
  uses: number;
  max_uses: number | null;
  max_age_secs: number | null;
  temporary: number;
  expires_at: string | null;
  created_at: string;
}

/** Mirrors `GuildCategoryResponse` in `backend/app/schemas/servers.py`. */
export interface Category {
  category_id: number;
  server_id: number;
  name: string;
  position: number;
}

/** Mirrors `BrowseChannelRow` in `backend/app/schemas/channel_browse.py`. */
export interface BrowseChannelRow {
  channel_id: number;
  category_id: number | null;
  name: string | null;
  type: string;
  position: number;
  topic: string | null;
  is_private: boolean;
  /** ISO-8601 UTC of the most recent message — "Active <x> ago". Null if empty. */
  last_activity_at: string | null;
  /** Active-thread count for forum/media channels — "N Active Posts". Null otherwise. */
  active_post_count: number | null;
  /** True when this channel is checked (visible in the user's sidebar). */
  opted_in: boolean;
}

/** Mirrors `BrowseCategoryGroup` in `backend/app/schemas/channel_browse.py`. */
export interface BrowseCategoryGroup {
  /** Null for the synthetic "Uncategorized" group (no Follow toggle). */
  category_id: number | null;
  name: string;
  position: number;
  following: boolean;
  channels: BrowseChannelRow[];
}

/** Mirrors `BrowseChannelsResponse` in `backend/app/schemas/channel_browse.py`. */
export interface BrowseChannelsResponse {
  groups: BrowseCategoryGroup[];
}

/** Mirrors `GuildResponse` (only the fields the channel/server-rail UI needs). */
export interface Guild {
  server_id: number;
  name: string;
  /** User id of the guild owner (mirrors `GuildResponse.owner_id`). */
  owner_id: number;
  icon_url: string | null;
  /** Number of active boosts on this server (Discord ≥0). */
  boost_count?: number;
  /** 0 = no boost; tiers 1/2/3 unlock more emoji / sticker / sound slots. */
  boost_level?: number;
  /** Server-wide "Pause Invites" toggle — when true, all invites are suspended. */
  invites_paused?: boolean;
  /** The guild's default invite-landing channel (system channel), or null. */
  system_channel_id?: number | null;
}

/** Mirrors `GuildInviteRow` in `backend/app/api/tail.py` — invite + inviter + channel. */
export interface GuildInvite extends ChannelInvite {
  /** Name of the target channel (e.g. `general`) for the "#general" subtext. */
  channel_name: string | null;
}

/** Boosts required to reach each tier (Discord's published thresholds). */
export const BOOST_TIER_THRESHOLDS = [2, 7, 14, 14] as const;

export const VOICE_TYPES = new Set<string>(["voice", "stage"]);
export const FORUM_TYPES = new Set<string>(["forum", "media"]);

/** Mirrors `ForumTagResponse` in `backend/app/schemas/forum.py`. */
export interface ForumTag {
  tag_id: number;
  channel_id: number;
  name: string;
  emoji: string | null;
  custom_emoji_id: number | null;
  /** 1 when only moderators may apply this tag. */
  moderated: number;
  position: number;
}

/** Mirrors `ForumPostResponse` in `backend/app/schemas/forum.py`. */
export interface ForumPost {
  channel_id: number;
  parent_channel_id: number;
  server_id: number;
  name: string;
  owner_id: number;
  owner_name: string;
  owner_avatar_url: string | null;
  /** Includes the OP. Card renders `message_count - 1` as reply count. */
  message_count: number;
  /** ISO-8601 UTC; convert to local TZ on display. */
  last_active_at: string;
  /** Newest message id in the post — compared against the read marker for the "NEW" pill. */
  last_message_id: number | null;
  created_at: string;
  archived: boolean;
  op_message_id: number | null;
  op_message_preview: string | null;
  applied_tag_ids: number[];
  /** Whether the current user follows this post — drives Follow/Unfollow toggle. */
  following: boolean;
  /** Whether the post is pinned (sorts to top + shows a pin badge). */
  pinned: boolean;
}

/* ── Messaging types (mirror backend/app/schemas/messages.py) ────────────── */

export interface MessageAuthor {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  /** Hex (#RRGGBB) of the author's highest colored role in the guild, or null. */
  color?: string | null;
  /** Per-server nickname in the current guild (null in DMs / when unset).
   *  Takes precedence over display_name when rendering the author. */
  nickname?: string | null;
}

/**
 * True when a message body is only emoji (+ whitespace) and ≤27 emoji — Discord
 * renders these "jumbo" (≈3× size). Returns false for any text content.
 */
export function isJumboEmoji(content: string): boolean {
  // Custom emoji arrive as `<:name:id>` / `<a:name:id>` tokens — count them as
  // emoji too, then verify the remainder is only unicode emoji + whitespace.
  const customRe = /<a?:\w+:\d+>/g;
  const customMatches = content.match(customRe) ?? [];
  const stripped = content.replace(customRe, "").replace(/\s+/g, "");
  let unicodeCount = 0;
  if (stripped) {
    const matches = stripped.match(EMOJI_REGEX);
    if (!matches || matches.join("").length !== stripped.length) return false;
    unicodeCount = matches.length;
  }
  const total = customMatches.length + unicodeCount;
  return total > 0 && total <= 27;
}

export interface Attachment {
  attachment_id: number;
  file_url: string;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  is_spoiler: boolean;
  is_mature: boolean;
  is_graphic: boolean;
  description: string | null;
}

export interface ReactionGroup {
  emoji: string | null;
  custom_emoji_id: number | null;
  count: number;
  me: boolean;
}

export interface ReferencedMessage {
  /** `reply` and `forward` show a header above the message; `wave` renders
   *  an L-shape connector to the user_join row this sticker waved at. */
  ref_type: "reply" | "forward" | "wave";
  message_id: number | null;
  channel_id: number | null;
  /** Source channel name — used in the forwarded card's footer. */
  channel_name?: string | null;
  /** Source guild id — used to route to the source on footer click. */
  server_id?: number | null;
  /** Source guild name — shown in the footer when forwarding across guilds. */
  server_name?: string | null;
  author: MessageAuthor | null;
  content: string | null;
  /** Timestamp of the referenced source message (UTC ISO-8601). */
  created_at?: string | null;
  /** Attachments belonging to the referenced source message — populated for
   *  `forward` refs so the forwarded card can render the original image / file /
   *  sticker verbatim. Empty array for `reply` / `wave`. */
  attachments: Attachment[];
}

export interface PollAnswer {
  answer_id: number;
  ordinal: number;
  text: string;
  emoji: string | null;
  count: number;
  me_voted: boolean;
}

export interface Poll {
  poll_id: number;
  question_text: string;
  allow_multiselect: boolean;
  expires_at: string;
  is_finalized: boolean;
  total_votes: number;
  answers: PollAnswer[];
}

export interface ThreadLastMessage {
  author: string;
  content: string;
}

export interface ThreadInfo {
  channel_id: number;
  name: string | null;
  message_count: number;
  last_message: ThreadLastMessage | null;
}

/** Sticker preview shown on a `user_join` row's "Wave to say hi!" button. */
export interface WaveSticker {
  id: string;
  name: string;
  format: string;
  asset: string;
}

/** Rotating join-copy + sticker preview attached to a `user_join` row. */
export interface JoinNotice {
  /** Pre-resolved line, e.g. "Hydra just slid into the server." */
  text: string;
  wave_sticker: WaveSticker;
}

/** Winning-answer snapshot inside a poll_result system message. */
export interface PollResultAnswer {
  answer_id: number;
  ordinal: number;
  text: string;
  emoji: string | null;
  count: number;
}

/** Closed-poll snapshot attached to a `poll_result` row. */
export interface PollResultSnapshot {
  poll_id: number;
  poll_message_id: number;
  question_text: string;
  total_votes: number;
  winning_answer: PollResultAnswer | null;
  winning_pct: number;
}

/** Mirrors `ThreadSummary` in `backend/app/schemas/channels.py`. */
export interface ThreadSummary {
  channel_id: number;
  parent_channel_id: number | null;
  server_id: number | null;
  name: string | null;
  owner_id: number;
  owner_name: string;
  owner_avatar_url: string | null;
  message_count: number;
  last_active_at: string;
  archived: boolean;
  /** Whether the current user follows this thread/forum post. */
  following?: boolean;
  /** True for a private (invite-only) thread — render the lock icon. */
  is_private?: boolean;
  /** Private threads: whether non-moderators with access can add others. */
  invitable?: boolean;
}

/** Mirrors `ActiveThreadMessagePreview` in `backend/app/schemas/channels.py`. */
export interface ActiveThreadMessagePreview {
  author_id: number;
  author_name: string;
  author_avatar_url: string | null;
  content: string;
}

/** Mirrors `ActiveThreadResponse` — one row in the All Active Threads modal. */
export interface ActiveThread {
  channel_id: number;
  name: string | null;
  parent_channel_id: number | null;
  parent_channel_name: string | null;
  last_active_at: string;
  message_count: number;
  last_message: ActiveThreadMessagePreview | null;
  icon_user_id: number;
  icon_avatar_url: string | null;
}

export interface Message {
  message_id: number;
  channel_id: number;
  user_id: number;
  content: string | null;
  message_type: string;
  reply_to_message_id: number | null;
  is_pinned: number;
  flags: number;
  mentions_everyone: number;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  author: MessageAuthor | null;
  attachments: Attachment[];
  reactions: ReactionGroup[];
  referenced_message: ReferencedMessage | null;
  poll: Poll | null;
  thread: ThreadInfo | null;
  /** Populated only when `message_type === "user_join"`. */
  join_notice: JoinNotice | null;
  /** Populated only when `message_type === "poll_result"`. */
  poll_result: PollResultSnapshot | null;
}

/** Mirrors `InboxSource` in `backend/app/api/inbox.py` — one collapsible group
 *  (= one channel) in the TopBar Inbox popover (Unreads / Mentions tabs). */
export interface InboxSource {
  server_id: number | null;
  server_name: string | null;
  server_icon_url: string | null;
  channel_id: number;
  channel_name: string | null;
  channel_type: string;
  category_name: string | null;
  unread_count: number;
  mention_count: number;
  notification_level: string;
  messages: Message[];
}

/** Mirrors `GuildMemberResponse` in `backend/app/schemas/servers.py`.
 *  Hydrated by the list endpoint with display_name/avatar/status/role color. */
export interface GuildMember {
  member_id: number;
  server_id: number;
  user_id: number;
  nickname: string | null;
  pronouns?: string | null;
  bio?: string | null;
  /** Member-level avatar override; falls back to `user_avatar_url`. */
  avatar_url: string | null;
  joined_at: string;
  pending_verification: number;
  join_method: string | null;
  /** Specific invite code / vanity used to join (when invite-based). Backs the
   *  Join Method column display + its invite-code filter. */
  join_source_id?: string | null;
  username: string | null;
  display_name: string | null;
  user_avatar_url: string | null;
  /** `online` | `idle` | `dnd` | `offline` | null. */
  status: string | null;
  /** Account-creation timestamp (ISO-8601 UTC) — backs the "Joined Discord"
   *  column + its date-range filter. Null if the user row was hard-deleted. */
  user_created_at?: string | null;
  top_role_color: string | null;
  is_owner: boolean;
  /** Role ids assigned to this member (excludes the implicit @everyone). */
  role_ids?: number[];
  /** The member's assigned roles in this guild (highest position first).
   *  Populated by `GET /guilds/{id}/members/{user_id}`; the bulk list
   *  endpoint leaves it empty. */
  roles?: MemberRole[];
  /** Highest hoisted role — decides the member-list section. Null = no
   *  hoisted role (member falls into the default section). */
  hoist_role?: MemberRole | null;
  /** Timeout expiry (ISO-8601 UTC) or null; a future value means the member is timed out. */
  communication_disabled_until?: string | null;
  /** The user who created the invite this member joined through. Populated only
   *  by the single-member detail endpoint (Mod View "Invited by"); null on the
   *  bulk list or for manual / unresolvable joins. */
  inviter?: InviterSummary | null;
}

/** The inviter resolved from a member's join code (Mod View "Invited by"). */
export interface InviterSummary {
  user_id: number;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

/** A member's message activity in a guild — Mod View "Server Activity". */
export interface MemberActivity {
  messages: number;
  links: number;
  media: number;
}

/** Channel metadata for the Server-Activity drill-down's per-channel-run header
 *  (mirrors backend `ActivityChannelInfo`). */
export interface ActivityChannel {
  channel_id: number;
  name: string | null;
  type: string;
  category_id: number | null;
  category_name: string | null;
}

/** A page of a member's messages in a guild — Mod View Server-Activity drill-down
 *  (mirrors backend `MemberMessagesResponse`). */
export interface MemberMessages {
  items: Message[];
  total: number;
  page: number;
  pages: number;
  /** channel_id (string key) → channel info, for the per-channel-run headers. */
  channels: Record<string, ActivityChannel>;
}

/** An audit-log entry (mirrors backend `AuditLogResponse`). `changes` is a JSON
 *  string of `{key, old_value?, new_value?}[]` (Discord shape) or null. */
export interface AuditLogEntry {
  log_id: number;
  server_id: number | null;
  actor_id: number;
  target_type: string;
  target_id: number | null;
  action_type: string;
  reason: string | null;
  changes: string | null;
  created_at: string;
}

/** A single role on a guild member (mirrors backend `MemberRole`). */
export interface MemberRole {
  role_id: number;
  name: string;
  color: number;
  position: number;
}

/** Mirrors `RoleResponse` in `backend/app/schemas/rbac.py`. */
export interface Role {
  role_id: number;
  server_id: number;
  name: string;
  /** Integer colour; `0` = "no colour". Convert with `lib/roleColor`. */
  color: number;
  position: number;
  icon_url: string | null;
  unicode_emoji: string | null;
  /** 0/1 integer booleans on the wire. */
  is_default: number;
  hoist: number;
  mentionable: number;
  /** Decimal-string bitfield — parse with `lib/permissions`. */
  permissions_bits: string;
}

/** Mirrors `PermissionResponse` in `backend/app/schemas/rbac.py` — one entry of
 *  the static 50-permission catalog. */
export interface Permission {
  id: number;
  key: string;
  /** general | membership | text | voice | stage | apps | events | advanced */
  category: string;
  bit_position: number;
  description: string | null;
}

/* ── Message search (mirrors backend/app/schemas/search.py) ─────────────── */

/** Discord's nine `has:` chips. Order matches the search dropdown. */
export type SearchHasFilter =
  | "image"
  | "video"
  | "link"
  | "file"
  | "embed"
  | "sound"
  | "poll"
  | "sticker"
  | "forward";

/** Sort mode for the results pane (Newest / Oldest / Most Relevant). */
export type SearchSortBy = "timestamp" | "relevance";
export type SearchSortOrder = "asc" | "desc";

/** Parsed filter state — the source of truth the search bar mutates. */
export interface SearchFilters {
  content: string;
  authorIds: number[];
  channelIds: number[];
  hasTypes: SearchHasFilter[];
  mentionIds: number[];
  /** UTC ISO-8601. Mutually exclusive with `during`. */
  before?: string | null;
  after?: string | null;
  during?: string | null;
  pinned?: boolean | null;
  sortBy: SearchSortBy;
  sortOrder: SearchSortOrder;
  offset: number;
  limit: number;
}

/** Mirrors `MessageSearchResponse` in the backend. */
export interface MessageSearchResponse {
  total_results: number;
  messages: Message[][];
  analytics_id: string | null;
}

/** A file uploaded but not yet attached to a message (staged in the composer). */
export interface UploadedAttachment {
  file_url: string;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  width?: number | null;
  height?: number | null;
  /** Spoiler flag (eye toggle / edit dialog) — renders blurred-until-clicked. */
  is_spoiler?: boolean;
  /** Alt text set from the edit dialog. */
  description?: string | null;
}

export function isImageAttachment(a: Attachment | UploadedAttachment): boolean {
  if (a.mime_type?.startsWith("image/")) return true;
  const name = ("file_name" in a ? a.file_name : null) ?? a.file_url;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name ?? "");
}

/** A Lottie sticker sent from the picker — served as `/stickers/<id>.json`. */
export function isLottieSticker(a: Attachment | UploadedAttachment): boolean {
  return /\/stickers\/.+\.json$/i.test(a.file_url);
}

export function isVideoAttachment(a: Attachment | UploadedAttachment): boolean {
  if (a.mime_type?.startsWith("video/")) return true;
  const name = ("file_name" in a ? a.file_name : null) ?? a.file_url;
  return /\.(mp4|webm|mov|mkv|m4v|ogv)$/i.test(name ?? "");
}

/**
 * Normalize a channel name the way Discord does for text/forum channels:
 * lowercase, collapse whitespace to single hyphens, drop disallowed characters.
 * Voice channels keep their raw display name.
 */
export function slugifyChannelName(raw: string, type: string): string {
  if (VOICE_TYPES.has(type)) return raw;
  return raw
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9\-_]/g, "")
    .replace(/-{2,}/g, "-");
}
