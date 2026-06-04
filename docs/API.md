# API

All endpoints are mounted under `/api`. URL shapes mirror [Discord's REST docs](https://docs.discord.com/developers/resources) — the `@me` segment resolves to `settings.current_user_id` (single-user instance).

Inspect the live OpenAPI document at <http://localhost:8000/api/openapi.json>, Swagger UI at <http://localhost:8000/api/docs>, ReDoc at <http://localhost:8000/api/redoc>.

## Endpoint inventory

### Users

| Method | Path | Notes |
|---|---|---|
| GET | `/users/{user_id\|@me}` | Fetch a user. |
| GET | `/users/{user_id}/mutual-servers` | List guilds shared between the signed-in user and `user_id` (`{server_id, name, icon_url}`, ordered by name). Backs the user-profile popout's "N Mutual Servers" row. `@me` / self → empty array. |
| GET | `/users/{user_id}/mutual-friends` | List users who are accepted friends with BOTH the signed-in user and `user_id` (`{user_id, username, display_name, avatar_url, status}`, ordered by display name then username). Backs the user-profile modal's "N Mutual Friends" tab. `@me` / self → empty array; 404 if `user_id` not found. |
| GET | `/users?username={name}[&prefix=true]` | Look up a user by username — case-insensitive exact match by default; pass `prefix=true` for prefix match (max 50 results, default 10). Mutually exclusive with `?ids=`. Backs the Friends → Add Friend flow. |
| GET | `/users?ids=1,2,3` | Batch-fetch up to 100 users by id in one round-trip. Used by the Friends → Pending / All tabs and the DM sidebar to avoid one HTTP call per row. Mutually exclusive with `?username=`. |
| PATCH | `/users/@me` | Patch own profile. |

### User settings

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/settings` | Returns the wide settings row (auto-creates on first read). |
| PATCH | `/users/@me/settings` | Patches any subset of toggles. |

### Server-rail arrangement (`guild_folders`)

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/guild-folders` | Returns the ordered list of `{kind:"guild"\|"folder", …}` entries that drives the left-side rail. Auto-reconciles against current memberships before responding — guilds the user left are dropped, joined-but-not-arranged guilds are appended top-level, and folders that lose *all* their guilds are removed (a one-guild folder is kept — it does not auto-dissolve). First-ever read lazy-initialises to one `guild` entry per membership. |
| PATCH | `/users/@me/guild-folders` | Replaces the full arrangement in one shot. Body: `{ entries: GuildFolderEntry[] }`. 422 on unknown `guild_id`, duplicate `guild_id`, duplicate `folder_id`, empty folder, folder `name` > 100 chars, or `color` not matching `^#[0-9a-fA-F]{6}$`. |

### Relationships

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/relationships?limit=100` | List friendships. Ordered by `updated_at` descending so a just-accepted friend lands at the top of the All tab + DM sidebar. `limit` is 1–1000, default 100. |
| POST | `/users/@me/relationships` | Send a friend request **by username** — body `{ "username": "..." }`. Returns `204` on success, `404` if no user with that username exists, `400` on self-friend, `409` with `detail: "You're already friends with that user!"` when the row is already `accepted`, or `409` with `detail: "Friend request already sent."` when an outgoing pending request from the current user already exists. Backs the Add Friend input. |
| PUT | `/users/@me/relationships/{user_id}` | Send / accept friend request by id. Idempotent: re-sending while a request from the other side is pending flips status to `accepted`. Returns `409` with the same `detail` strings as the username POST when already friends or already pending in the same direction. |
| DELETE | `/users/@me/relationships/{user_id}` | Remove a friend (or cancel / ignore a pending request). |
| GET | `/users/@me/blocks?limit=1000` | List the current user's blocked users, newest-first by `created_at`. Each row is `{ blocked_id, created_at }`. The web client keeps the `blocked_id` set in memory so message lists collapse runs of messages from blocked authors into a "N blocked messages — Show" divider. `limit` is 1–1000, default 1000. |
| PUT | `/users/@me/blocks/{user_id}` | Block a user. `204` on success, `400` on self-block. |
| DELETE | `/users/@me/blocks/{user_id}` | Unblock. |
| GET | `/users/@me/ignores?limit=1000` | List the current user's ignored users, newest-first by `created_at`. Each row is `{ ignored_id, created_at }`. Like blocks, the client keeps the `ignored_id` set in memory so message lists collapse runs of messages from ignored authors into a "N ignored messages — Show" divider. `limit` is 1–1000, default 1000. |
| PUT | `/users/@me/ignores/{user_id}` | Ignore a user (softer than block — they can still message you). `204` on success, `400` on self-ignore. |
| DELETE | `/users/@me/ignores/{user_id}` | Unignore. |
| GET | `/users/@me/notes/{user_id}` | Get the private note the current user has on `user_id`. Returns `{ "note": "" }` when none exists (never 404). |
| PUT | `/users/@me/notes/{user_id}` | Set private note (max 256 chars). Empty string clears the displayed note. |
| GET | `/users/@me/nicknames` | List the current user's DM-name overrides, as `[{ target_id, nickname, source_server_id, source_server_name, source_server_nickname }]`. A row appears when EITHER a friend nickname OR a server nickname (via `source_server_id`) is set. `nickname` → the DM main name; `source_server_nickname` → the target's server nickname in the source server, shown after "AKA"; `source_server_name` → the AKA tooltip. DM surfaces fetch this once. |
| GET | `/users/@me/nicknames/{user_id}` | Get the override for `user_id` → `{ nickname, source_server_id, source_server_name, source_server_nickname }`. Returns all-`null` when nothing is set (never 404). Shares the `user_notes` row. |
| PUT | `/users/@me/nicknames/{user_id}` | Set ONLY the DM main-name friend nickname (1–32 chars), body `{ nickname }`. Visible only to the author in their DMs. The "AKA" label is driven separately by the target's server nickname (see the member PATCH below). |
| DELETE | `/users/@me/nicknames/{user_id}` | Reset the friend nickname ("Reset Friend Nickname"). Idempotent; leaves `source_server_id` (the AKA link) intact and keeps the note row. |
| PATCH | `/guilds/{guild_id}/members/{user_id}` | Set a member's server nickname (`server_members.nickname`). Setting one for another member also records this guild as `source_server_id` on the current user's `user_notes` row (**first-set-wins**) — that nickname then shows after "AKA" in the DM header. |

### DM channels

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/channels` | List the current user's open DMs / group-DMs. Filtered to `channel_members.closed_at IS NULL`. Ordered by `channels.last_message_id DESC` (most recent activity first, then `NULL`s). Backs the DM sidebar. Response items include `channel_id`, `type`, `name`, `last_message_id`, `created_at`, `recipient_ids` (everyone in the channel except the current user), `owner_id` (group-DM owner — `null` for 1:1 DMs; set to the creator on group-DM creation; drives the member-list owner-only context-menu rows), `icon`, `recent_speaker_ids`, and the 1:1-relationship fields `recipient_is_friend`, `recipient_shares_server`, `recipient_mutual_server_count` (number of servers shared with the 1:1 recipient — backs the DM welcome intro's "N Mutual Servers" line), `recipient_relationship` (`none` / `friend` / `pending_outgoing` / `pending_incoming` / `blocked` — drives the welcome-intro action buttons + the blocked composer state), `is_likely_spam`, and the read-state fields `unread` (white unread dot), `mention_count` (red @-mention badge), and `unread_count` (total unread messages newer than the read marker, including the user's own — the DM rail icon badges on ANY unread message, not just mentions, so it uses this count) derived from `channel_reads`. |
| POST | `/users/@me/channels` | Find-or-create a 1:1 DM with body `{ "recipient_id": <user_id> }`. If a DM already exists between the pair it is reused (and re-opened for the current user by clearing `closed_at` if previously hidden). `400` on self-DM, `404` if the recipient is missing or soft-deleted. |
| DELETE | `/users/@me/channels/{channel_id}` | Hide a DM for the current user — sets `channel_members.closed_at = now()`. The other participant's view is unaffected and the underlying channel + message history remain intact; a subsequent `POST /users/@me/channels` with the same recipient re-opens it. `404` if the current user is not a member of that channel. |
| PATCH | `/users/@me/channels/{channel_id}` | Edit a group DM's `name` and/or `icon` (the "Edit Group" modal). The icon is stored on `channel.topic` (data-URLs allowed — unlike the generic `PATCH /channels/{id}` whose `topic` is capped at 4096). Exclude-unset semantics: omit a field to leave it unchanged, send `icon: null` to remove the custom icon. **Side effect:** when `name` actually changes, posts a `group_name_change` system message (actor = current user, `content` = the new name) into the channel — the client renders "_X changed the group name: Y._ Edit Group". A no-op rename (same name) posts nothing. `200` returns the updated channel; `404` if not a group DM or not a member. |
| PUT | `/channels/{channel_id}/recipients/{user_id}` | Add `user_id` to the group DM `channel_id` (Discord-shaped). Inserts a `channel_members` row (no-op if already a member; re-opens a previously closed membership). Backs the "Add Friends to Group DM" modal. `204` on success; `404` if the channel doesn't exist / isn't a `group_dm`, or the user doesn't exist. |
| DELETE | `/channels/{channel_id}/recipients/{user_id}` | Remove `user_id` from the group DM ("Remove From Group"). **Owner-only.** Deletes the target's `channel_members` row. `204` on success; `403` if the current user is not the group `owner_id`; `400` if the owner targets themselves; `404` if not a live group DM or the target is not a member. |
| PATCH | `/channels/{channel_id}/owner` | Transfer group-DM ownership ("Make Group Owner") with body `{ "owner_id": <user_id> }`. **Owner-only.** Updates `channels.owner_id`. `200` returns the updated channel; `403` if the current user is not the owner; `404` if not a live group DM or the target is not a member. |

### Quick Switcher

| Method | Path | Notes |
|---|---|---|
| GET | `/quick-switcher` | Cross-surface jump-bar search ("Find or start a conversation" / ⌘-K). **Default view** — when `q` is empty and `filter=all`, returns two recency-ordered sections: `previous_channels` (resolved from the client-supplied `recent_channel_ids` CSV nav history; falls back to most recently-read channels) and `mentions` (channels with `channel_reads.mention_count > 0`). **Search view** — any non-empty `q` or non-`all` `filter` returns a single ranked `results` list. `filter` maps the dialog prefixes: `text` (`#`, text/announcement/forum channels), `voice` (`!`, voice/stage), `user` (`@`, friends + mutual-server members → 1:1 DM, plus group DMs), `guild` (`*`, joined servers). Each result is a discriminated `QuickSwitcherResult` (`type` ∈ `text_channel`/`voice_channel`/`group_dm`/`user`/`guild`) carrying `mention_count` (red badge) and `unread` (bright-vs-muted text). Case-insensitive substring match; leading emoji/punctuation ignored when ranking. Scoped to what the single current user can navigate to. `limit` 1–100 (default 50). |

### Read State (unread + mention badges)

Per-(current user, channel) read markers on the `channel_reads` table. The frontend fetches `GET /users/@me/read-state` once and derives every unread dot + red mention pill (channels, DMs, server rail) from it.

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/read-state` | Every `channel_reads` row for the current user, newest-touched first. Each item: `channel_id`, `last_read_message_id` (nullable), `mention_count`. A channel is *unread* when `channels.last_message_id > last_read_message_id` (or never read with any message). |
| POST | `/channels/{id}/messages/{message_id}/ack` | Mark the channel read up to `message_id` (Discord's ack). Advances `last_read_message_id` (never backwards) and zeroes `mention_count`. Returns the updated row. `404` if channel or message (in that channel) is missing. Fired on scroll-to-bottom. The message-send endpoint also acks the sender's own channel automatically. |
| DELETE | `/channels/{id}/messages/ack` | "Mark As Unread" — rewinds `last_read_message_id` to the newest real (non-deleted) message *preceding* `?before_message_id=`, so that message onward shows unread again (`null` when it's the channel's first message). The marker is a FK into `messages`, so it resolves to a real id — never the arithmetic `before_message_id - 1`. Omit the param to reset the channel to fully unread. Does not touch `mention_count`. `404` if channel missing. |
| POST | `/guilds/{guild_id}/ack` | "Mark Server Read" — acks every (non-deleted, top-level) channel in the guild to its latest message; clears all the guild's mention pills. `204`. |

> `GET /users/@me/channels` (DM list) and the Quick Switcher results carry `unread` + `mention_count` derived from the same `channel_reads` rows, so DM and jump-bar badges stay in sync with the read-state endpoint.

### Guilds

| Method | Path | Notes |
|---|---|---|
| POST | `/guilds` | Create a guild. Bootstraps the `@everyone` role, a **Text Channels** category with a `#general` text channel, a **Voice Channels** category with a `General` voice channel (the `#general` channel becomes `system_channel_id`), and the owner's membership. |
| GET | `/guilds/{id}` | Fetch a guild. |
| PATCH | `/guilds/{id}` | Modify (owner-only). `icon_url` is **not** patched here — use the dedicated icon endpoint below. |
| DELETE | `/guilds/{id}` | Delete (owner-only, cascades). |
| POST | `/guilds/{id}/owner` | **Transfer ownership** to another member — body `{user_id}`. **Owner-only** (`403` otherwise). Reassigns `servers.owner_id`; the previous owner keeps their membership/roles but loses owner-only powers. `400` if the target is already the owner, `404` if the target is not a member. Backs Server Settings → Members → 3-dot menu → *Transfer Ownership*. |
| POST | `/guilds/{id}/icon` | **multipart/form-data** with a `file` part (JPEG/PNG/GIF/WebP, ≤ 8 MB). Saves to `frontend/public/uploads/guild-icons/` and atomically updates `servers.icon_url = "/uploads/guild-icons/{guild_id}_{uuid12}.{ext}"`. Returns the updated guild. Mirrors `POST /api/users/@me/avatar`. |
| DELETE | `/guilds/{id}/icon` | Clear the server icon: sets `servers.icon_url = NULL`. Returns 204. The file on disk is left in place. |
| GET | `/guilds/{id}/categories` | List the guild's channel categories, ordered by `position` (groups channels in the sidebar). |
| POST | `/guilds/{id}/categories` | Create a category (appended to the end of the guild's category list). |
| PATCH | `/guilds/{id}/categories` | Bulk-reorder categories (drag-and-drop) — body `{categories: [{category_id, position}]}`. |
| PATCH | `/guilds/{id}/categories/{category_id}` | Rename / reposition a single category. |
| DELETE | `/guilds/{id}/categories/{category_id}` | Delete a category; its channels fall back to uncategorized (`category_id` SET NULL). |
| GET | `/users/@me/guilds` | List guilds the current user is in. |

### Guild members

| Method | Path | Notes |
|---|---|---|
| GET | `/guilds/{id}/members` | List members, paginated. Supports `limit` (1–1000, default 100), `after` (member_id cursor, used by the right-side member panel), `offset` (zero-based row offset, used by Server Settings → Members for numbered pages), and `channel_id` (optional channel scope — see below). Each row carries `top_role_color` (name color), `hoist_role` (`{role_id, name, color, position}` or null — the highest hoisted role that decides which section the member-list panel groups the member under), `user_created_at` (the user's account-creation date, shown in the Members table's `Joined Discord` column + its date filter), and `join_source_id` (the specific invite code / vanity used to join, backing the `Join Method` column + its invite-code filter). **`channel_id`:** when set, the page is filtered to members whose effective permissions include `view_channels` for that channel (owner / `administrator` always included) — this is how the right-side member panel hides members who can't see the channel being viewed (see PERMISSIONS.md §3.7). `404` if `channel_id` isn't a channel of this guild. Filtering is applied **after** `limit`/`offset`, so a scoped page may return fewer than `limit` rows. |
| GET | `/guilds/{id}/members/count` | Total member count for the guild (all pages, unfiltered): `{ "count": 75 }`. Backs the Server Settings → Members footer (`Showing N of <total>`) + numbered pagination. Declared before `/members/{user_id}` so `count` is not captured as a `user_id`. |
| GET | `/guilds/{id}/prune?days=&include_roles=` | Dry-run prune count: `{ "pruned": N }`. `days` (1–30) = inactivity threshold vs `server_members.last_seen_at`; `include_roles` (csv role ids) also includes members holding only those roles. Roleless inactive members always count; the owner never does. Backs the live count in the prune dialog. |
| POST | `/guilds/{id}/prune?days=&include_roles=` | Executes the prune (same criteria) — removes matching `server_members` + their `user_roles`, returns `{ "pruned": N }`. |
| GET | `/guilds/{id}/members/{user_id\|@me}` | Fetch one member. Response includes a `roles` array (`{role_id, name, color, position}`, highest position first) hydrated from `user_roles` — backs the member-profile popout's role chips — plus a resolved `inviter` (`{user_id, username, display_name, avatar_url}` or null) for Mod View's "Invited by", resolved from `join_source_id` → `invites` → creator. The bulk list endpoint omits `inviter` (single-fetch only, no N+1). |
| GET | `/guilds/{id}/members/{user_id}/activity` | Member's message activity in this guild: `{ "messages": N, "links": N, "media": N }` (non-deleted messages in the guild's channels; `links` = content contains a URL; `media` = has an attachment). Backs the Mod View "Server Activity" section. |
| GET | `/guilds/{id}/members/{user_id}/messages?filter=&page=&limit=` | One numbered page of the member's messages in this guild (Mod View "Server Activity" drill-down). `filter` = `all` (default) / `links` (content has a URL) / `media` (has an attachment) — matches the activity counts; `page` 1-based; `limit` ≤ 100 (default 25). Returns `{ items: hydrated message[], total, page, pages, channels: {"<id>": {channel_id, name, type, category_id, category_name}} }` — items newest-first; `channels` backs the per-channel-run headers. |
| PATCH | `/guilds/{id}/members/{user_id\|@me}` | Patch nickname / avatar / bio, or **timeout** a member by setting `communication_disabled_until` (ISO-8601, or `null` to lift). Timeout requires `timeout_members` + outranking the target; nickname-on-others requires `manage_nicknames`. Backs the member 3-dot menu's *Change Nickname* + *Timeout*. |
| DELETE | `/guilds/{id}/members/@me` | **Leave the guild** — deletes the current user's `server_member` row. Requires only membership (no permission). `403` if the current user is the guild owner (owners must transfer / delete instead); `404` if not a member. Distinct from Kick. Backs the server-rail right-click "Leave Server". |
| DELETE | `/guilds/{id}/members/{user_id}` | Kick a member (requires `kick_members`). Refuses self-deletion (use the leave route above). |
| PUT | `/guilds/{id}/members/{user_id}/roles/{role_id}` | Add role. |
| DELETE | `/guilds/{id}/members/{user_id}/roles/{role_id}` | Remove role. |

### Guild roles / permissions

| Method | Path | Notes |
|---|---|---|
| GET | `/guilds/{id}/roles` | List roles. |
| POST | `/guilds/{id}/roles` | Create role. The new role is always placed **just above** `@everyone` (lowest custom slot): existing non-default roles shift up one and the new role takes `position 1` (`@everyone` stays 0). Any client-supplied `position` is **ignored**. |
| GET | `/guilds/{id}/roles/{role_id}` | Fetch role. |
| PATCH | `/guilds/{id}/roles/{role_id}` | Modify role. |
| DELETE | `/guilds/{id}/roles/{role_id}` | Delete role (rejects `@everyone`). |
| GET | `/guilds/{id}/permissions` | 50-entry permission catalog — each entry: `key`, `category`, `bit_position`, `description`, `label` (Discord's official display name), `elevated`/`moderator` (0/1 badge flags). Backs the Mod View → "All Granted Permissions" page. |

### Channels

| Method | Path | Notes |
|---|---|---|
| POST | `/guilds/{id}/channels` | Create channel (text/voice/forum/stage/category). Omitting `position` appends to the end of the category group. Optional `permission_overwrites: [{id, type, allow, deny}]` (Discord-compact shape; `type` `0`=role/`1`=member, `allow`/`deny` decimal-string bitfields) seed overwrites in the same transaction — used to create a **private channel** (deny `view_channels` to the `@everyone` role + allow it for each selected role/member). `404` if an overwrite targets a role/member not in the guild. |
| GET | `/guilds/{id}/channels` | List channels in a guild. Each channel object carries `permission_overwrites` + a computed `is_private` flag (`true` when `@everyone` is denied `view_channels`), a `muted` flag, and a `hidden` flag (`true` when the current user opted out of the channel in Browse Channels — the sidebar hides it). |
| PATCH | `/guilds/{id}/channels` | Bulk-reorder channels (drag-and-drop) — body `{channels: [{channel_id, position, category_id}]}`; persists cross-category moves. |
| GET | `/channels/{id}` | Fetch channel. |
| PATCH | `/channels/{id}` | Modify channel. Text fields: `name`, `topic`, `is_nsfw`, `rate_limit_per_user`, `default_auto_archive_minutes`, `category_id`, `position`. **Forum-only** fields (forum Overview settings): `flags` (REQUIRE_TAG = bit `1<<4`), `default_forum_layout` (0/1/2), `default_sort_order` (0/1), `default_tag_setting` (0/1), `default_thread_rate_limit_per_user` (0–21600), `default_reaction_emoji` (unicode; `""` clears) / `default_reaction_emoji_id` (custom; mutually exclusive). |
| DELETE | `/channels/{id}` | Soft-delete channel. |
| GET | `/channels/{id}/notification_settings` | Per-(current user, channel) mute + notif-level overrides. Returns defaults (`level=category`, `muted=false`) when the user hasn't customized — does NOT create a row. |
| PUT | `/channels/{id}/notification_settings` | Upsert the override. Body `{ level?, mute_until?, mute_forever? }` — omitted fields keep current value; `mute_forever=true` clears any pending `mute_until`. Response includes derived `muted` boolean. |
| GET | `/guilds/{id}/notification_settings` | Per-(current user, guild) mute + notif-level (`all`/`mentions`/`nothing`) + `hide_muted_channels`. Returns defaults (`level=all`, `muted=false`, `hide_muted_channels=false`) when not customized — does NOT create a row. Backs the server-rail right-click Mute Server / Notification Settings / Hide Muted Channels. |
| PUT | `/guilds/{id}/notification_settings` | Upsert the guild override. Body `{ level?, mute_until?, mute_forever?, hide_muted_channels?, suppress_everyone?, suppress_roles?, suppress_highlights?, mute_new_events?, mobile_push? }` — omitted fields keep current value (`mobile_push` defaults on). Response includes derived `muted` + all five suppress/push flags. The guild channel-list (`GET /guilds/{id}/channels`) carries a per-channel `muted` flag the sidebar uses to honour `hide_muted_channels`. |

### Browse Channels (channel browser)

Backs Discord's per-server channel browser (`/channels/{id}/channel-browser`). Per-user state lives in `channel_notification_settings.hidden` (opt-out) and `user_category_follows` (Follow Category); single-user instance uses `current_user_id`.

| Method | Path | Notes |
|---|---|---|
| GET | `/guilds/{id}/browse-channels` | Channels grouped by category for the browser. Returns `{groups: [{category_id, name, position, following, channels: [...]}]}` — the synthetic **Uncategorized** group (no `following` toggle) is first, then categories by position. Each channel row carries `last_activity_at` (most-recent message time → "Active <x> ago"; null if empty), `active_post_count` (active-thread count for forum/media; null otherwise), `is_private`, and `opted_in` (the checkbox state). Constant query count (no N+1). `404` if guild missing. |
| PUT | `/channels/{id}/opt-in` | Toggle the channel's browse checkbox. Body `{opted_in: bool}` — `false` sets the `hidden` override (hides from sidebar); `true` clears it. `404` if channel missing. |
| PUT | `/guilds/{id}/categories/{category_id}/follow` | Toggle Follow Category. Body `{following: bool}` — following opts the user into **every** channel under the category (clears their `hidden` overrides for those channels); unfollowing leaves channel opt-ins as-is. `404` if category missing / not in guild. |

### Channel & category permission overwrites

Discord-shaped allow/deny overwrites. `overwrite_id` is the **target** (a role id or a user id); `type` ∈ `role|member` disambiguates (in the body for PUT, the `type` query param for DELETE). `allow` / `deny` are decimal-string bitfields. All mutations guard channel/guild-level `manage_roles` (owner/admin bypass). A body that sets a **server-only** bit (anything outside `channel_scoped_mask` — kick/ban/timeout/manage_server/etc.) is rejected **422** — see [PERMISSIONS.md §3.5](PERMISSIONS.md).

| Method | Path | Notes |
|---|---|---|
| GET | `/channels/{id}/permissions` | List the channel's role/member overwrites (allow/deny decoded to key arrays). |
| PUT | `/channels/{id}/permissions/{overwrite_id}` | Upsert an overwrite. Body `{type, allow, deny}`. `422` on unknown bit, `allow & deny`, or a server-only bit; `403` if granting a bit you don't hold; `404` if the role/member isn't in the guild. |
| DELETE | `/channels/{id}/permissions/{overwrite_id}?type=role\|member` | Remove an overwrite (idempotent `204`). |
| GET | `/channels/{id}/permissions/{user_id\|@me}` | A member's **effective channel-level** permissions (`bits` decimal string + decoded `permissions[]` + `is_owner`/`is_admin`). |
| POST | `/channels/{id}/permissions/sync` | Replace the channel's overwrites with a fresh copy of its parent **category's** (copy-based sync). `404` if the channel isn't in a category. Idempotent. |
| GET | `/guilds/{id}/categories/{category_id}/permissions` | List the category's overwrites. |
| PUT | `/guilds/{id}/categories/{category_id}/permissions/{overwrite_id}` | Upsert a category overwrite. Same body / validation / errors as the channel PUT. |
| DELETE | `/guilds/{id}/categories/{category_id}/permissions/{overwrite_id}?type=role\|member` | Remove a category overwrite (idempotent `204`). |

### Messages

| Method | Path | Notes |
|---|---|---|
| GET | `/channels/{id}/messages?limit=&before=&after=&around=` | List messages, max 100. Cursor via `before`/`after` message id, **or** `around` a target id (returns a window centered on it — ~half older, half newer; backs jump-to-message and takes precedence over before/after). Each message is **hydrated**: author, attachments, grouped reactions (`{emoji, count, me}`), reply/forward reference, embedded poll, thread summary (with `message_count` + `last_message` preview for the starter card). |
| POST | `/channels/{id}/attachments` | Multipart file upload → stores under media dir, returns `{file_url, file_name, file_size, mime_type}` (served at `/api/media/...`). |
| POST | `/channels/{id}/messages` | Send message (≤ 4000 chars). Body supports `reply_to_message_id`, `forward_message_id`+`forward_channel_id` (snapshot copy), and `attachments` (uploaded file metadata; each item also accepts `is_spoiler` and `description`/alt text). Hydrated `AttachmentResponse` echoes `is_spoiler` + `description`. |
| GET | `/channels/{id}/messages/{mid}` | Fetch one hydrated message. |
| PATCH | `/channels/{id}/messages/{mid}` | Edit (author only). |
| DELETE | `/channels/{id}/messages/{mid}` | Soft-delete. |
| GET | `/channels/{id}/messages/search?content=&from=&mentions=&has=&before=&after=&during=&pinned=&sort_by=&sort_order=&scope=&offset=&limit=` | Channel-scoped message search for DM / group-DM consumers (member-gated; 404 otherwise). `scope=all_dms` widens to every DM/group-DM the current user is in (backs the "Search across all my DMs" preference) — ignored for non-DM channels. Default `scope=channel`. Returns `{total_results, messages:[[msg]], analytics_id}`. |
| GET | `/channels/{id}/pins` | List pinned messages (most-recently-pinned first). |
| PUT | `/channels/{id}/pins/{mid}` | Pin. |
| DELETE | `/channels/{id}/pins/{mid}` | Unpin. |

### Polls

| Method | Path | Notes |
|---|---|---|
| POST | `/channels/{id}/polls` | Create a poll (posts a message carrying the poll) — body `{question, answers[], duration_hours, allow_multiselect}`. |
| PUT | `/channels/{id}/polls/{poll_id}/answers/{answer_id}/@me` | Vote (single-select replaces prior vote). Returns the poll's message with tallies. |
| DELETE | `/channels/{id}/polls/{poll_id}/answers/{answer_id}/@me` | Remove the current user's vote. |

### Threads

| Method | Path | Notes |
|---|---|---|
| POST | `/channels/{id}/threads` | Create a thread — body `{name, starter_message_id?, is_private?, auto_archive_duration?, invitable?}`. `is_private=true` → `private_thread` (requires `create_private_threads`; not surfaced in the parent feed, so no `thread_starter` system message is posted); otherwise `public_thread`. `auto_archive_duration` must be `60`/`1440`/`4320`/`10080` (defaults to the parent's `default_auto_archive_minutes`; `422` otherwise). Thread messages reuse the message endpoints. |
| GET | `/channels/{id}/threads` | List threads under the channel as enriched `ThreadSummary` (owner, live `message_count`, `last_active_at`, `archived`, `is_private`, `invitable`, `following`) for the Threads popover. |
| GET | `/threads/{thread_channel_id}` | One thread's `ThreadSummary` (incl. `is_private`/`invitable`) — powers the thread-view / panel "Started by {owner}" intro + lock icon. Includes `following` (whether the current user has a `thread_members` row) for the forum post's Follow toggle. |
| GET | `/guilds/{guild_id}/threads/active` | Every non-archived thread across **all** the guild's channels (text threads + forum posts) as `ActiveThreadResponse[]` — powers the server-name dropdown's **All Active Threads** modal. Each row carries `parent_channel_name`, `last_active_at`, `message_count`, a `last_message` preview (`{author_id, author_name, author_avatar_url, content}` or `null` → "No recent messages"), and `icon_user_id`/`icon_avatar_url` for the trailing avatar (latest author, or owner when empty). Sorted by `last_active_at` desc; archived + soft-deleted excluded; `limit` 1–200 (default 100). The frontend caps the displayed list to 6. |
| PUT | `/channels/{thread_channel_id}/thread-members/@me` | Follow a thread / forum post — inserts the current user's `thread_members` row (idempotent). 204. Discord's `PUT /channels/{id}/thread-members/@me`. |
| DELETE | `/channels/{thread_channel_id}/thread-members/@me` | Unfollow — deletes the row (idempotent). 204. |

### Forum

A forum post is a thread (`type=public_thread`, `parent_channel_id` set) under a `forum` (or `media`) channel; the OP message is the thread's first message. Tags live in `forum_tags` (channel-scoped catalog) and apply via `forum_post_tags`.

| Method | Path | Notes |
|---|---|---|
| GET | `/channels/{forum_id}/tags` | List the forum's tag catalog (capped at 20 per forum). Sorted by `position` asc, then `tag_id`. |
| POST | `/channels/{forum_id}/tags` | Add a tag — body `{name, emoji?, custom_emoji_id?, moderated?, position?}`. 409 on name conflict or when the 20-tag cap is hit. |
| PATCH | `/channels/{forum_id}/tags/{tag_id}` | Partial update of a tag (name / emoji / moderated / position). |
| DELETE | `/channels/{forum_id}/tags/{tag_id}` | Delete a tag — cascades to all `forum_post_tags` rows that referenced it. |
| GET | `/channels/{forum_id}/posts` | List posts under a forum as enriched `ForumPostResponse` (OP preview, `applied_tag_ids`, owner, `message_count`, `last_active_at`, `last_message_id`). `last_message_id` is the newest message id in the post — the forum view compares it against the user's read marker to show the "NEW" pill on each post card. Sorted by `last_active_at` desc. |
| POST | `/channels/{forum_id}/posts` | Create a post — body `{name, content?, applied_tag_ids?, attachments?}`. `content` may be empty when `attachments` are present (a post needs a message OR ≥1 attachment — 422 otherwise). `attachments[]` are pre-uploaded media (from `POST /api/uploads/images`) attached to the OP message. Side-effects: inserts a `channels` (thread) row + OP `messages` row (+ `message_attachments`) + `thread_metadata` + `thread_members` + `forum_post_tags`. 422 if any tag id does not belong to the forum. |

### Reactions

| Method | Path | Notes |
|---|---|---|
| PUT | `/channels/{id}/messages/{mid}/reactions/{emoji}/@me` | React (URL-encoded emoji or `name:custom_id`). |
| DELETE | `/channels/{id}/messages/{mid}/reactions/{emoji}/@me` | Remove own reaction. |
| GET | `/channels/{id}/messages/{mid}/reactions/{emoji}` | List user ids that reacted. |
| DELETE | `/channels/{id}/messages/{mid}/reactions` | Clear all reactions. |

### Moderation

| Method | Path | Notes |
|---|---|---|
| GET | `/guilds/{id}/bans` | List bans. Optional `?query=` substring filter on `username` / `display_name` (or exact match on `user_id` when numeric); `?after=` cursor, `?limit=` 1–1000. Each row embeds a `BannedUserSummary` so the UI avoids an N+1 per-row `/users/{id}` fetch. |
| GET | `/guilds/{id}/bans/{user_id}` | Single-ban detail (404 when no ban). Used by the Ban detail dialog after a search hit. |
| PUT | `/guilds/{id}/bans` | Ban a user. Returns 404 (unknown guild/user) or 409 (already banned); the moderator is always the current user. |
| DELETE | `/guilds/{id}/bans/{user_id}` | Revoke a ban (idempotent — 204 even when absent). |
| GET | `/guilds/{id}/audit-logs` | Audit entries, newest first (`limit` 1–100, default 50). Optional `?user_id=` filters to entries targeting a member (Mod View's per-member Moderator Action Log) and `?action_types=` to a CSV of `action_type`s (the moderator subset: `member_role_update`, `member_kick`, `member_ban_add`, `member_ban_remove`, `member_timeout`, `member_timeout_remove`, `member_nick_update`). Response exposes `actor_id` + `changes` (JSON `{key, old_value?, new_value?}[]`). **Member moderator actions are written** by the member endpoints (role ±, kick, ban/unban, timeout ±, nickname, prune) via `audit_service`; the standalone Audit Log settings page (all server action types) is a separate future feature. |

### Invites

| Method | Path | Notes |
|---|---|---|
| GET | `/guilds/{id}/invites` | List a guild's invites (newest-first), each joined with inviter name/avatar + target `channel_name`. Powers the Server Settings → Invites table. |
| POST | `/guilds/{id}/invites` | Create an invite. `code` optional (auto-generated 8-char base62 when omitted); `max_age_secs` sets `expires_at`; returns **403** when the guild's invites are paused, **404** if the guild is missing. |
| GET | `/invites/{code}` | Resolve an invite by code. **403** when the guild's invites are paused; **404** if not found. |
| DELETE | `/invites/{code}` | Revoke an invite (204; idempotent). |
| PATCH | `/guilds/{id}/invites/pause` | Body `{ "paused": bool }` — toggles the server-wide Pause Invites flag (`servers.invites_paused`). Requires `manage_server`. |

### Voice

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/voice-state` | Fetch the signed-in user's persistent voice state (cross-guild). Lazy-creates a defaults row on first read. Used by the bottom user-panel mic/deafen toggles. |
| PATCH | `/users/@me/voice-state` | Patch `self_mute` / `self_deaf` outside a voice-channel context — body `{ self_mute?, self_deaf? }`, merge-update. Doesn't touch `channel_id` / `server_id` / session-only fields. |
| PATCH | `/guilds/{id}/voice-states/@me` | Update current voice state (join channel / mute / RTS / etc.). |

### Notifications

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/notifications` | List notifications (newest first, `limit` 1–100, default 25). Each row carries `type`, `related_type`/`related_id`, `preview_text`, `is_read`, `created_at`, and a batched-resolved **`target`** `{ route, actor_name, actor_avatar_url, icon_url }` — the route navigates to the related message (`/channels/{server}/{channel}/{message}`), DM/friends (`/channels/@me`), or server (`/channels/{server}`); `null` route when the related entity is gone. Backs the inbox bell popover. |
| GET | `/users/@me/notifications/unread-count` | `{ unread_count }` — count of `is_read = 0`. Drives the red badge on the inbox bell. |
| POST | `/users/@me/notifications/{nid}/read` | Mark one read. `404` if not the current user's notification. |
| POST | `/users/@me/notifications/read-all` | Mark all unread read in one pass ("Mark as Read" on the inbox). Idempotent → `204`. |

### Inbox

Powers the TopBar **Inbox** popover (Unreads / Mentions tabs). A "source" is one
channel; each carries its breadcrumb (server icon/name, channel name + type),
unread/mention counts, the effective notification level, and hydrated
`MessageResponse[]` previews (same shape as the channel feed, via
`serialize_messages`). System rows (joins, poll results, pin notices) are
excluded from previews.

| Method | Path | Notes |
|---|---|---|
| GET | `/users/@me/inbox/unreads` | Unread sources (channels with messages newer than the read watermark), newest activity first. Muted channels (level `nothing` / active mute) excluded. → `InboxSource[]`. |
| GET | `/users/@me/inbox/mentions?include_everyone=&include_roles=&server_id=` | Mention sources, newest first. Direct `@user` always included; `include_everyone` (default `true`) adds `@everyone`/`@here`; `include_roles` (default `true`) adds roles the user holds; `server_id` (optional — set when "Include all servers" is off) scopes to one guild. Dismissed + self-authored excluded. → `InboxSource[]`. |
| POST | `/users/@me/inbox/unreads/read` | Mark every unread source read (advances each watermark, zeroes `mention_count`). `204`. |
| POST | `/users/@me/inbox/unreads/{channel_id}/read` | Mark one source read (lazily creates the `channel_reads` row). `204`; `404` if channel missing. |
| POST | `/users/@me/inbox/mentions/{message_id}/dismiss` | Dismiss one mention (inserts `mention_dismissals`). Idempotent `204`; `404` if message missing. |

### Catalogs (read-only)

| Method | Path | Notes |
|---|---|---|
| GET | `/nitro/tiers` | The 3 Nitro tiers (none / basic / full). |
| GET | `/boost-levels` | The 4 server-boost levels and the perks each unlocks. |
| GET | `/sticker-packs` | Standard sticker packs. |
| GET | `/applications` | Registered apps. |

### Uploads

| Method | Path | Notes |
|---|---|---|
| POST | `/uploads/images` | **multipart/form-data** with a `file` part (PNG/JPEG/GIF/WebP, ≤ 10 MB). Returns `{ "url": "/api/media/<uuid>.<ext>" }`. Errors: `400` unsupported type, `413` too large, `422` missing file. The caller persists the returned URL. |
| GET | `/media/{file}` | Static mount serving stored uploads (read-only). |

## File-storage convention (STRICTLY ENFORCED)

Two kinds of binary assets, two locations — **never mix them**:

1. **Seed / static assets** (committed to git): pre-baked images, brand SVGs, fonts, sound clips, the sticker-slot placeholder, etc. Live under `frontend/public/images/`, `frontend/public/svg/`, `frontend/public/stickers/`, `frontend/public/sounds/`, `frontend/public/fonts/`. URLs like `/images/avatars/navi.png`, `/stickers/818….png`.
2. **Runtime user uploads** (git-ignored — created while the app runs, never committed): they must NOT land in any committed asset dir. There are exactly two upload roots, both already git-ignored:
   - **`frontend/public/uploads/<kind>/`** — for images that benefit from `next/image` optimization (avatars, banners, guild icons, emojis, stickers). Served by Next.js static at `/uploads/<kind>/<file>`. Git-ignored via `frontend/.gitignore` → `/public/uploads/`.
   - **`backend/uploads/`** — for message attachments and the generic `POST /uploads/images`. Served by FastAPI at `/api/media/<file>`. Git-ignored via root `.gitignore` → `backend/uploads/`.

**Rule for any new endpoint that writes a user-supplied file:** write it to one of the two upload roots above (never `frontend/public/images|svg|stickers|sounds`), store the matching `/uploads/...` or `/api/media/...` URL on the row, and confirm the root is git-ignored. Per-kind upload endpoints (avatar, banner, guild icon, emoji, sticker) use `frontend/public/uploads/<kind>/`; attachment-style uploads use `backend/uploads/` (`/api/media`).

### Expressions (emojis, stickers, soundboard)

| Method | Path | Notes |
|---|---|---|
| GET | `/guilds/{id}/emojis` | List a guild's custom emojis (newest first). Each row inlines the resolved uploader (`{ user_id, username, display_name, avatar_url }`) so the UI avoids per-row user fetches. |
| POST | `/guilds/{id}/emojis/upload` | **multipart/form-data**: `file` part (JPEG/PNG/GIF/WebP/APNG, ≤ 8 MB) + `name` form field (2–32 chars). Saves the image to `frontend/public/uploads/emojis/` (Next.js static, so `next/image` can optimize) and creates the row in one transaction. `is_animated` is inferred from MIME (GIF/APNG → 1). Returns the full row with uploader. Errors: `400` bad type / too large, `404` guild missing, `409` duplicate name, `422` bad form. |
| PATCH | `/guilds/{id}/emojis/{emoji_id}` | Rename and/or replace the image. Body: `{ "name"?: string (2–32), "image_url"?: string (1–512) }` — `exclude_unset`, so the client sends only the fields it changed. A rename is checked against the guild's other emojis before commit. Returns the full updated row including uploader. Errors: `404` guild/emoji missing, `409` duplicate name (another emoji in the guild already uses it), `422` bad name length. |
| GET | `/guilds/{id}/stickers` | List a guild's stickers (sorted by `sort_value`, then upload time). Same uploader inlining. |
| POST | `/guilds/{id}/stickers/upload` | **multipart/form-data**: `file` (PNG/APNG/JPG/GIF, ≤ 512 KB) + form fields `name` (2–30), `tags` (related emoji, required), `description` (optional, 2–100). Saves to `frontend/public/uploads/stickers/` and creates the row in one transaction. `format_type` inferred from MIME; `type=guild`. Returns the full row with uploader. Errors: `400` bad type / too large, `404` guild missing, `409` duplicate name, `422` bad name/description length. |
| PATCH | `/guilds/{id}/stickers/{sticker_id}` | Edit a sticker's metadata — `{ "name"?: string (2–30), "tags"?: string (related emoji), "description"?: string (≤100; cleared when empty) }`. `exclude_unset`, so the client sends only changed fields. The **file cannot be changed** (mirrors Discord's "File (This cannot be edited)"). A rename is checked against the guild's other stickers before commit. Returns the full updated row with uploader. Errors: `404` guild/sticker missing, `409` duplicate name, `422` bad name/description length. |
| DELETE | `/guilds/{id}/stickers/{sticker_id}` | Remove a sticker from the guild. Returns 204. The on-disk asset is left in place (mirrors the icon-DELETE pattern). Errors: `404` guild/sticker missing. |
| GET | `/guilds/{id}/sounds` | List a guild's soundboard sounds (sorted by upload time). Same uploader inlining. |

## Error envelope

Every non-2xx response uses `app.schemas.common.ErrorResponse`:

```json
{ "code": 404, "message": "Guild not found." }
```

## Tables exist for, but routes not yet implemented in this phase

Every backing table is in the schema; routes can be added mechanically:

- Forum posts, forum tags PATCH
- Threads + thread members
- Stage instance CRUD
- Polls (vote / finalize / list voters)
- Soundboard **create / delete** (GET is wired; sound write paths are not). Emoji + sticker create/delete are wired.
- Vanity URL, templates, discovery, welcome screen, onboarding, server guide
- Scheduled events + RSVPs
- AutoMod rules + actions
- Webhooks + integrations CRUD
- Subscriptions (Nitro CRUD), payment methods, invoices, gifts, credits, boosts CRUD
- IP bans / timeouts / reports
- Typing indicator, voice channel status
