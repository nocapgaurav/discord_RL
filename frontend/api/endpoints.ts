/** Centralised URL constants — all relative, rewritten by next.config.mjs to backend. */

import type { SearchFilters } from "@/lib/discord";

/** Build the `?…` query string for `MESSAGE_SEARCH_ENDPOINTS.search()`.
 *  Multi-value filters emit repeated keys (`?author_id=1&author_id=2`), which
 *  is what FastAPI's `Optional[List[int]] = Query(...)` consumes. Falsy
 *  filters are omitted entirely so the URL stays compact. */
function buildSearchQuery(f: Partial<SearchFilters>): string {
  const p = new URLSearchParams();
  if (f.content) p.set("content", f.content);
  for (const id of f.authorIds ?? []) p.append("author_id", String(id));
  for (const id of f.channelIds ?? []) p.append("channel_id", String(id));
  for (const id of f.mentionIds ?? []) p.append("mentions", String(id));
  for (const h of f.hasTypes ?? []) p.append("has", h);
  if (f.before) p.set("before", f.before);
  if (f.after) p.set("after", f.after);
  if (f.during) p.set("during", f.during);
  if (f.pinned === true) p.set("pinned", "true");
  else if (f.pinned === false) p.set("pinned", "false");
  if (f.sortBy) p.set("sort_by", f.sortBy);
  if (f.sortOrder) p.set("sort_order", f.sortOrder);
  if (f.offset && f.offset > 0) p.set("offset", String(f.offset));
  if (f.limit && f.limit !== 25) p.set("limit", String(f.limit));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const USER_ENDPOINTS = {
  me: "/api/users/@me",
  byId: (id: number | string) => `/api/users/${id}`,
  mutualServers: (id: number) => `/api/users/${id}/mutual-servers`,
  mutualFriends: (id: number) => `/api/users/${id}/mutual-friends`,
  byIds: (ids: readonly number[]) =>
    `/api/users?ids=${ids.slice().sort((a, b) => a - b).join(",")}`,
  avatar: "/api/users/@me/avatar",
  banner: "/api/users/@me/banner",
  customStatus: "/api/users/@me/custom-status",
  settings: "/api/users/@me/settings",
  /** Persistent self_mute / self_deaf for the bottom user-panel toggles. */
  voiceState: "/api/users/@me/voice-state",
} as const;

export const USER_PROFILE_ENDPOINTS = {
  me: "/api/users/@me/profile",
} as const;

export const GUILD_ENDPOINTS = {
  list: "/api/users/@me/guilds",
  detail: (id: number) => `/api/guilds/${id}`,
  create: "/api/guilds",
  update: (id: number) => `/api/guilds/${id}`,
  memberMe: (guildId: number | string) => `/api/guilds/${guildId}/members/@me`,
  leave: (guildId: number) => `/api/guilds/${guildId}/members/@me`,
  /** Per-(current-user, guild) mute + notif-level + hide-muted overrides. */
  notificationSettings: (id: number) => `/api/guilds/${id}/notification_settings`,
  memberById: (guildId: number, userId: number | "@me") =>
    `/api/guilds/${guildId}/members/${userId}`,
  channels: (id: number) => `/api/guilds/${id}/channels`,
  createChannel: (id: number) => `/api/guilds/${id}/channels`,
  reorderChannels: (id: number) => `/api/guilds/${id}/channels`,
  /** Channel browser: channels grouped by category + per-user opt-in/follow state. */
  browseChannels: (id: number) => `/api/guilds/${id}/browse-channels`,
  /** PUT — toggle following a category (opts into all its channels). */
  categoryFollow: (id: number, categoryId: number) =>
    `/api/guilds/${id}/categories/${categoryId}/follow`,
  categories: (id: number) => `/api/guilds/${id}/categories`,
  createCategory: (id: number) => `/api/guilds/${id}/categories`,
  reorderCategories: (id: number) => `/api/guilds/${id}/categories`,
  category: (id: number, categoryId: number) =>
    `/api/guilds/${id}/categories/${categoryId}`,
  /** GET — guild members. Pass `channelId` to scope the roster to members who
   *  can `view_channels` in that channel (the right-side panel uses this). With
   *  no `channelId` the URL is byte-identical to the unscoped roster so existing
   *  SWR keys (member counts, Server Settings → Members) are unaffected. */
  members: (id: number, channelId?: number) =>
    channelId == null
      ? `/api/guilds/${id}/members`
      : `/api/guilds/${id}/members?channel_id=${channelId}`,
  /** POST — transfer ownership of the guild to another member (owner only). */
  transferOwner: (id: number) => `/api/guilds/${id}/owner`,
  roles: (id: number) => `/api/guilds/${id}/roles`,
  memberRole: (guildId: number, userId: number, roleId: number) =>
    `/api/guilds/${guildId}/members/${userId}/roles/${roleId}`,
  bans: (id: number) => `/api/guilds/${id}/bans`,
  banByUser: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/bans/${userId}`,
  icon: (id: number) => `/api/guilds/${id}/icon`,
  emojis: (id: number) => `/api/guilds/${id}/emojis`,
  emoji: (id: number, emojiId: number) => `/api/guilds/${id}/emojis/${emojiId}`,
  emojiUpload: (id: number) => `/api/guilds/${id}/emojis/upload`,
  stickers: (id: number) => `/api/guilds/${id}/stickers`,
  stickerUpload: (id: number) => `/api/guilds/${id}/stickers/upload`,
  sticker: (id: number, stickerId: number) =>
    `/api/guilds/${id}/stickers/${stickerId}`,
  sounds: (id: number) => `/api/guilds/${id}/sounds`,
  /** GET — every non-archived thread across the guild (All Active Threads modal). */
  activeThreads: (id: number) => `/api/guilds/${id}/threads/active`,
} as const;

export const MESSAGE_SEARCH_ENDPOINTS = {
  /** `GET /api/guilds/{guild_id}/messages/search?…` with filters serialized. */
  search: (guildId: number, filters: Partial<SearchFilters>) =>
    `/api/guilds/${guildId}/messages/search${buildSearchQuery(filters)}`,
  /** `GET /api/channels/{channel_id}/messages/search?…` — channel-scoped
   *  variant for DM / group-DM consumers. Drops `channel_id` from the query
   *  string since the path already names the channel. */
  searchInChannel: (
    channelId: number,
    filters: Partial<SearchFilters>,
    scope: "channel" | "all_dms" = "channel",
  ) => {
    // Strip channelIds before serializing — the path already scopes the
    // search; sending `channel_id=...` would be ignored by the backend but
    // bloats the URL.
    const { channelIds: _drop, ...rest } = filters;
    void _drop;
    // `all_dms` (the "Search across all my DMs" preference) widens the backend
    // search to every DM the user is in; `channel` keeps it to this DM.
    const scopeSuffix = scope === "all_dms"
      ? `${buildSearchQuery(rest) ? "&" : "?"}scope=all_dms`
      : "";
    return `/api/channels/${channelId}/messages/search${buildSearchQuery(rest)}${scopeSuffix}`;
  },
} as const;

/** Quick Switcher ("Find or start a conversation" / ⌘-K jump bar). */
export const QUICK_SWITCHER_ENDPOINTS = {
  /** GET — unified search. `filter` ∈ all|text|voice|user|guild (maps `# ! @ *`).
   *  `recentIds` (most-recent-first) seeds the empty-state "Previous Channels". */
  search: (
    query: string,
    filter: "all" | "text" | "voice" | "user" | "guild",
    recentIds: readonly number[],
  ): string => {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (filter !== "all") p.set("filter", filter);
    if (recentIds.length > 0) p.set("recent_channel_ids", recentIds.join(","));
    const s = p.toString();
    return `/api/quick-switcher${s ? `?${s}` : ""}`;
  },
} as const;

/** Notification inbox (the bell popover) — backed by the `notifications` table. */
export const NOTIFICATION_ENDPOINTS = {
  /** GET — most recent notifications (enriched with `target`), newest first. */
  list: (limit = 25) => `/api/users/@me/notifications?limit=${limit}`,
  /** GET — unread count for the bell badge. */
  unreadCount: "/api/users/@me/notifications/unread-count",
  /** POST — mark one notification read. */
  markRead: (notificationId: number) =>
    `/api/users/@me/notifications/${notificationId}/read`,
  /** POST — mark every notification read. */
  markAllRead: "/api/users/@me/notifications/read-all",
} as const;

/** Server-backed unread / mention read-state (channel_reads). */
export const READ_STATE_ENDPOINTS = {
  /** GET — every read-state row for the current user. */
  list: "/api/users/@me/read-state",
  /** POST — mark a channel read up to `messageId` (advance marker, clear mentions). */
  ack: (channelId: number, messageId: number) =>
    `/api/channels/${channelId}/messages/${messageId}/ack`,
  /** DELETE — "Mark As Unread"; rewind the marker so `beforeMessageId` onward is unread. */
  markUnread: (channelId: number, beforeMessageId: number) =>
    `/api/channels/${channelId}/messages/ack?before_message_id=${beforeMessageId}`,
  /** POST — "Mark Server Read"; ack every channel in the guild. */
  ackGuild: (guildId: number) => `/api/guilds/${guildId}/ack`,
} as const;

export const CHANNEL_ENDPOINTS = {
  detail: (id: number) => `/api/channels/${id}`,
  update: (id: number) => `/api/channels/${id}`,
  delete: (id: number) => `/api/channels/${id}`,
  invites: (id: number) => `/api/channels/${id}/invites`,
  /** PUT — toggle the channel's browse-checkbox (visible in sidebar). */
  optIn: (id: number) => `/api/channels/${id}/opt-in`,
  /** Per-(current-user, channel) mute + notif-level overrides. */
  notificationSettings: (id: number) =>
    `/api/channels/${id}/notification_settings`,
} as const;

export const INVITE_ENDPOINTS = {
  /** GET — every invite for a guild, joined with inviter + channel name. */
  list: (guildId: number) => `/api/guilds/${guildId}/invites`,
  /** POST — create a guild invite (code optional; server auto-generates). */
  create: (guildId: number) => `/api/guilds/${guildId}/invites`,
  /** GET — resolve an invite by code (server_id, channel_id, expiry, …). */
  resolve: (code: string) => `/api/invites/${code}`,
  /** DELETE — revoke an invite by code. */
  revoke: (code: string) => `/api/invites/${code}`,
  /** PATCH — pause / resume all of a guild's invites server-wide. */
  pause: (guildId: number) => `/api/guilds/${guildId}/invites/pause`,
} as const;

export const DM_CHANNEL_ENDPOINTS = {
  list: "/api/users/@me/channels",
  create: "/api/users/@me/channels",
  close: (channelId: number) => `/api/users/@me/channels/${channelId}`,
  updateGroup: (channelId: number) => `/api/users/@me/channels/${channelId}`,
  addRecipient: (channelId: number, userId: number) =>
    `/api/channels/${channelId}/recipients/${userId}`,
  /** DELETE — remove a recipient from a group DM ("Remove From Group", owner-only). */
  removeRecipient: (channelId: number, userId: number) =>
    `/api/channels/${channelId}/recipients/${userId}`,
  /** PATCH — transfer group-DM ownership ("Make Group Owner", owner-only). */
  transferOwner: (channelId: number) => `/api/channels/${channelId}/owner`,
} as const;

export const MESSAGE_ENDPOINTS = {
  list: (channelId: number) => `/api/channels/${channelId}/messages`,
  /** GET — a window of messages centered on `messageId` (jump-to-message).
   *  Distinct SWR key from `list` so the around-load doesn't clobber the live feed. */
  around: (channelId: number, messageId: number) =>
    `/api/channels/${channelId}/messages?around=${messageId}`,
  create: (channelId: number) => `/api/channels/${channelId}/messages`,
  detail: (channelId: number, messageId: number) =>
    `/api/channels/${channelId}/messages/${messageId}`,
  update: (channelId: number, messageId: number) =>
    `/api/channels/${channelId}/messages/${messageId}`,
  delete: (channelId: number, messageId: number) =>
    `/api/channels/${channelId}/messages/${messageId}`,
  attachments: (channelId: number) => `/api/channels/${channelId}/attachments`,
  pins: (channelId: number) => `/api/channels/${channelId}/pins`,
  pin: (channelId: number, messageId: number) =>
    `/api/channels/${channelId}/pins/${messageId}`,
} as const;

export const REACTION_ENDPOINTS = {
  /** PUT/DELETE — `emoji` must be URL-encoded by the caller. */
  me: (channelId: number, messageId: number, emoji: string) =>
    `/api/channels/${channelId}/messages/${messageId}/reactions/${emoji}/@me`,
} as const;

export const POLL_ENDPOINTS = {
  create: (channelId: number) => `/api/channels/${channelId}/polls`,
  vote: (channelId: number, pollId: number, answerId: number) =>
    `/api/channels/${channelId}/polls/${pollId}/answers/${answerId}/@me`,
} as const;

export const THREAD_ENDPOINTS = {
  list: (channelId: number) => `/api/channels/${channelId}/threads`,
  create: (channelId: number) => `/api/channels/${channelId}/threads`,
  detail: (threadChannelId: number) => `/api/threads/${threadChannelId}`,
  /** Follow / unfollow a thread or forum post (PUT to follow, DELETE to unfollow). */
  follow: (threadChannelId: number) =>
    `/api/channels/${threadChannelId}/thread-members/@me`,
} as const;

export const FORUM_ENDPOINTS = {
  tags: (forumId: number) => `/api/channels/${forumId}/tags`,
  tag: (forumId: number, tagId: number) =>
    `/api/channels/${forumId}/tags/${tagId}`,
  posts: (forumId: number) => `/api/channels/${forumId}/posts`,
  createPost: (forumId: number) => `/api/channels/${forumId}/posts`,
} as const;

export const UPLOAD_ENDPOINTS = {
  images: "/api/uploads/images",
} as const;

export const GUILD_FOLDER_ENDPOINTS = {
  /** GET — the user's full server-rail arrangement (auto-reconciled). */
  list: "/api/users/@me/guild-folders",
  /** PATCH — replace the arrangement in one shot. Body: `{ entries: GuildFolderEntry[] }`. */
  update: "/api/users/@me/guild-folders",
} as const;

export const BAN_ENDPOINTS = {
  /** GET — bans for a guild. Optional `?query=` substring filter on username /
   *  display_name (or exact `user_id` when numeric), `?after=` cursor, `?limit=`. */
  list: (guildId: number) => `/api/guilds/${guildId}/bans`,
  listSearch: (guildId: number, q: string) =>
    `/api/guilds/${guildId}/bans?query=${encodeURIComponent(q)}`,
  /** GET — single ban detail (404 when no ban). */
  detail: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/bans/${userId}`,
  /** PUT — create a new ban on the guild. */
  create: (guildId: number) => `/api/guilds/${guildId}/bans`,
  /** DELETE — revoke the ban for `userId` (idempotent — 204 even when absent). */
  revoke: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/bans/${userId}`,
} as const;

export const MEMBER_ENDPOINTS = {
  /** GET — one page of guild members. The backend supports ONLY `limit`
   *  (1–1000, default 100) + `after` (member_id cursor) — there is no
   *  server-side query/sort/total-count, so search + sort happen client-side.
   *  With no opts the URL equals `GUILD_ENDPOINTS.members(id)` so SWR shares
   *  the cache with the right-side member panel. */
  list: (
    guildId: number,
    opts?: { limit?: number; after?: number; offset?: number },
  ): string => {
    const p = new URLSearchParams();
    if (opts?.limit) p.set("limit", String(opts.limit));
    if (opts?.after) p.set("after", String(opts.after));
    if (opts?.offset) p.set("offset", String(opts.offset));
    const s = p.toString();
    return `/api/guilds/${guildId}/members${s ? `?${s}` : ""}`;
  },
  /** GET — total member count for the guild (all pages, unfiltered). Backs the
   *  Server Settings → Members footer count + numbered pagination. */
  count: (guildId: number) => `/api/guilds/${guildId}/members/count`,
  /** GET (dry-run count) / POST (execute) — prune inactive members. `days` is
   *  the inactivity threshold; `roleIds` are the "also include these roles"
   *  selection. Same URL for both verbs. */
  prune: (guildId: number, days: number, roleIds: readonly number[]): string => {
    const p = new URLSearchParams({ days: String(days) });
    if (roleIds.length > 0) p.set("include_roles", roleIds.join(","));
    return `/api/guilds/${guildId}/prune?${p.toString()}`;
  },
  /** GET — single member (returns the same shape as a list row, plus the
   *  `roles` array + resolved `inviter`). Backs the Mod View panel. */
  detail: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/members/${userId}`,
  /** GET — the member's message activity in this guild (`{messages, links,
   *  media}`). Backs the Mod View "Server Activity" section. */
  activity: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/members/${userId}/activity`,
  /** GET — one numbered page of the member's messages in this guild, filtered
   *  by `all` / `links` / `media`. Backs the Mod View "Server Activity"
   *  drill-down (channel-grouped, paginated message list). */
  messages: (
    guildId: number,
    userId: number,
    opts: { filter?: "all" | "links" | "media"; page?: number; limit?: number } = {},
  ): string => {
    const p = new URLSearchParams();
    if (opts.filter) p.set("filter", opts.filter);
    if (opts.page) p.set("page", String(opts.page));
    if (opts.limit) p.set("limit", String(opts.limit));
    const s = p.toString();
    return `/api/guilds/${guildId}/members/${userId}/messages${s ? `?${s}` : ""}`;
  },
  /** PATCH — nickname / avatar / bio / communication_disabled_until. */
  update: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/members/${userId}`,
  /** DELETE — kick the member from the guild. */
  kick: (guildId: number, userId: number) =>
    `/api/guilds/${guildId}/members/${userId}`,
  /** PUT / DELETE — add / remove a single role. WRITE-ONLY: there is no
   *  endpoint that reads a member's role set. */
  addRole: (guildId: number, userId: number, roleId: number) =>
    `/api/guilds/${guildId}/members/${userId}/roles/${roleId}`,
  removeRole: (guildId: number, userId: number, roleId: number) =>
    `/api/guilds/${guildId}/members/${userId}/roles/${roleId}`,
} as const;

export const ROLE_ENDPOINTS = {
  /** GET — roles for a guild, ordered by `position` ascending. POST — create. */
  list: (guildId: number) => `/api/guilds/${guildId}/roles`,
  create: (guildId: number) => `/api/guilds/${guildId}/roles`,
  /** GET — single role. */
  detail: (guildId: number, roleId: number) =>
    `/api/guilds/${guildId}/roles/${roleId}`,
  /** PATCH — name, color, hoist, mentionable, permissions_bits, position. */
  update: (guildId: number, roleId: number) =>
    `/api/guilds/${guildId}/roles/${roleId}`,
  /** DELETE — remove a role (409 on the default `@everyone` role). */
  delete: (guildId: number, roleId: number) =>
    `/api/guilds/${guildId}/roles/${roleId}`,
  /** GET — the static 50-entry permission catalog (identical across guilds). */
  permissionsCatalog: (guildId: number) =>
    `/api/guilds/${guildId}/permissions`,
  /** PATCH — bulk role reorder. Body: `{ roles: [{ role_id, position }] }`. */
  reorder: (guildId: number) => `/api/guilds/${guildId}/roles`,
} as const;

export const AUDIT_LOG_ENDPOINTS = {
  /** GET — audit-log entries for a guild, newest first. `userId` scopes to a
   *  target member (Mod View's Moderator Action Log); `actionTypes` filters to
   *  a CSV of `action_type`s (the moderator subset); `limit` 1–100. */
  list: (
    guildId: number,
    opts?: { userId?: number; actionTypes?: readonly string[]; limit?: number },
  ): string => {
    const p = new URLSearchParams();
    if (opts?.userId != null) p.set("user_id", String(opts.userId));
    if (opts?.actionTypes && opts.actionTypes.length > 0)
      p.set("action_types", opts.actionTypes.join(","));
    if (opts?.limit) p.set("limit", String(opts.limit));
    const s = p.toString();
    return `/api/guilds/${guildId}/audit-logs${s ? `?${s}` : ""}`;
  },
} as const;

export const PERMISSION_ENDPOINTS = {
  /** GET — a member's effective **server-level** permissions:
   *  `{ bits, permissions: string[], is_owner, is_admin }`. Defaults to `@me`. */
  memberPerms: (guildId: number, userId: number | "@me" = "@me") =>
    `/api/guilds/${guildId}/members/${userId}/permissions`,
  /** GET — a member's effective **channel-level** permissions (server perms +
   *  channel overwrites + implicit denials + timeout). Defaults to `@me`. */
  channelPerms: (channelId: number, userId: number | "@me" = "@me") =>
    `/api/channels/${channelId}/permissions/${userId}`,
} as const;

export const OVERWRITE_ENDPOINTS = {
  /** GET — all role/member permission overwrites on a channel. */
  list: (channelId: number) => `/api/channels/${channelId}/permissions`,
  /** PUT — upsert an overwrite for `overwriteId` (a role or user id).
   *  Body: `{ type: "role" | "member", allow, deny }` (decimal-string bitfields). */
  upsert: (channelId: number, overwriteId: number) =>
    `/api/channels/${channelId}/permissions/${overwriteId}`,
  /** DELETE — remove the overwrite for `overwriteId`. `type` disambiguates. */
  delete: (channelId: number, overwriteId: number, type: "role" | "member") =>
    `/api/channels/${channelId}/permissions/${overwriteId}?type=${type}`,
  /** POST — replace the channel's overwrites with copies of its category's
   *  (copy-based sync). 404 if the channel isn't in a category. */
  sync: (channelId: number) => `/api/channels/${channelId}/permissions/sync`,
} as const;

export const CATEGORY_OVERWRITE_ENDPOINTS = {
  /** GET — all role/member permission overwrites on a category. */
  list: (guildId: number, categoryId: number) =>
    `/api/guilds/${guildId}/categories/${categoryId}/permissions`,
  /** PUT — upsert an overwrite for `overwriteId` (a role or user id).
   *  Body: `{ type: "role" | "member", allow, deny }` (decimal-string bitfields). */
  upsert: (guildId: number, categoryId: number, overwriteId: number) =>
    `/api/guilds/${guildId}/categories/${categoryId}/permissions/${overwriteId}`,
  /** DELETE — remove the overwrite for `overwriteId`. `type` disambiguates. */
  delete: (
    guildId: number,
    categoryId: number,
    overwriteId: number,
    type: "role" | "member",
  ) =>
    `/api/guilds/${guildId}/categories/${categoryId}/permissions/${overwriteId}?type=${type}`,
} as const;

export const INBOX_ENDPOINTS = {
  /** GET — unread sources (channels with unread messages), newest activity first. */
  unreads: "/api/users/@me/inbox/unreads",
  /** GET — mention sources. Both filters default ON server-side; pass explicitly.
   *  `serverId` (set when "Include all servers" is OFF) scopes to one guild. */
  mentions: (
    includeEveryone: boolean,
    includeRoles: boolean,
    serverId?: number,
  ): string => {
    const base = `/api/users/@me/inbox/mentions?include_everyone=${includeEveryone}&include_roles=${includeRoles}`;
    return serverId != null ? `${base}&server_id=${serverId}` : base;
  },
  /** POST — mark one source (channel) read. */
  markRead: (channelId: number) =>
    `/api/users/@me/inbox/unreads/${channelId}/read`,
  /** POST — mark every unread source read. */
  markAllRead: "/api/users/@me/inbox/unreads/read",
  /** POST — dismiss one mention message from the Mentions tab. */
  dismissMention: (messageId: number) =>
    `/api/users/@me/inbox/mentions/${messageId}/dismiss`,
} as const;

export const RELATIONSHIP_ENDPOINTS = {
  list: "/api/users/@me/relationships",
  addByUsername: "/api/users/@me/relationships",
  add: (targetId: number) => `/api/users/@me/relationships/${targetId}`,
  remove: (targetId: number) => `/api/users/@me/relationships/${targetId}`,
  blocksList: "/api/users/@me/blocks",
  block: (targetId: number) => `/api/users/@me/blocks/${targetId}`,
  unblock: (targetId: number) => `/api/users/@me/blocks/${targetId}`,
  ignoresList: "/api/users/@me/ignores",
  ignore: (targetId: number) => `/api/users/@me/ignores/${targetId}`,
  unignore: (targetId: number) => `/api/users/@me/ignores/${targetId}`,
  note: (targetId: number) => `/api/users/@me/notes/${targetId}`,
  /** Private friend nickname (Discord's "Add Friend Nickname"). GET seeds the
   *  modal, PUT saves, DELETE resets — all keyed to the target user id. */
  nickname: (targetId: number) => `/api/users/@me/nicknames/${targetId}`,
  /** Bulk friend-nickname map — `[{ target_id, nickname }]` for every nickname
   *  the current user has set. DM surfaces overlay these over display names. */
  nicknames: "/api/users/@me/nicknames",
} as const;
