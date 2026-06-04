# Frontend structure

Current-state map of the Next.js (App Router) frontend. Update this in the same
change as any added/renamed/removed **view, page, layout component, hook, or
fetch utility** (per the CLAUDE.md doc-ownership map).

## Routing model

One route folder per Discord surface under `frontend/app/<slug>/page.tsx`; each
`page.tsx` is a thin wrapper that renders a view component. Persistent app chrome
(server rail, channel sidebar, top bar) lives in `app/layout.tsx`. The root
layout also mounts two app-wide client helpers: `DensityProvider` (applies the
user's UI-density CSS vars) and `SuppressNativeContextMenu` (a global
`contextmenu` listener that `preventDefault`s the browser's native right-click
menu everywhere except editable text fields, so only our custom menus appear).

- `app/channels/[slug]/page.tsx` → guild landing (slug = server id).
- `app/channels/[slug]/[channelId]/page.tsx` → channel view.
- `app/channels/[slug]/[channelId]/[messageId]/page.tsx` → channel view deep-linked to a message (loads the feed *around* it + flashes it; jump-to-message).
- `app/channels/[slug]/[channelId]/threads/[threadId]/page.tsx` → thread view.
- `app/channels/[slug]/channel-browser/page.tsx` → Browse Channels (renders `views/ChannelBrowserView`). Opened from the sidebar's repurposed "Channels & Roles" row.

### Browse Channels

`views/ChannelBrowserView` renders the per-server channel directory: channels grouped by category (Uncategorized first), each row with an opt-in checkbox + "Active <x> ago" subtitle (and "<N> Active Posts" for forums), each category with a `ToggleSwitch` "Follow Category". A hover "View" opens the channel's feed in `components/ChannelPreviewPanel` (a right-side split-view mirroring `ThreadPanel` — reuses `MessageList` + `MessageComposer`). Data: SWR `GUILD_ENDPOINTS.browseChannels`; toggles via `mutationFetcher` on `CHANNEL_ENDPOINTS.optIn` / `GUILD_ENDPOINTS.categoryFollow`, then `mutate()` both `browseChannels` and `channels` (so the sidebar's hidden-channel filter updates). The shared `lib/channelIcon.ts` picks the row/header icon (also used by `ServerChannelSidebar`); `lib/time.ts::formatRelativeTimeLong` formats the subtitle.

