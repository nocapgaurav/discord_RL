# Common Components

Shared, prop-driven UI atoms under [`frontend/components/common/`](../frontend/components/common/). Reuse and extend these (add a prop) rather than forking — see CLAUDE.md › *Reuse-First Workflow*.

| Component | Path | Purpose |
|---|---|---|
| `Avatar` | `components/common/Avatar/` | Discord user avatar — renders the uploaded picture, or falls back to Discord's default avatar when none exists or the image fails to load. |
| `SettingsModalShell` | `components/common/SettingsModalShell/` | Shared chrome for the settings surfaces — full-viewport overlay, Escape-to-close, the circular close button + "ESC" hint, and the scrollable content region. `variant` switches between the centred 940px card and the edge-to-edge full-screen layout. |
| `GuildIcon` | `components/common/GuildIcon/` | A guild's uploaded icon with the Discord acronym fallback when the icon is missing **or the image fails to load (404/broken)**. The single source of truth for guild-icon rendering — every surface must use it. |
| `ServerPreviewCard` | `components/common/ServerPreviewCard/` | Discord's server-profile preview card chrome (gradient banner + overlapping 64px icon box + name + `meta` slot). Shared by the live Server-Profile preview and the Private-Profile sample card. |
| `SaveChangesBar` | `components/common/SaveChangesBar/` | Floating "Careful — you have unsaved changes!" bar with Reset + Save Changes, pinned to the bottom of the nearest positioned ancestor (the settings content region). |
| `Button` | `components/common/Button/` | Filled settings/action button with `primary` (blurple) / `secondary` (grey) / `danger` (grey + red text) / `positive` (green) variants. Label via `children`; native button props pass through. |
| `ForumTagChip` | `components/common/ForumTagChip/` | Discord forum tag pill — emoji + label inside a rounded surface. `variant="applied"` (default) is the dim chip rendered on post cards; `variant="picker"` is the tappable variant used by the New-Post tag selector. Pass `onClick` to make it interactive. |
| `SearchInput` | `components/common/SearchInput/` | 40 px pill search input with leading magnifier glyph + transparent text input, matching Discord's settings-search pattern. Controlled `value` + `onChange`, optional `onSubmit` (fires on Enter), `placeholder`, `ariaLabel`. Upstream candidate to `rl_components`. |
| `EmptyState` | `components/common/EmptyState/` | Centred empty-state shell — illustration slot above an uppercase title and an optional one-line body. Reused for "no bans", "no search results", and future settings lists. Upstream candidate to `rl_components`. |
| `RolePill` | `components/common/RolePill/` | Discord role chip — coloured dot + role name, optionally removable (trailing ×). Used by the Members table ROLES column and the add-role popover. Upstream candidate to `rl_components`. |

---

## `Button`

One styled atom for filled action buttons so the blurple / grey / red / green variants never fork. Extends `React.ButtonHTMLAttributes` (so `onClick`, `disabled`, `type`, `aria-*` … pass straight through); the label is `children`.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `"primary" \| "secondary" \| "danger" \| "positive"` | `"primary"` | `primary` blurple; `secondary` grey; `danger` grey + red text (destructive secondary, e.g. "Remove Icon"); `positive` green. |
| `className` | `string` | — | Extra class merged onto the root. |
| …native | `ButtonHTMLAttributes` | — | `onClick`, `disabled`, `type` (defaults `"button"`), etc. |

### Consumers
- `components/ServerSettingsModal/ServerProfileSection.tsx` ("Change Server Icon" = `primary`, "Remove Icon" = `danger`)

> Candidate to upstream into `rl_components`. `SaveChangesBar`'s green Save / link Reset could later adopt `positive` / a future `link` variant.

---

## `ServerPreviewCard`

Renders the server-profile preview card chrome so the live preview and the Private-Profile sample never fork. The consumer supplies the banner gradient, the icon node (a `GuildIcon`, a "?" glyph, …), the name, and a `meta` slot for whatever sits under the name (online/members stats, "Est." date, description — or a single line).

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `bannerGradient` | `string` | — | CSS `background-image` for the 120px banner (e.g. a `radial-gradient`). |
| `icon` | `ReactNode` | — | Rendered inside the 64px overlapping icon box. |
| `name` | `string` | — | Shown under the icon (`h3`, 20/500). |
| `meta` | `ReactNode` | — | Slot under the name (stats / est / description). |
| `className` | `string` | — | Extra class on the card root. |

### Consumers
- `components/ServerSettingsModal/ServerProfileSection.tsx` (live preview + Private-Profile sample card)

