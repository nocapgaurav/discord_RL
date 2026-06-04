"use client";

import React from "react";
import useSWR from "swr";

import { GUILD_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import {
  AtIcon,
  CloseIcon,
  EmbedIcon,
  FileIcon,
  ForumIcon,
  ForwardIcon,
  HashtagIcon,
  LinkIcon,
  MembersIcon,
  PaperclipIcon,
  PollIcon,
  SearchIcon,
  SlidersIcon,
  SoundIcon,
  StickerIcon,
  ThreadsIcon,
  TrashIcon,
  UploadImageIcon,
  VideoIcon,
  VolumeIcon,
} from "@/components/icons";
import type {
  Channel,
  GuildMember,
  SearchFilters,
  SearchHasFilter,
} from "@/lib/discord";
import { FORUM_TYPES, VOICE_TYPES } from "@/lib/discord";
import { fetcher } from "@/lib/fetcher";
import {
  clearSearchHistory,
  getSearchHistory,
  pushSearchHistory,
  type HistoryToken,
  type SearchHistoryEntry,
} from "@/lib/searchHistory";

import styles from "./MessageSearchBar.module.css";

/* ─── Filter category catalog (the 5 rows in the idle dropdown) ────────── */

type CategoryKey = "from" | "in" | "has" | "mentions" | "more";

interface FilterCategory {
  key: CategoryKey;
  title: string;
  syntax: string;
  hint: string;
  Icon: React.ComponentType<{ className?: string; width?: number; height?: number }>;
}

const CATEGORIES: FilterCategory[] = [
  { key: "from", title: "From a specific user", syntax: "from:", hint: "user", Icon: MembersIcon },
  { key: "in", title: "Sent in a specific channel", syntax: "in:", hint: "channel", Icon: HashtagIcon },
  { key: "has", title: "Includes a specific type of data", syntax: "has:", hint: "link, embed or file", Icon: PaperclipIcon },
  { key: "mentions", title: "Mentions a specific user", syntax: "mentions:", hint: "user", Icon: AtIcon },
  { key: "more", title: "More filters", syntax: "", hint: "dates, author type, and more", Icon: SlidersIcon },
];

/* ─── `has:` chip catalog — 9 rows in Discord's exact order ─────────────── */

interface HasOption {
  value: SearchHasFilter;
  label: string;
  Icon: React.ComponentType<{ className?: string; width?: number; height?: number }>;
  /** When true the row is rendered with `cursor: not-allowed` + dimmed
   *  styling and ignores clicks. Used for has-types whose source feature is
   *  not implemented in this instance (no voice/audio uploads, no native
   *  video composer, etc.). The chip stays visible so the user knows the
   *  filter EXISTS in Discord — it just can't return rows here. */
  disabled?: boolean;
  disabledReason?: string;
}

const HAS_OPTIONS: HasOption[] = [
  { value: "image", label: "image", Icon: UploadImageIcon },
  { value: "video", label: "video", Icon: VideoIcon, disabled: true, disabledReason: "No video uploads in this instance" },
  { value: "link", label: "link", Icon: LinkIcon },
  { value: "file", label: "file", Icon: FileIcon },
  { value: "embed", label: "embed", Icon: EmbedIcon },
  { value: "sound", label: "sound", Icon: SoundIcon, disabled: true, disabledReason: "No voice/audio messages in this instance" },
  { value: "poll", label: "poll", Icon: PollIcon },
  { value: "sticker", label: "sticker", Icon: StickerIcon },
  { value: "forward", label: "forward", Icon: ForwardIcon },
];

/* ─── Default filter state ──────────────────────────────────────────────── */

export const EMPTY_FILTERS: SearchFilters = {
  content: "",
  authorIds: [],
  channelIds: [],
  hasTypes: [],
  mentionIds: [],
  sortBy: "timestamp",
  sortOrder: "desc",
  offset: 0,
  limit: 25,
};

/* ─── Component props ───────────────────────────────────────────────────── */

interface Props {
  /** Guild id — used to fetch members and channels via SWR when no override
   *  is supplied. Optional so DM consumers can omit it entirely. */
  guildId?: number;
  /** The channel currently being viewed — search history is scoped per
   *  channel, so each channel keeps its own recent-search list. */
  channelId?: number | null;
  /** Placeholder text — typically "Search <guild>" or "Search <recipient>". */
  guildName: string;
  /** Called when the user submits a search (picker pick OR Enter on text). */
  onSubmit: (filters: SearchFilters) => void;
  /** Called when the user clears the input — closes the results pane. */
  onClear: () => void;
  /** Whether the results pane is currently shown (the X button replaces the
   *  search-magnifier glyph in that state). */
  hasActiveSearch: boolean;
  /** Opens the multi-select "Filters" modal (More filters row + Filters btn). */
  onOpenFilters: () => void;
  /** Hide the "Sent in a specific channel" (`in:`) row + picker. Required for
   *  DM consumers since a DM is implicitly a single channel. When true the
   *  `in:` token is also ignored by the free-text parser. */
  hideChannelFilter?: boolean;
  /** Members to surface in the From / Mentions pickers. When provided, takes
   *  precedence over the SWR fetch keyed off `guildId`. DM consumers pass the
   *  DM's recipients (+ self if you want self-search). */
  membersOverride?: GuildMember[];
  /** Channels to surface in the `in:` picker. When provided, takes precedence
   *  over the SWR fetch. Ignored when `hideChannelFilter` is true. */
  channelsOverride?: Channel[];
}

/* ─── Helpers ───────────────────────────────────────────────────────────── */

/** Pretty channel-type icon for the `in:` picker. Threads use the stacked-
 *  sheets glyph (matches Discord's reference), voice gets the speaker, the
 *  rest fall back to the hashtag. */
function channelTypeIcon(c: Channel) {
  if (c.parent_channel_id != null) return ThreadsIcon; // thread row
  if (VOICE_TYPES.has(c.type)) return VolumeIcon;
  if (FORUM_TYPES.has(c.type)) return ForumIcon;
  return HashtagIcon;
}

/** Same glyph logic as `channelTypeIcon` but from the flat fields stored on a
 *  history token (we don't keep the whole Channel object in localStorage). */
function channelGlyph(type: string | undefined, isThread: boolean | undefined) {
  if (isThread) return ThreadsIcon;
  if (type != null && VOICE_TYPES.has(type)) return VolumeIcon;
  if (type != null && FORUM_TYPES.has(type)) return ForumIcon;
  return HashtagIcon;
}

/** Icon for a `has:` history chip — mirrors the has-picker chip order. */
function hasGlyph(value: string) {
  return HAS_OPTIONS.find((o) => o.value === value)?.Icon ?? PaperclipIcon;
}

/** Resolve a search's filters into the display tokens stored in history.
 *  Channel / member labels are resolved from the currently-loaded SWR data
 *  (which is populated whenever the matching picker was open). */
function buildHistoryTokens(
  filters: SearchFilters,
  channels: Channel[] | null,
  members: GuildMember[] | null,
): HistoryToken[] {
  const tokens: HistoryToken[] = [];
  const memberLabel = (id: number) => {
    const m = members?.find((x) => x.user_id === id);
    return m ? m.display_name || m.username || `User ${id}` : `User ${id}`;
  };
  for (const id of filters.authorIds) {
    tokens.push({ kind: "from", label: memberLabel(id) });
  }
  for (const id of filters.channelIds) {
    const c = channels?.find((x) => x.channel_id === id);
    tokens.push({
      kind: "in",
      label: c?.name ?? `channel ${id}`,
      channelType: c?.type,
      isThread: c?.parent_channel_id != null,
    });
  }
  for (const id of filters.mentionIds) {
    tokens.push({ kind: "mentions", label: memberLabel(id) });
  }
  for (const h of filters.hasTypes) {
    tokens.push({ kind: "has", label: h });
  }
  const content = filters.content.trim();
  if (content) tokens.push({ kind: "text", label: content });
  return tokens;
}

/* ─── Component ─────────────────────────────────────────────────────────── */

export default function MessageSearchBar({
  guildId,
  channelId,
  guildName,
  onSubmit,
  onClear,
  hasActiveSearch,
  onOpenFilters,
  hideChannelFilter = false,
  membersOverride,
  channelsOverride,
}: Props) {
  // History is scoped per channel; -1 stands in for "no active channel" so the
  // localStorage key stays stable rather than colliding on 0.
  // -1 is the sentinel for "no guild / DM context" so the localStorage key
  // stays stable and never collides with a real guild or channel id.
  const historyGuildId = guildId ?? -1;
  const historyChannelId = channelId ?? -1;
  const [expanded, setExpanded] = React.useState(false);
  const [value, setValue] = React.useState("");
  const [pickerMode, setPickerMode] = React.useState<CategoryKey | null>(null);
  const [history, setHistory] = React.useState<SearchHistoryEntry[]>([]);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  // Stable id so the combobox's `aria-controls` can point at the dropdown.
  const dropdownId = React.useId();

  // Resolve effective member + channel lists. An explicit override always
  // wins; otherwise fall back to the guild-scoped SWR fetches (only enabled
  // when a guildId is supplied and the picker actually needs the data).
  const useMembersSwr =
    !membersOverride &&
    guildId != null &&
    expanded &&
    (pickerMode === "from" || pickerMode === "mentions");
  const { data: swrMembers } = useSWR<GuildMember[]>(
    useMembersSwr ? GUILD_ENDPOINTS.members(guildId) : null,
    fetcher,
  );
  const members: GuildMember[] | null =
    membersOverride ?? swrMembers ?? null;

  const useChannelsSwr =
    !channelsOverride &&
    !hideChannelFilter &&
    guildId != null &&
    expanded &&
    pickerMode === "in";
  const { data: swrChannels } = useSWR<Channel[]>(
    useChannelsSwr ? GUILD_ENDPOINTS.channels(guildId) : null,
    fetcher,
  );
  const channels: Channel[] | null =
    channelsOverride ?? swrChannels ?? null;

  // Category list filtered to whatever this consumer actually supports —
  // hides the `in:` row for DM consumers.
  const visibleCategories = React.useMemo(
    () => CATEGORIES.filter((c) => !(hideChannelFilter && c.key === "in")),
    [hideChannelFilter],
  );

  // Refresh the recent-search list each time the dropdown opens — keeps it in
  // sync with searches recorded since the last open (incl. from other tabs).
  React.useEffect(() => {
    if (expanded) setHistory(getSearchHistory(historyGuildId, historyChannelId));
  }, [expanded, historyGuildId, historyChannelId]);

  // Close the dropdown on outside-click. The wrapper covers both the input
  // and the popover so picker clicks count as "inside".
  React.useEffect(() => {
    if (!expanded) return;
    function onPointerDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setExpanded(false);
        setPickerMode(null);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [expanded]);

  // Detect which category prefix the text currently leads with — drives the
  // sub-picker auto-switch as the user types `from:` or `has:` etc.
  React.useEffect(() => {
    if (!expanded) return;
    const trimmed = value.trimStart().toLowerCase();
    let next: CategoryKey | null = null;
    if (trimmed.startsWith("from:")) next = "from";
    else if (!hideChannelFilter && trimmed.startsWith("in:")) next = "in";
    else if (trimmed.startsWith("has:")) next = "has";
    else if (trimmed.startsWith("mentions:")) next = "mentions";
    setPickerMode(next);
  }, [value, expanded, hideChannelFilter]);

  /* ── Submit helpers ─────────────────────────────────────────────────── */

  // Single funnel for every submit (picker pick, manual text, history re-run).
  // Records the search in history (unless it produced no display tokens), then
  // hands the filters to the parent and closes the dropdown.
  function runSearch(filters: SearchFilters, tokens?: HistoryToken[]) {
    const t = tokens ?? buildHistoryTokens(filters, channels ?? null, members ?? null);
    pushSearchHistory(historyGuildId, historyChannelId, filters, t);
    onSubmit(filters);
    setExpanded(false);
    setPickerMode(null);
  }

  function submitWith(patch: Partial<SearchFilters>) {
    runSearch({ ...EMPTY_FILTERS, ...patch });
  }

  function runHistory(entry: SearchHistoryEntry) {
    runSearch(entry.filters, entry.tokens);
  }

  function clearHistory() {
    clearSearchHistory(historyGuildId, historyChannelId);
    setHistory([]);
  }

  function submitFromText() {
    // Crude parser: pulls out leading `from:N` / `in:N` / etc. tokens and
    // treats the rest as `content`. Numeric ids only — values from the
    // sub-picker click path are already structured so this only fires when
    // the user typed manually.
    const tokens = value.trim().split(/\s+/);
    const filters: SearchFilters = { ...EMPTY_FILTERS };
    const free: string[] = [];
    for (const t of tokens) {
      const m = /^(from|in|mentions|has):(.+)$/.exec(t);
      if (!m) {
        free.push(t);
        continue;
      }
      const [, key, raw] = m;
      if (key === "has") {
        const val = raw as SearchHasFilter;
        if (HAS_OPTIONS.some((o) => o.value === val && !o.disabled)) {
          filters.hasTypes.push(val);
        }
        continue;
      }
      // DM mode: drop any `in:N` tokens the user typed — DMs are implicitly
      // a single channel so the filter does nothing.
      if (key === "in" && hideChannelFilter) continue;
      const id = Number(raw);
      if (!Number.isFinite(id) || id <= 0) continue;
      if (key === "from") filters.authorIds.push(id);
      else if (key === "in") filters.channelIds.push(id);
      else if (key === "mentions") filters.mentionIds.push(id);
    }
    filters.content = free.join(" ");
    if (
      !filters.content &&
      filters.authorIds.length === 0 &&
      filters.channelIds.length === 0 &&
      filters.mentionIds.length === 0 &&
      filters.hasTypes.length === 0
    ) {
      return; // empty submit is a no-op (matches Discord)
    }
    submitWith(filters);
  }

  /* ── Picker handlers (each auto-submits, mirrors Discord) ────────────── */

  function pickFrom(memberUserId: number) {
    submitWith({ authorIds: [memberUserId] });
  }
  function pickMentions(memberUserId: number) {
    submitWith({ mentionIds: [memberUserId] });
  }
  function pickIn(channelId: number) {
    submitWith({ channelIds: [channelId] });
  }
  function pickHas(value: SearchHasFilter) {
    submitWith({ hasTypes: [value] });
  }
  function pickCategory(key: CategoryKey) {
    if (key === "more") {
      // Close the dropdown and hand off to the parent — it owns the modal
      // open-state because the results-pane Filters button shares it.
      setExpanded(false);
      setPickerMode(null);
      onOpenFilters();
      return;
    }
    const prefix = CATEGORIES.find((c) => c.key === key)!.syntax;
    setValue(`${prefix} `);
    setPickerMode(key);
    inputRef.current?.focus();
  }

  /* ── Render ─────────────────────────────────────────────────────────── */

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <div className={styles.bar} aria-expanded={expanded}>
        <input
          ref={inputRef}
          className={styles.input}
          role="combobox"
          aria-label={`Search ${guildName}`}
          aria-expanded={expanded}
          aria-controls={dropdownId}
          aria-autocomplete="list"
          placeholder={`Search ${guildName}`}
          value={value}
          onFocus={() => setExpanded(true)}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submitFromText();
            } else if (e.key === "Escape") {
              setExpanded(false);
              setPickerMode(null);
            }
          }}
        />
        {hasActiveSearch || value ? (
          <button
            type="button"
            className={styles.endBtn}
            aria-label="Clear search"
            onClick={() => {
              setValue("");
              setPickerMode(null);
              setExpanded(false);
              onClear();
            }}
          >
            <CloseIcon width={16} height={16} />
          </button>
        ) : (
          <span className={styles.endBtn} aria-hidden="true">
            <SearchIcon width={16} height={16} />
          </span>
        )}
      </div>

      {expanded && (
        <div id={dropdownId} className={styles.dropdown} role="listbox">
          {pickerMode === null ? (
            <>
              <CategoryList categories={visibleCategories} onPick={pickCategory} />
              {history.length > 0 && (
                <HistoryList
                  entries={history}
                  onPick={runHistory}
                  onClear={clearHistory}
                />
              )}
            </>
          ) : pickerMode === "from" ? (
            <MemberPicker
              title="From User"
              members={members}
              onPick={pickFrom}
            />
          ) : pickerMode === "mentions" ? (
            <MemberPicker
              title="Mentions User"
              members={members}
              onPick={pickMentions}
            />
          ) : pickerMode === "in" && !hideChannelFilter ? (
            <ChannelPicker channels={channels} onPick={pickIn} />
          ) : pickerMode === "has" ? (
            <HasPicker onPick={pickHas} />
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ─── Idle dropdown: the 5 filter categories ────────────────────────────── */

function CategoryList({
  categories,
  onPick,
}: {
  categories: FilterCategory[];
  onPick: (key: CategoryKey) => void;
}) {
  return (
    <>
      <div className={styles.sectionHeader}>Filters</div>
      <ul className={styles.list}>
        {categories.map(({ key, title, syntax, hint, Icon }) => (
          <li key={key}>
            <button
              type="button"
              className={styles.row}
              onClick={() => onPick(key)}
            >
              <Icon className={styles.rowIcon} width={20} height={20} />
              <div className={styles.rowText}>
                <div className={styles.rowTitle}>{title}</div>
                <div className={styles.rowHint}>
                  {syntax ? <span className={styles.syntax}>{syntax}</span> : null}{" "}
                  {hint}
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ─── Recent-search history (per guild) ─────────────────────────────────── */

const TOKEN_PREFIX: Record<Exclude<HistoryToken["kind"], "text">, string> = {
  from: "from:",
  in: "in:",
  mentions: "mentions:",
  has: "has:",
};

function HistoryTokenView({ token }: { token: HistoryToken }) {
  if (token.kind === "text") {
    return <span className={styles.historyText}>{token.label}</span>;
  }
  const Icon =
    token.kind === "in"
      ? channelGlyph(token.channelType, token.isThread)
      : token.kind === "from"
        ? MembersIcon
        : token.kind === "mentions"
          ? AtIcon
          : hasGlyph(token.label);
  return (
    <span className={styles.historyToken}>
      <span className={styles.syntax}>{TOKEN_PREFIX[token.kind]}</span>
      <span className={styles.historyChip}>
        <Icon className={styles.chipIcon} width={16} height={16} />
        <span className={styles.chipLabel}>{token.label}</span>
      </span>
    </span>
  );
}

function HistoryList({
  entries,
  onPick,
  onClear,
}: {
  entries: SearchHistoryEntry[];
  onPick: (entry: SearchHistoryEntry) => void;
  onClear: () => void;
}) {
  return (
    <>
      <div className={styles.historyHeader}>
        <span className={styles.historyHeaderLabel}>History</span>
        <button
          type="button"
          className={styles.clearBtn}
          aria-label="Clear search history"
          onClick={onClear}
        >
          <TrashIcon width={16} height={16} />
        </button>
      </div>
      <ul className={styles.list}>
        {entries.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className={styles.historyRow}
              onClick={() => onPick(entry)}
            >
              <SearchIcon className={styles.rowIcon} width={20} height={20} />
              <span className={styles.historyTokens}>
                {entry.tokens.map((t, i) => (
                  <HistoryTokenView key={i} token={t} />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ─── Member picker (used by `from:` AND `mentions:`) ───────────────────── */

function MemberPicker({
  title,
  members,
  onPick,
}: {
  title: string;
  members: GuildMember[] | null;
  onPick: (userId: number) => void;
}) {
  return (
    <>
      <div className={styles.sectionHeader}>{title}</div>
      <ul className={styles.list}>
        {members === null ? (
          <li className={styles.empty}>Loading…</li>
        ) : members.length === 0 ? (
          <li className={styles.empty}>No members</li>
        ) : (
          members.map((m) => {
            const displayName = m.display_name || m.username || "Unknown";
            return (
              <li key={m.user_id}>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() => onPick(m.user_id)}
                >
                  <Avatar
                    src={m.avatar_url ?? m.user_avatar_url}
                    alt={displayName}
                    size={20}
                    seed={m.user_id}
                  />
                  <div className={styles.memberRow}>
                    <span className={styles.memberDisplay}>{displayName}</span>
                    {m.username ? (
                      <span className={styles.memberHandle}>{m.username}</span>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </>
  );
}

/* ─── Channel picker (used by `in:`) ────────────────────────────────────── */

function ChannelPicker({
  channels,
  onPick,
}: {
  channels: Channel[] | null;
  onPick: (channelId: number) => void;
}) {
  return (
    <>
      <div className={styles.sectionHeader}>In Channel</div>
      <ul className={styles.list}>
        {channels === null ? (
          <li className={styles.empty}>Loading…</li>
        ) : channels.length === 0 ? (
          <li className={styles.empty}>No channels</li>
        ) : (
          // Discord's `in:` picker lists BOTH channels and threads (each
          // thread renders with the stacked-sheets glyph). Threads are
          // listed after their parent so the visual hierarchy is preserved.
          [...channels]
            .sort((a, b) => {
              // Threads sort right after their parent; otherwise sort by
              // position so the order matches the sidebar.
              if (a.parent_channel_id === b.channel_id) return 1;
              if (b.parent_channel_id === a.channel_id) return -1;
              return a.position - b.position;
            })
            .map((c) => {
              const Icon = channelTypeIcon(c);
              return (
                <li key={c.channel_id}>
                  <button
                    type="button"
                    className={styles.row}
                    onClick={() => onPick(c.channel_id)}
                  >
                    <Icon className={styles.rowIcon} width={20} height={20} />
                    <span className={styles.channelName}>{c.name}</span>
                  </button>
                </li>
              );
            })
        )}
      </ul>
    </>
  );
}

/* ─── `has:` picker — 9 chips, two disabled (sound, video) ──────────────── */

function HasPicker({ onPick }: { onPick: (value: SearchHasFilter) => void }) {
  return (
    <>
      <div className={styles.sectionHeader}>Message Contains</div>
      <ul className={styles.list}>
        {HAS_OPTIONS.map(({ value, label, Icon, disabled, disabledReason }) => (
          <li key={value}>
            <button
              type="button"
              className={`${styles.row} ${disabled ? styles.rowDisabled : ""}`}
              onClick={() => {
                if (disabled) return;
                onPick(value);
              }}
              disabled={disabled}
              title={disabled ? disabledReason : undefined}
              aria-disabled={disabled || undefined}
            >
              <Icon className={styles.rowIcon} width={20} height={20} />
              <span className={styles.channelName}>{label}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