**User context menu** (`components/UserContextMenu`): a shared right-click menu used by both chat message authors (`MessageItem`, `surface="chat"`) and the server member list (`MemberListPanel`, `surface="member-list"`). It owns its own relationship/permission/role data fetching + the block/ignore moderation modal; the parent only positions it (`{x, y}`) and passes the target `user` + `serverId` + `isSelf` + `onClose`. The two surfaces differ only in the self variant — the member list shows **Roles** on your own row when you can manage roles, the chat menu does not. Wired actions: **Profile** (opens the popout), **Mention** (dispatches `discord:insert-mention` → the channel's `MessageComposer` appends an `@name` chip bound to `<@userId>`), **Message** (find-or-create 1:1 DM via `DM_CHANNEL_ENDPOINTS.create` + navigate), **Invite to Server** (submenu of the user's guilds → `inviteUserToGuild`), **Add Friend** / **Ignore** / **Block** (+ Unblock/Unignore) via `RELATIONSHIP_ENDPOINTS`, and **Roles** (submenu of the guild's assignable roles, toggling `GUILD_ENDPOINTS.memberRole` PUT/DELETE; server channels only). Submenu data (guilds, member roles) is fetched lazily — SWR keys are null until the menu opens. **Start a Call**, **Add Note**, and **Apps** are present-but-disabled. **Open in Mod View** dispatches a `discord:open-mod-view` event (`{serverId, userId}`) that the server's `ServerChannelSidebar` handles → opens Server Settings → **Members** deep-linked to that member (`ServerSettingsModal initialModViewUserId` → `MembersSection` opens the existing `ModView/ModViewPanel`, reusing its full kick/ban/timeout/add-role wiring). _TODO: replace the via-Settings hop with a standalone right-side Mod View overlay opened in place, matching Discord._ **Roles** is shown only when the viewer has `manage_roles` and **Open in Mod View** only with a moderation permission (`kick_members`/`ban_members`/`timeout_members`/`manage_messages`) — non-admins see neither (`useGuildPermissions`). A friend shows **Remove Friend** + **Add Friend Nickname** instead of **Add Friend** (`useFriends().friendIds`). The **self** variant is Profile · Mention · Edit Per-server Profile · Apps (+ Open in Mod View if you're a moderator) — no Message/Call/friend rows and no Roles. **Edit Per-server Profile** dispatches a `discord:open-settings` event (`{section:"profile", profileTab:"per-server"}`) that `AppView` handles → opens `UserSettingsModal` directly on Profiles › Per-server Profiles.

**Voice channels** (`ServerView`, `isVoice`): the main column renders `components/VoiceChannelStage` (gradient backdrop + big channel name + "No one is currently in voice" + a **disabled** "Join Voice" button — this build has no WebRTC voice, so only the text chat is functional). The voice header is minimal — only a `ChatIcon` toggle (Threads / Notification / Pins / Members / Search are hidden on the stage). The voice channel's text chat opens in its **own full-height column** beside the voice stage (rendered as a sibling of `.main` like `ThreadPanel`, so its header aligns with the voice header — not nested inside the workspace) with a header (chat icon + name + close X) that reuses `MessageList` + `MessageComposer` (passed `hideRichActions` so the composer shows only emoji + apps — no gift/GIF/sticker — matching Discord's voice-chat composer). It is **closed by default** (the stage spans full width), opened by the header `ChatIcon` toggle or by the sidebar row's hover "Open Chat" message icon (`ServerChannelSidebar`, voice rows only), which deep-links to `?chat=1` so `ServerView` opens the panel on arrival. Voice channels no longer render the inline feed/composer (`canChat` excludes `isVoice`).

## Data fetching

- **SWR** (`fetcher` from `lib/fetcher.ts`) for GET; **`mutationFetcher`** for
  POST/PUT/PATCH/DELETE, each followed by `mutate(...)` to revalidate.
- URL templates live in `frontend/api/endpoints.ts` (one object per domain).
- Permission state via `lib/usePermissions.ts` (`useGuildPermissions`,
  `useChannelPermissions`, `invalidatePermissions`).
- **Unread / mention read-state** via `lib/unread.ts` — server-backed (SWR over
  `READ_STATE_ENDPOINTS.list`, the `channel_reads` table). Exposes
  `useReadState()` (the `byChannel` map + `ack` / `markUnread` / `ackGuild`
  mutators), `useChannelReadState(channelId)`, `useMentionChannels()`, and the
  `isUnread(lastMessageId, lastReadMessageId)` helper. Consumers: `MessageList`
  (banner + ack-on-scroll-to-bottom), `MessageItem` (Mark Unread),
  `ServerChannelSidebar` + `DMSidebar` (dots + mention pills),
  `ServerRail/dnd/DraggableGuild` (aggregate guild badge), and
  `ServerRail/UnreadDmRailItem` (one rail avatar per unread DM, below the Home
  button + above the guild divider — sender avatar/group facepile + mention
  badge + unread pill; disappears once the DM is read). The DM list and Quick
  Switcher carry `unread` + `mention_count` from the same table.
  Right-clicking a DM rail icon opens `ServerRail/DmContextMenu` (reuses the
  shared `ServerChannelSidebar/ContextMenu` primitive). Two shapes — 1:1
  (Mark As Read / Profile / Start a Call / Add Note / Add Friend Nickname /
  Close DM / Apps / Invite to Server / Remove Friend / Ignore / Block / Mute @user)
  and group DM (Mark As Read / Invites / Edit Group / Mute Conversation / Leave
  Group). Functional items reuse `useReadState().ack`, `channelNotifications`
  (mute), `DM_CHANNEL_ENDPOINTS.close` (close/leave), `EditGroupModal`, and
  `RELATIONSHIP_ENDPOINTS` (remove/ignore/block); items with no backend in this
  single-user instance render disabled.
  Right-clicking a row on the **Friends page** (`FriendsView`, All / Online /
  Pending tabs) opens the same `components/MemberContextMenu` the member list
  uses, with `variant="friend"` and no `guildId`. The `friend` variant drops the
  three server-only rows (Mention, Roles, Open in Mod View) so it matches
  Discord's friends-list shape: Profile · Message · Start a Call (disabled) ·
  Add Note · Add Friend Nickname · ─ Invite to Server · {Add/Remove Friend} ·
  {Ignore/Unignore} · {Block/Unblock}. All actions are the menu's own wired
  handlers (Add Friend Nickname → `AddFriendNicknameModal`, Block/Ignore →
  `BlockDialog`/`IgnoreDialog`, Message → create+navigate DM, Invite →
  `lib/invite.inviteUserToGuild`). **Pending** rows pass `hideAddFriendNickname`
  (you can't nickname someone who isn't an accepted friend yet). The Friends list
  passes `onRemoveFriendOverride` so "Remove Friend" routes through its existing
  "Remove '<name>'?" `ConfirmDialog` instead of deleting immediately. Menu items
  that open a modal (Profile / Add Note / Add Friend Nickname / Block / Ignore)
  hide the popup list via an internal `menuOpen` flag but keep `MemberContextMenu`
  mounted (a `modalPendingRef` guards against the list's own item-click `onClose`
  unmounting the component before the modal renders); the parent `onClose` fires
  only after the modal itself closes. The same
  menu also backs the All-tab row's "More" (⋮) button.
- **Member-list right-click** — right-clicking a row in `components/MemberListPanel`
  (server member sidebar) opens `components/MemberContextMenu` (wraps the shared
  `ServerChannelSidebar/ContextMenu` with `flipToLeft` so it opens to the right of
  the cursor, flipping left at the screen edge). Two shapes: **self** (Profile ·
  Mention · Edit Per-server Profile · {Change Nickname} · Apps · {Roles} · Open in
  Mod View) and **other member** (Profile · Mention · Message · Start a Call ·
  Add Note · Add Friend Nickname · {Change Nickname} · Apps · Invite to Server ·
  {friend row} · {Ignore/Block} · {Roles} · Open in Mod View). Wired: Profile /
  Add Note → `UserProfileModal` (note-focused); Mention → dispatches
  `discord:insert-mention` (the active `MessageComposer` splices `@name` at the
  caret); Message → create+navigate to the DM with `?profile=1`; Add Friend
  Nickname → `components/AddFriendNicknameModal` (private nickname, `RELATIONSHIP_ENDPOINTS.nickname`);
  Change Nickname → `components/ChangeNicknameModal` (server nickname,
  `MEMBER_ENDPOINTS.update`, gated by `change_nickname`/`manage_nicknames`);
  Invite to Server reuses `lib/invite.inviteUserToGuild`; Ignore/Block open
  `BlockDialog`/`IgnoreDialog` then hit `RELATIONSHIP_ENDPOINTS` + `invalidateBlockState()`;
  Roles is a checkbox submenu (`MEMBER_ENDPOINTS.addRole`/`removeRole`, gated by
  `manage_roles`). Start a Call + Apps are disabled; Open in Mod View + the
  moderator section (Timeout/Kick/Ban) are stubbed pending a Mod View surface.
  The **group-DM member list** (`MemberListPanel` in group mode, fed by
  `DMChatView`) opens the same menu with `variant="group"` + `channelId` +
  `isGroupOwner`/`targetIsOwner` (derived from the channel's `owner_id`). The
  group shape keeps Mention / Apps / Invite but drops the server-moderation rows
  (Change Nickname / Roles / Mod View); Start a Call + Add Friend Nickname only
  render for an actual friend (non-friends show Add Friend, no call). When the
  current user owns the group, two red owner-only rows appear after Add Friend
  Nickname: **Remove From Group** (`DM_CHANNEL_ENDPOINTS.removeRecipient`,
  `DELETE /channels/{id}/recipients/{uid}`) and **Make Group Owner**
  (`DM_CHANNEL_ENDPOINTS.transferOwner`, `PATCH /channels/{id}/owner`). Both are
  backend owner-gated (403 for non-owners). Group-DM ownership is the channel's
  `owner_id` column (set to the creator on group-DM creation).
- **Notification inbox** — `lib/useNotifications.ts` exposes two hooks:
  `useNotifications()` (the `notifications` table — `list` + `unreadCount`,
  `markRead`, `markAllRead`) and `useInboxUnread()`, which drives the `TopBar`
  inbox-bell **red dot** (a small dot, no count, bottom-right of the bell). The
  dot tracks Inbox-worthy activity only — unread *mentions* (`@you`, role,
  `@everyone`/`@here`, minus dismissed) via `INBOX_ENDPOINTS.mentions(true,true)`;
  plain unread channel messages do NOT light it (matches Discord). It clears when
  the last un-dismissed mention is dismissed or the channel is acked (the
  read-state mutators + `clearUnreadAnchor` + the popover's `dismissSource`
  revalidate every `inbox/mentions` key by prefix). The popover is rendered by
  `components/InboxPopover/` (anchored to the `TopBar` inbox button; For You /
  Unreads / Mentions tabs, per-type icon + avatar + preview, row click →
  mark-read + navigate to `target.route`).
- Friend-picker data via `lib/useFriends.ts` (`useFriends(excludeIds?)`) — the
  shared `relationships → accepted → byIds` chain used by every friend picker
  (Group DM create / invite, server invite modal). Returns hydrated `FriendRow[]`.
- **Private friend nicknames** via `lib/useFriendNicknames.ts` — one SWR
  subscription on `GET /users/@me/nicknames` returning a `Map<userId, nickname>`
  **plus** a parallel `nicknameMeta: Map<userId, { nickname, sourceServerId,
  sourceServerName }>` (`useFriendNicknames()`), plus `resolveDmName(user, map,
  fallback)` / `resolveDmNameById(id, base, map)` helpers and
  `invalidateFriendNicknames(id?)`.
  The personal nickname overlays the recipient's display name **everywhere the
  user is shown in a DM / friend context, but never in servers**: the DM sidebar
  rows (1:1 + each group-DM participant), the `DMChatView` header / welcome intro
  / right-side profile pane, DM message author names in `MessageItem`, the DM rail
  tooltip (`UnreadDmRailItem`), and the **Friends page** rows (All / Online /
  Pending, including the row context-menu copy and the search filter). For the
  **group-DM member list + @-mention picker**, `DMChatView` bakes the nickname
  into the synthetic `GuildMember.nickname` slot of `searchMembers` (DMs have no
  guild nickname), so `MemberListPanel` / the mention pickers render it via
  `memberName` without needing the hook themselves. Server surfaces simply don't
  apply it — `MessageItem` passes an empty map when `serverId !== 0`, and
  `MemberListPanel` in server mode never receives a friend nickname (it shows the
  real guild nickname / display name). **Two independent names surface in a 1:1
  DM, fed by `nicknameMeta`:**
    1. **Friend nickname** (`nickname`, DM-only) → the **main name slot** via
       `resolveDmName`; `AddFriendNicknameModal` saves it through
       `RELATIONSHIP_ENDPOINTS.nickname` (`{ nickname }` only), titles itself
       **"Change Friend's Nickname"** once set, and `invalidateFriendNicknames`
       on save (empty Save = the user's default name; Reset clears it, leaving
       the AKA link intact).
    2. **Server nickname** (`sourceServerNickname`) → shown after **"AKA"** in the
       `DMChatView` header whenever the target has a server nickname in the
       recorded source server; the AKA cluster is tooltipped to `sourceServerName`.
       Set via `ChangeNicknameModal` → `PATCH /guilds/{id}/members/{userId}`,
       which also records `source_server_id` on the note row (first-set-wins) and
       calls `invalidateFriendNicknames` so the DM AKA refreshes live.
  So the header reads `<friend nick | display name> · AKA <server nick>`; with no
  friend nick the main slot falls back to the display name (never the username);
  with no server nick the "AKA" is omitted. **`MemberContextMenu` (`variant:
  "member"`)** carries BOTH "Change Friend's Nickname" (main slot) and the
  restored server-scoped "Change Nickname" (the AKA value). The self menu keeps
  its own server "Change Nickname".
- Jump-to-message via `lib/jumpToMessage.ts` (`jumpToMessage(messageId)`) — scrolls
  the channel-feed row (`id="msg-<id>"`) into view and pulses the shared
  `.message-jump-flash` highlight (`--message-jump-flash` in `globals.css`, `#383b57`).
  Shared by reply-chain jumps, the pinned-messages popover, and the Mod View
  Server-Activity Jump. `MessageList` accepts `targetMessageId` to load the feed via
  `MESSAGE_ENDPOINTS.around(...)` and flash the row once it renders.
- All Active Threads via `components/ActiveThreadsModal/` — a centered portal modal
  (follows the `common/ConfirmDialog` overlay idiom) opened from the server-name
  dropdown's **Active Threads** row. SWR-fetches `GUILD_ENDPOINTS.activeThreads(serverId)`
  (every non-archived guild thread, newest-first), shows the 6 most-recent as rows
  (`name` + `#parent` + `author: content • Nd ago` preview / "No recent messages" +
  trailing `Avatar`); a row click `router.push`es `/channels/{serverId}/{threadChannelId}`
  (the thread opens as a channel) and closes the modal. The dropdown row is permission-
  gated on `manage_threads` (see `docs/PERMISSIONS.md`). The dropdown's Notification
  Settings opens a hover flyout reusing `ServerChannelSidebar/ContextMenu` (which gained
  optional `onMouseEnter`/`onMouseLeave` for the hover bridge); the shared notif option
  lists (`GUILD_NOTIF_LEVELS`/`GUILD_NOTIF_LABEL`/`NOTIF_FLAGS`) live in `lib/guildNotifications.ts`.
- Blocked / ignored state via `lib/useBlockedUsers.ts` — two thin hooks
  (`useBlockedUsers()` → `{ blockedIds }`, `useIgnoredUsers()` → `{ ignoredIds }`)
  over a shared `useRelationshipIdSet(endpoint, idField)` helper; each is one
  SWR subscription on `GET /users/@me/blocks` / `GET /users/@me/ignores`
  returning a `Set<number>` + `mutate`. `MessageList` collapses runs of messages
  from blocked/ignored authors into `components/CollapsedMessagesDivider`
  ("N blocked/ignored messages — Show / Hide"; circle-slash icon for blocked,
  eye-slash for ignored). A run breaks when the collapse-kind changes (block
  wins over ignore). The moderation modal's Block/Ignore action mutates the
  matching key after `PUT /users/@me/{blocks,ignores}/{id}`. The username
  right-click menu has three states: normal (red Ignore + Block, Invite to
  Server), ignored (Unignore + red Block), blocked (Unblock only, with
  Start-a-Call / Add-Friend disabled); Unblock/Unignore fire the matching
  `DELETE` and re-mutate.
- Block/ignore confirmation pill: `MessageItem` dispatches a
  `discord:relationship-toast` window `CustomEvent` (`{ detail: { text } }`)
  after the mutation; `MessageList` listens and renders `components/ActionToast`
  (a green checkmark success pill) centered just below the top bar for ~2.2s
  ("{name} blocked / unblocked / ignored / unignored").
- Blocked/ignored-profile gate: when `components/UserPopoutCard` opens for a
  **blocked** or **ignored** user, the card renders its content blurred
  (`.contentBlurred`) behind an in-card "Show Profile?" overlay
  (`.ignoreConfirm`) — the gate lives inside the popout itself (same anchored
  position beside the avatar), not a separate modal. The badge + wording switch
  by kind (block circle-slash + "…will still be blocked" vs eye-slash +
  "…ignored"). "Yes, show profile" reveals the card. Block **always** confirms;
  only the ignore gate offers "Don't show this again", which persists
  `discord:show-ignored-profile-confirm-dismissed-v3` in `localStorage`. The
  revealed profile shows a notice row: "You blocked them" (no action) or "You
  ignored them • Unignore".
- Settings → Content & Social → "Accounts You've Blocked or Ignored"
  (`components/UserSettingsModal/sections/BlockedIgnoredAccounts.tsx`): renders a
  "Blocked accounts" and/or "Ignored accounts" card (hydrating `useBlockedUsers`
  / `useIgnoredUsers` ids via `USER_ENDPOINTS.byIds`) each listing users with an
  Unblock / Unignore action. The whole section is omitted when nothing is
  blocked or ignored.
- Opening a group DM that contains a blocked member surfaces
  `components/LeaveGroupModal` ("Leave group?" — cone artwork, "Someone you
  blocked is here", the blocked member row(s) + info rows, Don't leave / Leave).
  `DMChatView` auto-opens it once per channel entry (re-arms on channel switch);
  "Leave" calls `DM_CHANNEL_ENDPOINTS.close` and routes to `/channels/@me`,
  "Don't leave" dismisses.
- Choosing **Leave Group** from a group DM's right-click menu (rail
  `UnreadDmRailItem` / `DMSidebar` row) surfaces `components/LeaveGroupConfirmModal`
  — the standard "Leave 'X'" confirmation (title + "Are you sure…re-invited."
  body + a "Leave without notifying other members" checkbox + Cancel / red Leave
  Group). It wraps `ConfirmDangerModal` (via its new optional `extra` slot) and
  owns the `DM_CHANNEL_ENDPOINTS.close` mutation + cache invalidation, so all
  entry points share one implementation; `onLeft` navigates home when the left
  group is the active channel.
- Accessibility / appearance presentation via `components/DensityProvider` (mounted once in `app/layout.tsx`). Reads `useUserSettings()` and applies the prefs as `<html>` data-attributes + CSS custom properties so the whole app — and the settings Preview panels (real DOM) — react through plain CSS: `data-density`, `data-chat-display`, `--message-group-gap`, `--chat-font-size`, `data-underline-links`, `data-display-name-styles`, `data-high-contrast`, `data-role-colours`, `data-onoff-indicators`, plus an inline `saturate()` filter on `<body>` (only when < 100%). Role colours use a single global `.rc-name` helper in `globals.css` (name elements set `--role-color` + class `rc-name`): `In names` colours the name, `Next to names` shows a colour dot, `Don't show` leaves it default; gated by Display Name Styles. Applied on every name surface (message list, member list, inbox, message-preview card, server-settings members). Compact chat display is wired by `MessageList` passing `compact` to `MessageItem`. On/off indicators render inside `ToggleSwitch` thumbs, shown only under `data-onoff-indicators="1"`.
- User settings via `lib/useUserSettings.ts` (`useUserSettings()`) — the single
  read accessor for `/api/users/@me/settings`. Returns `{ settings, isLoading }`
  where `settings` is never `undefined` (falls back to `DEFAULT_USER_SETTINGS`,
  the backend column defaults). Every behavioural consumer of a setting reads it
  through this hook so SWR dedupes one request and the Appearance modal's
  `mutate(...)` revalidates them all. Effects currently wired: `show_reactions`,
  `render_media_links` / `render_media_uploads` (MessageItem `AttachmentView`,
  split on `/api/media/` URL prefix = upload vs link), `spoiler_reveal_mode`
  (MessageContent `Spoiler` + attachment spoilers; `always` auto-reveals),
  `threads_split_view` (ThreadsPopover open route), `stickers_in_autocomplete` +
  `show_send_button` + `emoticons_to_emoji` (MessageComposer), `show_reactions`
  also gates `InboxMessage`, and `dm_search_scope` selects channel-only vs
  all-DMs search (DMChatView passes `scope=all_dms` to
  `MESSAGE_SEARCH_ENDPOINTS.searchInChannel`).

## Server Settings → Roles (two-level flow)

`components/ServerSettingsModal/sections/Roles/` — mirrors Discord's current
Roles UI: a **list landing** that drills into an **edit view**.

| Component | Role |
|---|---|
| `RolesSection.tsx` | Controller. SWR loads roles + members; derives per-role member counts from `member.role_ids`; owns `view: "list" \| "edit"` + create/reorder. |
| `RolesListView.tsx` + `RoleListRow.tsx` | List landing: Default-Permissions (@everyone) card, Search + Create Role, `ROLES – N / MEMBERS` headers, drag-to-reorder rows (`@dnd-kit`). |
| `RoleEditView.tsx` | Edit layout: `RoleRail` (left) + keyed `RoleEditDetail` (right). |
| `RoleRail.tsx` | `← Back` / `+` header + role list to switch roles while editing. |
| `RoleEditDetail.tsx` | `EDIT ROLE — NAME` header + `…` menu (Delete) + Display / Permissions tabs; owns the draft / dirty / save / delete flow + `SaveChangesBar`. |
| `RoleDisplayTab.tsx` | Role name, **Role Style** (`RoleStyleSection`, boost-locked), Role color, **Role Icon** (`RoleIconSection`, boost-locked), hoist / mention toggles, View-as. |
| `RolePermissionsTab.tsx` + `PermissionCategory.tsx` | "General Server Permissions" heading + "Clear permissions" + searchable, category-grouped permission toggles. |

Reorder PATCHes `ROLE_ENDPOINTS.reorder` (@everyone pinned at position 0).
Member counts + the Manage-Members data are derived client-side from
`GuildMemberResponse.role_ids` (no backend change).

Server Settings → Members (`sections/Members/`) defaults to **newest server-join
first** (sort by `joined_at` desc; the seed has the owner joining at founding so
they sort last). Each row's 3-dot menu (`memberRowMenu.tsx` → shared
`ContextMenu`) is permission-gated (Profile/Message/Roles/Timeout/Kick/Ban/Transfer
Ownership). Holding **Shift + Meta** (⊞ Win / ⌘ Cmd / Super — all `event.metaKey`)
flips the *Member Since* / *Joined Discord* columns from relative ("13d ago") to
absolute timestamps via `useShiftMetaKey` (a sibling of `useShiftKey` on the same
shared listener bus) + `formatExactDateTime`.

## Inbox popover (TopBar)

`components/InboxPopover/` — Discord's Inbox, opened from the TopBar inbox button
(`components/TopBar/TopBar.tsx` owns the open state + anchor ref). Positioning /
outside-click / Escape pattern mirrors `PinnedMessagesPopover`.

| Component | Role |
|---|---|
| `InboxPopover.tsx` | Controller: header (`Inbox` + Mark-all-read / mentions-filter + View-Friend-Requests w/ pending count), tabs (**For You** disabled, Unreads, Mentions), SWR feed per tab (`INBOX_ENDPOINTS`), empty/loading states, jump navigation, mark-read (+ `clearUnreadAnchor` sidebar sync), dismiss. |
| `InboxSourceGroup.tsx` | One collapsible channel "source": sticky header (chevron, server icon, `#`/megaphone + name + red unread badge, server-name subtitle, bell→notification-level `ContextMenu` / mark-read check / dismiss ✕) + day-separated message card. |
| `InboxMessage.tsx` | One message row — reuses `MessageContent` + the `MessageItem` reaction-toggle/`EmojiPicker` flow; hover **Jump** pill. |

Friend-request count = client filter of `RELATIONSHIP_ENDPOINTS.list`
(`status==='pending' && action_user_id !== me`); the button deep-links to
`FriendsView` via `/channels/@me?tab=pending` (FriendsView reads `?tab=` for its
initial tab). New type `InboxSource` in `lib/discord.ts`; new
`DoubleCheckIcon` in `components/icons/`.

`FriendsView`'s active tab (Online / All / Pending / Add Friend) persists across
navigation via `lib/lastFriendsTab.ts` (localStorage key `rl:last-friends-tab`,
default `online`). On mount it restores the last opened tab — so clicking the
**Friends** nav item, or being routed to `/channels/@me` after closing the
active DM, lands on where the user left off. A `?tab=pending` deep-link still
overrides the persisted value. Closing the **currently-viewed** DM (X button in
`DMSidebar`, or "Close DM" / "Leave Group" in `DmContextMenu`) routes to
`/channels/@me` instead of leaving an empty chat pane; closing a background DM
leaves the current view untouched.
## Server Settings → Invites

`components/ServerSettingsModal/sections/Invites/` — the guild-scoped Invites
panel (the **Access** nav item is `disabled`). Data via `INVITE_ENDPOINTS`
(`api/endpoints.ts`).

| Component | Role |
|---|---|
| `InvitesSection.tsx` | Controller. SWR loads `INVITE_ENDPOINTS.list(guildId)`; renders the active-links table or `InvitesEmptyState`; owns the Pause/Resume toggle (`PATCH …/invites/pause`, revalidates the guild key), revoke (`DELETE`), and a 1s tick that drives the live Expires countdown. |
| `InviteRow.tsx` | One row: `Avatar` + inviter name with `#channel_name` subtext, code (`Source Code Pro` mono), uses, `formatInviteCountdown(expires_at)` (`lib/time.ts`), Roles `—`, revoke `×`. |
| `InvitesEmptyState.tsx` | "NO INVITES YET" — reuses `common/EmptyState` with the `PaperPlaneEmptyArt` illustration (`components/icons/empty-states.tsx`). |
| `CreateInviteModal.tsx` | "Invite friends to {server}" modal. Reuses `GroupDMCreateModal.module.css` for the overlay/list shell; lists accepted friends (`RELATIONSHIP_ENDPOINTS.list` → `USER_ENDPOINTS.byIds`) with cosmetic per-friend Invite buttons; copyable `https://discord.gg/{code}` link; "Edit invite link" panel (Expire-after / Max-uses via `common/Select`) regenerates a real invite. Lands in the guild's system channel (`#general`), falling back to the first text channel. |

> This document is the FE-structure index; extend it as new views are added.
