# Permissions & Roles — Source of Truth

**This is the single source of truth for how roles & permissions behave across the whole app.** Anyone working on any section (a settings tab, a row action, the composer, the member list, a backend endpoint) consults this doc and keeps it current.

> **Upkeep (STRICTLY ENFORCED):** update this doc in the **same change** as anything that adds/changes a permission, a role behavior, a channel-overwrite rule, an enforcement guard, or a UI gating rule. It is in the CLAUDE.md doc-ownership map; a `PostToolUse` hook reminds you when `permission_service.py` / `models/rbac.py` / `deps.py` / `channel_permissions.py` / `usePermissions.ts` change.

Related: [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) (rbac tables), [API.md](API.md) (endpoints), [BACKEND_STRUCTURE.md](BACKEND_STRUCTURE.md) (service/router/deps), [COMMON_COMPONENTS.md](COMMON_COMPONENTS.md) (`RolePill`).

## Deployment context (why enforcement is real)

This is a single-user, no-auth instance — the active user is `settings.current_user_id` ([config.py](../backend/app/config.py)). **But the RL harness places that user at different permission levels in different servers** — owner/admin in some, plain member in others, custom in others. So permissions are **computed and enforced for real**: an endpoint returns **403** when the current user lacks the required permission (owner and `administrator` bypass), and the UI hides/disables controls the user can't use. The user is the owner only of the servers whose `owner_id` matches them.

---

## 1. Permission catalog (the 50 flags)