---

## `SaveChangesBar`

The settings "unsaved changes" bar. Renders an absolutely-positioned bar pinned to the bottom of the nearest positioned ancestor (so it floats over the content region, never the sidebar), centred with a 700px max width. Styled per Discord: `#383a40` bar, blurple-soft Reset text button, green (`--button-positive`) Save Changes button.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `message` | `string` | `"Careful — you have unsaved changes!"` | Left-hand text. |
| `onReset` | `() => void` | — | Reset handler. |
| `onSave` | `() => void` | — | Save handler. |
| `saving` | `boolean` | `false` | Disables Save and shows "Saving…". |
| `saveLabel` | `string` | `"Save Changes"` | Save button label. |

The consumer renders it conditionally (when the form is dirty) inside a `position: relative` content area.

### Consumers
- `components/ServerSettingsModal/ServerProfileSection.tsx`

---

## `ChannelSelect`

Server-channels dropdown — thin wrapper around `Select` that loads channels for a given `serverId` via SWR, filters them by kind (`text` / `voice` / `both`), and renders Discord-style rows with the matching channel icon (`#` for text, speaker for voice). The trailing pill is the channel name in uppercase. Always prepends a "(none)" sentinel option unless `noneLabel` is `null`.

If `defaultChannelName` is provided, the first time channels load the matching channel is auto-selected; later refetches do not re-stomp the value, so a user pick is preserved.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `serverId` | `number` | — | Guild whose channels to list. |
| `value` | `string` | — | Currently-selected option value (channel id stringified, or `noneValue`). |
| `onChange` | `(next: string) => void` | — | Receives the new value when the user picks a row. |
| `filter` | `"text" \| "voice" \| "both"` | — | Which channels to list. |
| `noneLabel` | `string \| null` | `"None"` | Label for the leading "(none)" sentinel row. Pass `null` to omit it. |
| `noneValue` | `string` | `"none"` | Sentinel value for the "(none)" row. |
| `ariaLabel` | `string` | — | Accessible label for the trigger button. |
| `defaultChannelName` | `string` | — | Auto-select the first channel matching this name (case-insensitive) on initial load. |
| `disabled` | `boolean` | `false` | Render disabled. |

### Consumers

- `components/ServerSettingsModal/EngagementSection.tsx` (System Messages Channel — `filter="text"`; Inactive Channel — `filter="voice"`)

---

## `Radio`

Discord-style circular radio indicator — visual only. 20×20 outer ring, 1.5px gray border when off. When checked, the ring fills brand-blue and an 8×8 white centre dot is shown. Pair with a `<label>` + hidden `<input type="radio">` so keyboard / a11y semantics are preserved.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `checked` | `boolean` | — | Whether the option is currently selected. |
| `className` | `string` | — | Optional class on the outer circle for size / margin tweaks. |

### Consumers

- `components/ServerSettingsModal/EngagementSection.tsx` (Default Notification Settings)
- `components/UserSettingsModal/sections/ContentSocialContent.tsx` (DM spam filter)
- `components/UserSettingsModal/sections/AppearanceContent.tsx` (DM search scope)
- `components/CreateChannelModal/CreateChannelModal.tsx` (Channel Type picker)

---

## `Select`

Discord-style combobox **trigger** — a bordered, rounded, 40px-tall button that shows the current value with an optional leading icon and an optional small uppercase trailing caption (e.g. parent category name). Visual chrome only: the dropdown menu itself is the caller's responsibility (use `onClick` to open one). Rendering as a static value chip is also fine — omit `onClick` and the button stays inert.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `value` | `string` | — | Main displayed value (channel name, timeout label, etc). |
| `icon` | `React.ReactNode` | — | Optional leading icon (e.g. `<HashtagIcon />`, `<VolumeIcon />`). |
| `caption` | `string` | — | Optional small uppercase trailing label — e.g. parent category "GENERAL". |
| `ariaLabel` | `string` | — | Accessible label for the trigger button. |
| `onClick` | `() => void` | — | Open the menu. Omit for static / placeholder use. |
| `disabled` | `boolean` | `false` | When true, the trigger renders dimmed and is not clickable. |
| `className` | `string` | — | Override the full-width default; pass a fixed CSS width when needed. |

### Consumers

- `components/ServerSettingsModal/EngagementSection.tsx` (System Messages Channel, Inactive Channel, Inactive Timeout)
- `components/ServerSettingsModal/sections/Members/MembersSection.tsx` (members-per-page selector) + `PruneDialog.tsx` (inactivity period)