Stored in the `permissions` table (seeded once by migration `0002_seed_lookups`; `label` / `elevated` / `moderator` added by `0016_permission_labels_badges`). Bit positions are our own **contiguous 0–49** scheme (not Discord's sparse hex). A role's grants are the decimal-string bitfield `roles.permissions_bits`; a channel overwrite's are `allow_bits` / `deny_bits`.

Each row also carries `label` (Discord's official display name, e.g. "Kick, Approve, and Reject Members"), `elevated` (0/1 — dangerous, "shield"-badged perms: manage_channels/roles/server, kick/ban/timeout, manage_messages/threads, administrator), and `moderator` (0/1 — mod-tier perms: create/manage_expressions, manage_webhooks, mention_everyone, create/manage_events). These surface as badges on the Mod View → **All Granted Permissions** page.

**Scope** legend: **S** = server-wide only (managerial — cannot be set as a channel overwrite); **C** = channel-applicable (can appear in a channel overwrite); **C(text)/C(voice)/C(stage)** = only meaningful on that channel type. **Default** = on for `@everyone` at guild creation (the 27-flag set from the reference `component (23).toon`).

| key | bit | category | scope | default @everyone | gates (UI → backend) |
|---|---|---|---|---|---|
| `view_channels` | 0 | general | C | ✅ | see a channel · base of channel resolution |
| `manage_channels` | 1 | general | S+C | — | channel gear/create/edit/delete · `manage_channels` guards |
| `manage_roles` | 2 | general | S+C | — | Roles/Access tab, role CRUD/reorder, add-role "+", channel Permissions tab + overwrite CRUD |
| `create_expressions` | 3 | general | S | ✅ | create emoji/sticker (self-made) |
| `manage_expressions` | 4 | general | S | — | Emoji/Stickers tabs · emoji/sticker CRUD |
| `view_audit_log` | 5 | general | S | — | Audit Log tab · audit-log endpoint |
| `manage_webhooks` | 6 | general | S+C | — | webhook management |
| `manage_server` | 7 | general | S | — | Server Profile/Engagement/Invites/AutoMod/Safety tabs · `PATCH /guilds/{id}` · `PATCH /guilds/{id}/invites/pause` (Pause Invites) |
| `create_invite` | 8 | membership | C | ✅ | Invite buttons · `POST …/invites` |
| `change_nickname` | 9 | membership | S | ✅ | edit **own** nickname |
| `manage_nicknames` | 10 | membership | S | — | edit **others'** nicknames |
| `kick_members` | 11 | membership | S | — | Members tab, Kick action, Prune · `DELETE …/members/{uid}` |
| `ban_members` | 12 | membership | S | — | Bans tab, Ban action · `PUT/DELETE …/bans` |
| `timeout_members` | 13 | membership | S | — | Timeout action · `communication_disabled_until` PATCH |
| `send_messages` | 14 | text | C(text) | ✅ | composer enabled · `POST …/messages` |
| `send_messages_in_threads` | 15 | text | C(text) | ✅ | post in threads |
| `create_public_threads` | 16 | text | C(text) | ✅ | create public thread |
| `create_private_threads` | 17 | text | C(text) | ✅ | create private thread |
| `embed_links` | 18 | text | C(text) | ✅ | link embeds render |
| `attach_files` | 19 | text | C(text) | ✅ | upload attachments |
| `add_reactions` | 20 | text | C(text) | ✅ | add a new reaction |
| `use_external_emoji` | 21 | text | C(text) | ✅ | use other servers' emoji |
| `use_external_stickers` | 22 | text | C(text) | ✅ | use other servers' stickers |
| `mention_everyone` | 23 | text | C(text) | ✅ | ping `@everyone`/`@here`/any role |
| `manage_messages` | 24 | text | C(text) | — | delete others' messages, pin |
| `pin_messages` | 25 | text | C(text) | — | pin/unpin |
| `bypass_slowmode` | 26 | text | C(text) | — | ignore slowmode |
| `manage_threads` | 27 | text | C(text) | — | manage/archive threads |
| `read_message_history` | 28 | text | C(text) | ✅ | see past messages |
| `send_tts_messages` | 29 | text | C(text) | — | `/tts` |
| `send_voice_messages` | 30 | text | C(text) | ✅ | voice messages |
| `create_polls` | 31 | text | C(text) | ✅ | create a poll |
| `connect` | 32 | voice | C(voice) | ✅ | join voice · base of voice resolution |
| `speak` | 33 | voice | C(voice) | ✅ | transmit audio |
| `video` | 34 | voice | C(voice) | ✅ | camera |
| `use_soundboard` | 35 | voice | C(voice) | — | soundboard |
| `use_external_sounds` | 36 | voice | C(voice) | ✅ | other servers' sounds |
| `use_voice_activity` | 37 | voice | C(voice) | ✅ | voice-activity (vs push-to-talk) |
| `priority_speaker` | 38 | voice | C(voice) | — | priority speaker |
| `mute_members` | 39 | voice | C(voice) | — | server-mute others |
| `deafen_members` | 40 | voice | C(voice) | — | server-deafen others |
| `move_members` | 41 | voice | C(voice) | — | move between voice channels |
| `set_voice_channel_status` | 42 | voice | C(voice) | ✅ | set voice status |
| `use_application_commands` | 43 | apps | C | ✅ | slash commands |
| `use_activities` | 44 | apps | C(voice) | ✅ | activities |
| `use_external_apps` | 45 | apps | C | ✅ | user-installed apps |
| `create_events` | 46 | events | S | ✅ | create scheduled events |
| `manage_events` | 47 | events | S | — | edit/cancel events |
| `administrator` | 48 | advanced | S | — | **bypass all checks + all channel overwrites** |
| `request_to_speak` | 49 | stage | C(stage) | — | request to speak on stage |

**Default `@everyone` bitset** = the 27 ✅ rows: bits `0,3,8,9,14,15,16,17,18,19,20,21,22,23,28,30,31,32,33,34,36,37,42,43,44,45,46`. Seeded by `create_guild` (constant `DEFAULT_EVERYONE_PERMISSIONS` in `permission_service`).

---

## 2. Role semantics

- **`position`** — integer; **higher = more authority**. `@everyone` is `is_default=1`, pinned at position `0`. Hierarchy is edited by drag-reordering in Server Settings → Roles.
- **`permissions_bits`** — decimal-string bitfield; the **source of truth** for a role's grants. (The `role_permissions` join table exists but is **vestigial / unused** — do not write to it.)
- **`hoist`** — when set, members whose highest role is this role render in a **separate, labeled section** at the top of the member list (in hierarchy order).
- **`mentionable`** — when set, *anyone* may `@`-mention the role; otherwise only those with `mention_everyone`/`administrator`.
- **`color`** — a member's name renders in the color of their **highest-position role with a non-zero color** (`color=0` → inherit default text color).
- **`is_default`** — the `@everyone` role; cannot be deleted; provides the baseline permission set for every member.

---

## 3. Permission resolution

### 3.1 Base (server-level) permissions — `compute_base_permissions`

1. If user is the guild **owner** → **all** permissions.
2. `perms = @everyone.permissions_bits`, then **`OR` in every assigned role's `permissions_bits`**.
   - **This is the rule the product cares about:** a member HAS a permission if **any** of their roles grants it. The role level is **grant-only — there is no role-level deny.** A higher role that simply doesn't grant `X` does **not** remove `X` granted by a lower role. (The only place a "deny" exists is a *channel overwrite* — §3.2.)
3. If `perms` contains `administrator` → **all** permissions.

### 3.2 Channel-level permissions — `compute_channel_permissions`

Start from base (§3.1). If owner or `administrator` → **all** permissions (admins/owner **ignore channel overwrites entirely**). Otherwise apply overwrites from `channel_permission_overwrites` **in this exact order** (deny before allow at each step):
1. **`@everyone` overwrite:** `perms = (perms & ~deny) | allow`.
2. **Role overwrites** for every role the member has: accumulate `role_deny |= deny`, `role_allow |= allow` across them, then `perms = (perms & ~role_deny) | role_allow`.
3. **Member-specific overwrite:** `perms = (perms & ~deny) | allow`.

Precedence (high→low): member overwrite > role overwrite > `@everyone` overwrite > base role grants. Explicit allow beats explicit deny beats inherited.

### 3.3 Implicit denials (after overwrites)

- No `view_channels` → effective permissions are **`0`** (the channel is invisible).
- No `send_messages` → also strip `send_tts_messages`, `mention_everyone`, `embed_links`, `attach_files`, `send_voice_messages`.
- No `connect` → also strip `speak`, `mute_members`, `deafen_members`, `move_members`, `priority_speaker`, `use_soundboard`, `use_voice_activity`, `video`, `set_voice_channel_status`.

### 3.4 Timeout

If `server_members.communication_disabled_until` is in the future and the member is **not** owner/admin, effective permissions are clamped to `view_channels | read_message_history` (they can read but not act). Compare with `datetime.utcnow()` (frozen-clock-safe).

### 3.5 Server-wide vs channel-tied (the channel-scoped subset)

A permission can be set as a channel (or category) overwrite **only if it is channel-applicable**. The authoritative allow-list is `permission_service.CHANNEL_SCOPED_KEYS` (exposed as the `channel_scoped_mask(db)` bitmask). It is exactly the **C** and **S+C** keys from §1:

- **general (S+C):** `view_channels`, `manage_channels`, `manage_roles`, `manage_webhooks` — yes, these three "Manage" perms **are** channel-overridable (Discord's per-channel "Manage Channel / Manage Permissions / Manage Webhooks").
- **membership (C):** `create_invite`.
- **all text / voice / stage / apps keys** (send/embed/attach/react/threads/manage_messages/pin/slowmode/connect/speak/video/soundboard/mute/deafen/move/priority/request_to_speak/use_application_commands/…).

**Server-only (S — never a valid overwrite, rejected 422):** `kick_members`, `ban_members`, `timeout_members`, `manage_server`, `manage_nicknames`, `manage_expressions`, `create_expressions`, `change_nickname`, `view_audit_log`, `manage_events`, `create_events`, `administrator`.

Both the channel overwrite PUT (`upsert_channel_overwrite`) and the category overwrite PUT (`upsert_category_overwrite`) reject any body where `(allow | deny) & ~channel_scoped_mask` with **422 — "Permission is not valid as a channel overwrite (server-only)."** This is checked **before** the privilege guard, so it fires even for owner/admin.

### 3.6 Categories & channel↔category permission sync (copy-based)

Categories have their own overwrite table, `category_permission_overwrites` (mirrors `channel_permission_overwrites`, keyed by `category_id`). Channel↔category permission sync is **copy-based** (Discord-style), with **no runtime category layering** — `compute_channel_permissions` only ever reads the channel's own overwrites:

- **On channel creation** under a category, the category's overwrites are **copied** onto the new channel (it starts "synced").
- **Editing** a channel's own overwrites makes it **diverge** — the FE compares the channel's saved overwrites against the category's (an order-independent signature) and shows a *"Permissions not synced with category: **{name}**"* banner with **Sync Now**.
- **`POST /api/channels/{id}/permissions/sync`** replaces the channel's overwrites with a fresh copy of the category's (404 if the channel isn't in a category; guard `manage_roles`). Idempotent.

Because sync is a copy, a category-level change does **not** retroactively flow into already-created channels until each is re-synced — matching Discord.

### 3.7 Channel-scoped member list (who appears in the member panel)

The right-side member panel is **scoped to the channel being viewed**: a member appears **only if** their effective permissions for that channel include `view_channels` (§3.3). This keeps the roster of a private channel from leaking — a member without view access is not shown while you're in that channel.

- **Backend:** `permission_service.members_who_can_view(db, guild_id, channel_id, user_ids)` returns the visible subset. `GET /api/guilds/{id}/members?channel_id=…` filters its page through it. The filter is **server-side** (never returns hidden members to the client).
- **`@everyone` is always the base.** Visibility uses the same resolution as §3.1–3.3: `base = @everyone bits OR'd with the member's role bits`, then the §3.2 overwrite precedence (via the shared `_apply_overwrites`), then the `view_channels` implicit-deny check. So a member-specific or role allow that overrides an `@everyone` view-deny correctly makes that member **visible**.
- **Owner / `administrator` are always visible** (they bypass overwrites, §3.2).
- **Threads** resolve against the parent channel's overwrites when the thread has none of its own (same fallback as §3.2).
- **No category layering** — like `compute_channel_permissions`, the filter reads only the channel's own overwrites (category sync is copy-based, §3.6). The timeout clamp (§3.4) is irrelevant here because it never strips `view_channels`.
- **Batched:** a constant number of queries regardless of member count (no per-member `compute_channel_permissions`). The precedence is shared with `compute_channel_permissions` via `_apply_overwrites` so the two can never disagree.
- **Caveat:** filtering happens **after** the `limit`/cursor, so a scoped page may return fewer than `limit` rows. Fine for the small seeded guild; a >100-member private channel would under-count a page.

---

## 4. Hierarchy (`can_manage_target`)

- The **owner** can manage everyone, **including themselves** (the `actor_id == owner_id` short-circuit returns `True` before the target check — so the owner may edit their own roles / nickname). The owner is **unmanageable by anyone else** (no non-owner can kick/ban/role-edit the owner). In the Members 3-dot menu this means the owner sees **Roles** + **Change Nickname** on their own row; self-destructive actions (Kick/Ban/Timeout/Transfer) are still hidden on one's own row.
- Otherwise an actor may act on a target only if the actor's **highest role position is strictly greater** than the target's highest. Equal-highest cannot manage.
- An actor **cannot grant a permission they don't themselves hold**, and cannot edit/move a role at or above their own highest position.
- In the single-user instance, these checks still run for the current user against the target — they pass trivially only when the current user is the owner/admin of that server.

---

## 5. Mentions

Wire format: `<@&roleId>` (role), `<@userId>` (user), `@everyone`, `@here`.
- **`@everyone`** = every member of the server (also the conceptual baseline = the default-permission role). **`@here`** = currently-online members. Both require channel `mention_everyone` to actually ping.
- A **role** may be pinged if `mentionable=1` **or** the sender has `mention_everyone`/`administrator`. Otherwise the send still succeeds but the role mention is **stripped** (no ping rows written).
- A member's **name color** in chat follows §2 (highest non-zero-color role).

---

## 6. Gating matrix (UI element → permission → behavior)

`hide` = not rendered; `disable` = greyed + Tooltip explaining why. Owner/`administrator` see everything. Hierarchy-marked actions also require out-ranking the target.

| Surface | Element | Permission | Behavior |
|---|---|---|---|
| Server Settings nav | Roles | `manage_roles` | hide |
| | Access | — | **disabled** (`disabled: true`, "Coming soon" — not yet implemented) |
| | Bans | `ban_members` | hide |
| | Audit Log | `view_audit_log` | hide |
| | Members | any of kick/ban/manage_nicknames/manage_roles | hide |
| | Emoji, Stickers | `manage_expressions` | hide |
| | Server Profile, Engagement, Invites, AutoMod, Safety | `manage_server` | hide |
| | Delete Server | **owner only** | hide |
| Server dropdown (`ServerActionsMenu`) | Create Channel / Create Category | `manage_channels` | hide item |
| | Invite to Server | `create_invite` | hide item |
| | Active Threads (opens the **All Active Threads** modal) | `manage_threads` (owner/admin pass) | hide item |
| | Server Settings | any settings perm (`manage_server`/`manage_roles`/`kick_members`/`ban_members`/`manage_expressions`/`view_audit_log`) or owner | hide item |
| Guild context menu (`GuildContextMenu`, opened by right-clicking the server-rail icon **or** the channel-sidebar server header) | Server Settings › submenu | per-section `NAV_PERMS` (exported from `ServerSettingsModal`) via `useGuildPermissions` | hide each section the role can't open; hide the whole row if none |
| User context menu (`UserContextMenu`, chat-author **or** member-list right-click) | Roles ▸ | `manage_roles` (+ in a server) | hide item |
| | Open in Mod View | any moderation perm (`kick_members`/`ban_members`/`timeout_members`/`manage_messages`); owner/admin pass | hide item — fires `discord:open-mod-view`, opening Server Settings → Members deep-linked to the member's Mod View panel |
| Members row (3-dot menu) | Profile / Message / Ignore / Block | — | always shown (Message/Ignore/Block hidden on your own row) |
| | Change Nickname | `manage_nicknames` (self → `change_nickname`) + hierarchy | hide item |
| | Roles ▸ (submenu) / Edit Roles ("+") | `manage_roles` + hierarchy | hide item / control |
| | Open in Mod View | any moderation perm | hide item (opens the Mod View panel) |
| | Kick / Ban / Timeout ▸ | `kick_members` / `ban_members` / `timeout_members` + hierarchy | hide item |
| | Transfer Ownership | **owner only** (never on self) | hide item |
| | Prune | `kick_members` | hide button |
| Mod View panel | action icons (Message / Kick / Ban / Timeout / Copy ID) | per-action (kick/ban/timeout need the perm + hierarchy, never self; Message hidden on self; **Copy ID disabled** per spec) | disable (greyed) when not permitted |
| | Roles "+" | `manage_roles` + hierarchy | hide control |
| | Mod Permissions | — | row shows "ALL (N)" for owner/admin else the count; opens the **All Granted Permissions** page (search + per-perm category / Elevated / Moderator badge / granting-role pills / "Server Owner") |
| Channel (sidebar/modal) | Edit Channel gear, Delete Channel | `manage_channels` | gear disable / delete hide |
| | Permissions tab | channel `manage_roles` | hide tab |
| | Invite to Channel/Server | `create_invite` | disable |
| | Create Channel / Category | `manage_channels` | hide item |
| Composer | type / send | channel `send_messages` (and not timed-out) | disable + tooltip |
| Message | Delete (others') | channel `manage_messages` | hide item |
| | Pin / Unpin | channel `pin_messages` | hide item |
| | Delete/Edit (own) | always | shown |

### 6.1 Private channels

A **private channel** is a regular channel that denies `view_channels` to the
guild's `@everyone` role (and allows it back for selected roles/members). The
create flow (`CreateChannelModal`) sends the overwrites in the create body:

- `@everyone` (the `is_default` role) → `deny = (1 << view_channels.bit_position)`.
- Each picked role/member → `allow = (1 << view_channels.bit_position)`.

> ⚠️ Our seeded catalog puts `view_channels` at **bit 0** (mask `1`), **not**
> Discord's `1024`. The client reads the bit from the live permission catalog
> (`GET /guilds/{id}/permissions`) — never hardcode the mask.

`ChannelResponse` exposes a computed `is_private` flag (true ⇔ `@everyone` is
denied `view_channels`). The sidebar / channel header render a lock-badged icon
(`ChannelLockBadgeIcon`) and `MessageList` shows "…the #x **private** channel"
when `is_private` is set. Resolution itself is unchanged — §3.3 already returns
`0` (channel invisible) for a member without `view_channels`. The member panel
also hides those members while the channel is open (§3.7).

### 6.2 Private threads

`POST /channels/{id}/threads` with `is_private=true` creates a `private_thread`
(vs the default `public_thread`). It is gated on **`create_private_threads`**
(separate from `create_public_threads`; owner/admin bypass). Unlike a public
thread it is **not** surfaced in the parent feed, so no `thread_starter` system
message is posted. `ThreadSummary` carries `is_private` + `invitable`; the
sidebar thread row, the thread-view breadcrumb, `ThreadPanel` header, and
`ThreadIntro` ("@mention users to add them to this private thread.") render the
lock badge from it. Thread permission resolution is unchanged — a thread without
its own overwrites inherits the parent channel's (§3.2).

---

## 7. Enforcement contract

- **403** — authenticated member lacks the required permission (owner/`administrator` bypass).
- **404** — the guild/channel/role/member doesn't exist; checked **before** the 403 (don't leak existence; don't 403 a non-existent resource).
- **422** — invalid permission bits (out of the 0–49 range, or the same bit in both allow & deny on an overwrite).
- **Effective-permission endpoints** (feed the FE + an external grader):
  - `GET /api/guilds/{id}/members/{user_id|@me}/permissions`
  - `GET /api/channels/{id}/permissions/{user_id|@me}`
  - Response: `{ bits: "<decimal string>", permissions: ["key", …], is_owner: bool, is_admin: bool }`.
- **Channel-overwrite CRUD:** `GET/PUT/DELETE /api/channels/{id}/permissions[/{overwrite_id}]` (Discord-shaped: `overwrite_id` is the target role/user id, `type` ∈ `role|member`).
- **Role reorder:** `PATCH /api/guilds/{id}/roles` with `[{role_id, position}]` (`@everyone` pinned at 0).
- Bits are always **decimal strings** on the wire (FE parses with `BigInt`).

---

## 8. RL provisioning (varied permission levels)

The harness sets the current user's capabilities per server with the existing API surface:
- **Owner server:** the user is the guild `owner_id` → bypasses all checks.
- **Admin server:** create a role with `administrator` (bit 48) and assign it via `PUT /api/guilds/{id}/members/{uid}/roles/{rid}`.
- **Custom server:** create role(s) with a specific `permissions_bits` and assign them.
- **Plain-member server:** assign no privileged role; the user inherits only `@everyone` (now the realistic default set from §1).

An idempotent `ensure_role(db, guild, name, *, permissions_bits, position, …)` helper (in `permission_service`) makes provisioning re-runnable without tripping `UNIQUE(server_id, name)`.