---

## `GuildIcon`

Renders a guild's uploaded icon via `next/image`, and falls back to the server **acronym** (`lib/serverIcon.ts` → `serverAcronym`) when `iconUrl` is falsy **or the image errors**. This is the canonical guild-icon renderer — the server rail, the settings preview, and any future guild list must use it so the broken-image → acronym fallback behaves identically everywhere. The consumer's container supplies the box (size, background, border-radius); `GuildIcon` only renders the image or the acronym and scales the acronym font relative to a 48px box.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `name` | `string` | — | Display name — drives the acronym fallback and the image `alt`. |
| `iconUrl` | `string \| null \| undefined` | — | Uploaded icon URL. Falsy or load-error → acronym. |
| `size` | `number` | `48` | Box size in px; the acronym font scales relative to 48px. |
| `className` | `string` | — | Extra class on the rendered `<Image>` (object-fit / radius). |

### Consumers

- `components/ServerRail/ServerRail.tsx` (48px, server rail)
- `components/ServerSettingsModal/ServerProfileSection.tsx` (64px, Server Profile preview card)

---

## `SettingsModalShell`

Wraps the parts that the **User Settings** and **Server Settings** surfaces share: the fixed full-viewport overlay, the `Escape`-to-close key listener, the circular close button with its "ESC" hint, and the right-hand scroll container. The left nav and the content body are passed as slots so each surface keeps its own layout and **type scale** (User Settings uses a 14px nav scale, Server Settings 16px — a real visual difference, so the nav-item styling stays in each modal's own module, not here).

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `isOpen` | `boolean` | — | When false the component renders `null` (and the Escape listener is detached). |
| `onClose` | `() => void` | — | Fired by the close button and the `Escape` key. |
| `ariaLabel` | `string` | — | `aria-label` for the dialog (e.g. `"Server Settings"`). |
| `sidebar` | `ReactNode` | — | Left navigation region (each modal supplies its own styled nav). |
| `children` | `ReactNode` | — | Right-hand content; the shell wraps it in the scroll container. |
| `variant` | `"floating" \| "fullscreen"` | `"floating"` | `floating` = centred 940px card (User Settings); `fullscreen` = edge-to-edge overlay (Server Settings). Controls overlay padding, the card vs full-bleed wrapper, close-button placement, and content padding. |

### Consumers

- `components/UserSettingsModal/UserSettingsModal.tsx` (`variant="floating"`)
- `components/ServerSettingsModal/ServerSettingsModal.tsx` (`variant="fullscreen"`)

---

## `Avatar`

Renders a circular user avatar. When `src` is `null`/`undefined`, **or when the image errors (404/broken)**, it shows Discord's **default avatar**: the white Discord/Clyde glyph centered on a per-user background color (never a broken-image icon, never initials).

The default background color is deterministic per user via [`lib/defaultAvatar.ts`](../frontend/lib/defaultAvatar.ts) → `defaultAvatarColor(seed)`. Discord's web client keys this off the account (`discriminator % 5` on legacy accounts, `(user_id >> 22) % 6` on new ones); because our backend issues small sequential `user_id`s we key off `user_id % palette.length` so the color still varies per user. Palette = Discord's canonical defaults (blurple `#5865F2`, grey `#747F8D`, green `#3BA55C`, yellow `#FAA81A`, red `#ED4245`).

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `src` | `string \| null \| undefined` | — | Uploaded avatar URL. Falsy → default avatar. |
| `alt` | `string` | — | Accessible label (usually the display name). |
| `size` | `number` | `32` | Rendered width/height in px. The glyph scales to ~60% of `size`. |
| `seed` | `number \| string` | — | Stable per-user key for the default color (pass `user_id`). |
| `className` | `string` | — | Extra class on the root (e.g. for positioning). |

### Consumers

- `components/UserPanel/UserPanel.tsx` (32px, sidebar user panel)
- `components/UserSettingsModal/UserSettingsModal.tsx` (40px, settings nav header)

---

## `ConfirmDialog`

Portal-rendered confirmation modal for "are you sure?" flows. Renders a centered card with a left-aligned title, a body, and a `Cancel` / `Confirm` footer. ESC or backdrop click invokes `onCancel`. The confirm button supports two intents: `primary` (blurple, default) and `danger` (red, for destructive actions).

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `open` | `boolean` | — | Visibility flag. When `false`, returns `null` (no portal mount). |
| `title` | `string` | — | Heading text (rendered as `<h2>`). |
| `body` | `React.ReactNode` | — | Body content — string or JSX. |
| `cancelLabel` | `string` | `"Cancel"` | Secondary button label. |
| `confirmLabel` | `string` | `"Confirm"` | Primary button label. |
| `intent` | `"primary" \| "danger"` | `"primary"` | Confirm button color. |
| `onConfirm` | `() => void` | — | Fired when the confirm button is pressed. |
| `onCancel` | `() => void` | — | Fired on ESC, backdrop click, X close, or Cancel button. |

### Consumers

- `views/FriendsView/FriendsView.tsx` — Accept friend request confirmation.
- `components/ServerSettingsModal/sections/Members/MembersSection.tsx` — kick confirmation + edit-nickname dialog.
- `components/ServerSettingsModal/sections/Roles/RoleEditor.tsx` — delete-role confirmation (`intent="danger"`).

---

## `SearchInput`

Pill search input matching Discord's 40 px settings-search pattern (leading magnifier glyph + transparent input). Layout / colors come from the shared CSS tokens declared in `globals.css` (`--bg-search-input`, `--input-border`, `--input-placeholder`, `--interactive-normal`) so any future bg / border tweak lands everywhere this atom is used.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `value` | `string` | — | Controlled input value. |
| `onChange` | `(next: string) => void` | — | Fired on every keystroke. |
| `onSubmit` | `() => void` | — | Fires on Enter — wire to the same handler as a sibling Search button. |
| `placeholder` | `string` | — | Placeholder copy; also used as `aria-label` fallback. |
| `ariaLabel` | `string` | `placeholder` | Override accessible name when the placeholder is too long for screen readers. |
| `autoFocus` | `boolean` | — | Native input `autoFocus`. |
| `className` | `string` | — | Extra class on the pill wrapper. |

### Consumers

- `components/ServerSettingsModal/sections/Bans/BansSection.tsx` — Server Settings → Bans search row.
- `components/ServerSettingsModal/sections/Members/MembersToolbar.tsx` — "Search by username or id" row.
- `components/ServerSettingsModal/sections/Roles/RolePermissionsTab.tsx` — "Search Permissions" filter.

---

## `EmptyState`

Centred empty-state shell — illustration slot, uppercase title, optional body. Use whenever a list / table / scrollable surface needs to communicate "nothing here yet" (e.g. Server Settings → Bans NO BANS, future search-no-match states).

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `illustration` | `React.ReactNode` | — | Optional illustration above the title — usually an icon component rendered at ~160 px. |
| `title` | `string` | — | Uppercase-styled heading directly under the illustration. |
| `body` | `React.ReactNode` | — | Optional one- or two-line description below the title. |
| `className` | `string` | — | Extra class on the outer wrapper. |

### Consumers

- `components/ServerSettingsModal/sections/Bans/BansEmptyState.tsx` — NO BANS state with the `BanHammerEmptyArt` icon.
- `components/ServerSettingsModal/sections/Members/MembersEmptyState.tsx` — "no members" / "no search results" states.
- `components/ServerSettingsModal/sections/Roles/RolesEmptyState.tsx` — "select a role" right-pane placeholder.

---

## `Tooltip`

Portal-based tooltip that renders into `document.body`, so it escapes any `overflow: hidden` / `overflow: auto` ancestor (which would otherwise clip a CSS `data-tooltip` pseudo-element). Wraps a single trigger element, attaches hover + focus listeners, and positions itself in fixed coordinates relative to the trigger's bounding rect.

Two viewport-safety behaviors run on every open:

- **Auto-flip** between `top` and `bottom` if the requested side would clip the viewport edge — arrow direction follows.
- **Horizontal clamp** keeps the body inside the viewport; the arrow shifts by the clamp delta so it still points at the trigger's center.

The tooltip closes automatically on `window` blur / tab visibility change so a tooltip that was open when the user alt-tabbed away doesn't stay stuck on return.

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | — | Tooltip text. The trigger's `aria-label` is preserved separately by the caller. |
| `sublabel` | `string` | — | Optional dimmed second line under `label` (e.g. `"Muted"` on a muted server's rail tooltip). When present the body left-aligns so the two lines stack flush. |
| `position` | `"top" \| "bottom"` | `"top"` | Preferred side. Auto-flipped at runtime if it would clip. Pass `"bottom"` explicitly for top-of-page triggers (Inbox, Help, New Group DM, Wishlist) so first paint doesn't depend on the flip. |
| `disabled` | `boolean` | `false` | When `true`, the tooltip will not open — and if it was already open when the prop flips to `true`, it force-closes. Use this when the trigger has just opened some other floating UI (e.g. a context menu) and the tooltip would otherwise stack on top of / re-appear behind it. Hover/focus events while disabled are no-ops; mouseleave/blur still close normally. |
| `variant` | `"default" \| "success"` | `"default"` | `"success"` repaints the tooltip + arrow `var(--status-online, #23a559)` with white text — used for transient "Copied !" confirmations after a click-to-copy. Consumers flip back to `"default"` once the success window (~1.4 s) elapses. |
| `openDelay` | `number` | `0` | Hover dwell in ms before the tooltip opens. `0` opens immediately (default for every other consumer). The timer restarts on re-enter and is cancelled on mouseleave/blur/disable. Used by the message group-header timestamp (`openDelay={2000}`) so a quick mouse sweep over the time doesn't flash the full-date tooltip. |
| `children` | `React.ReactElement` | — | A **single** child element to wrap. Must be DOM-element-typed (button, div, link) so `ref` forwarding works; `React.Children.only` enforces the count. |

### Consumers

- `components/TopBar/TopBar.tsx` — Inbox, Help (both `position="bottom"`).
- `views/FriendsView/FriendsView.tsx` — New Group DM (`position="bottom"`), Pending list Accept/Ignore buttons.
- `views/FriendsView/UserProfileModal.tsx` — Pending, More (modal-internal, default `position="top"` is fine). The More tooltip uses `disabled={moreMenu !== null}` so it stays suppressed while the context menu is open.
- `views/NitroView/NitroView.tsx` — Wishlist (`position="bottom"`).
- `components/UserMiniProfile/UserMiniProfile.tsx` — status-dot presence label, status-bubble Edit / Clear pills, and the Copy Username button (the last one toggles `variant="success"` with the label `"Copied !"` for ~1.4 s after a successful clipboard write).
- `components/ServerSettingsModal/sections/Members/MemberRow.tsx` — Server Owner crown + inert Mod-view ("Coming soon") triggers.
- `components/ServerSettingsModal/sections/Members/PruneDialog.tsx` — disabled Prune button ("activity data isn't available").
- `components/ServerSettingsModal/sections/Roles/RoleDisplayTab.tsx` — disabled "View As Role" ("Coming soon").

---

## `RolePill`

Discord role chip — a small coloured dot + role name, optionally removable (trailing `×`). The single atom for rendering a role token wherever one appears, so the dot/label/pill chrome never forks. Colour is supplied as a resolved `#RRGGBB` hex (via `lib/roleColor` → `roleColorHex`), or `null` for @everyone / no-colour roles (neutral grey dot).

### Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `name` | `string` | — | Role name shown in the pill. |
| `color` | `string \| null` | — | `#RRGGBB` hex for the dot; `null` → neutral grey (`--text-muted`). |
| `removable` | `boolean` | `false` | When true, renders a trailing × that fires `onRemove` (stops row-click propagation). |
| `onRemove` | `() => void` | — | Remove handler (used when `removable`). |
| `className` | `string` | — | Extra class on the pill root. |

### Consumers

- `components/ServerSettingsModal/sections/Members/MemberRow.tsx` — the ROLES column top-role pill.
- `components/ServerSettingsModal/sections/Members/AddRolePopover.tsx` — role rows in the add-role popover.
- `components/MessageComposer/MessageComposer.tsx` (`MentionPopup`) — role rows in the `@`-mention autocomplete.

> Candidate to upstream into `rl_components`.

## `ResizeHandle`

Thin drag handle docked on the right edge of a left-side panel for drag-to-resize. A 6px hit area rendering a 1px divider that tints (`--brand-500`) on hover / while dragging; `ew-resize` cursor.

### Props
- `onPointerDown: (e: React.PointerEvent) => void` — spread from `useResizableWidth().handleProps`.
- `isResizing?: boolean` — keeps the handle highlighted mid-drag.

### Pair with
`lib/useResizableWidth.ts` — manages the drag, clamps to `[minWidth, maxWidth]`, and persists the width to localStorage under `storageKey`. Apply the returned `width` as `style={{ width }}` on the panel (the panel needs `position: relative`).

### Consumers
- `components/ServerChannelSidebar/ServerChannelSidebar.tsx` — resizable channel column (240–400px, key `rl:channel-sidebar-width`).

> Note: `DMSidebar` predates this and carries its own equivalent inline resize impl (coupled to the `--dm-sidebar-width` CSS var for the UserPanel overlay); not yet migrated to this hook.

> Candidate to upstream into `rl_components`.
