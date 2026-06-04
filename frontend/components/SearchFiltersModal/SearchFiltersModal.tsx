"use client";

import React from "react";
import useSWR from "swr";

import { GUILD_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import {
  CloseIcon,
  ForumIcon,
  HashtagIcon,
  PlusIcon,
  ThreadsIcon,
  VolumeIcon,
} from "@/components/icons";
import { FORUM_TYPES, VOICE_TYPES } from "@/lib/discord";
import type {
  Channel,
  GuildMember,
  SearchFilters,
  SearchHasFilter,
} from "@/lib/discord";
import { fetcher } from "@/lib/fetcher";

import styles from "./SearchFiltersModal.module.css";

/* ─── Local `has:` chip catalog — mirrors the dropdown's order ──────────── */

interface HasChip {
  value: SearchHasFilter;
  label: string;
  disabled?: boolean;
  disabledReason?: string;
}

const HAS_CHIPS: HasChip[] = [
  { value: "image", label: "image" },
  { value: "video", label: "video", disabled: true, disabledReason: "No video uploads in this instance" },
  { value: "link", label: "link" },
  { value: "file", label: "file" },
  { value: "embed", label: "embed" },
  { value: "sound", label: "sound", disabled: true, disabledReason: "No voice/audio messages in this instance" },
  { value: "poll", label: "poll" },
  { value: "sticker", label: "sticker" },
  { value: "forward", label: "forward" },
];

/* ─── Component props ───────────────────────────────────────────────────── */

interface Props {
  isOpen: boolean;
  /** Guild id — used to fetch members/channels via SWR when no override is
   *  supplied. Optional so DM consumers can omit it entirely. */
  guildId?: number;
  initial: SearchFilters;
  onClose: () => void;
  onApply: (filters: SearchFilters) => void;
  /** Hide the "In" (channel) section. Required for DM consumers since a DM
   *  is implicitly a single channel. */
  hideChannelFilter?: boolean;
  /** Members override — used in place of the guild-scoped SWR fetch. DM
   *  consumers pass the channel recipients. */
  membersOverride?: GuildMember[];
  /** Channels override — used in place of the guild-scoped SWR fetch. */
  channelsOverride?: Channel[];
}

/* ─── The modal ─────────────────────────────────────────────────────────── */

export default function SearchFiltersModal({
  isOpen,
  guildId,
  initial,
  onClose,
  onApply,
  hideChannelFilter = false,
  membersOverride,
  channelsOverride,
}: Props) {
  // Draft filter state — only committed to the parent on Apply. Reset to
  // `initial` whenever the modal reopens so cancelling discards drafts.
  const [draft, setDraft] = React.useState<SearchFilters>(initial);
  React.useEffect(() => {
    if (isOpen) setDraft(initial);
  }, [isOpen, initial]);

  // Fetch members + channels for the multi-select pickers. Lazy until open.
  // An explicit override always wins; the SWR fetch is only enabled when
  // a guildId is supplied and no override is present.
  const useMembersSwr = isOpen && !membersOverride && guildId != null;
  const { data: swrMembers } = useSWR<GuildMember[]>(
    useMembersSwr ? GUILD_ENDPOINTS.members(guildId) : null,
    fetcher,
  );
  const members = membersOverride ?? swrMembers;
  const useChannelsSwr =
    isOpen && !channelsOverride && !hideChannelFilter && guildId != null;
  const { data: swrChannels } = useSWR<Channel[]>(
    useChannelsSwr ? GUILD_ENDPOINTS.channels(guildId) : null,
    fetcher,
  );
  const channels = channelsOverride ?? swrChannels;

  // Escape closes the modal — matches every other modal in the app.
  React.useEffect(() => {
    if (!isOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  /* ── Derived state ─────────────────────────────────────────────────── */

  // "Empty" = nothing changed from defaults. Drives the Clear / Apply
  // opacity (Discord renders both as dimmed when there's nothing to apply).
  const isEmpty =
    !draft.content &&
    draft.authorIds.length === 0 &&
    draft.channelIds.length === 0 &&
    draft.hasTypes.length === 0 &&
    draft.mentionIds.length === 0 &&
    !draft.before &&
    !draft.after &&
    !draft.during &&
    draft.pinned == null;

  /* ── Mutators ──────────────────────────────────────────────────────── */

  function toggle<K extends keyof SearchFilters>(
    key: K,
    value: number | SearchHasFilter,
  ) {
    setDraft((d) => {
      const arr = d[key] as unknown as Array<typeof value>;
      const next = arr.includes(value)
        ? arr.filter((v) => v !== value)
        : [...arr, value];
      return { ...d, [key]: next } as SearchFilters;
    });
  }

  /* ── Render ────────────────────────────────────────────────────────── */

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────────────── */}
        <header className={styles.header}>
          <h1 className={styles.title}>Filters</h1>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        {/* ── Body (scrollable section list) ────────────────────────── */}
        <div className={styles.body}>
          {/* From */}
          <FilterSection
            label="From"
            description="Sent by any of the selected users"
          >
            <UserMultiSelect
              placeholder="e.g. aryan_96970"
              members={members ?? []}
              selectedIds={draft.authorIds}
              onToggle={(id) => toggle("authorIds", id)}
            />
          </FilterSection>

          {/* In — DM mode hides this section entirely (a DM is implicitly
              a single channel). */}
          {!hideChannelFilter && (
            <FilterSection
              label="In"
              description="Sent in any of the selected channels"
            >
              <ChannelMultiSelect
                channels={channels ?? []}
                selectedIds={draft.channelIds}
                onToggle={(id) => toggle("channelIds", id)}
              />
            </FilterSection>
          )}

          {/* Has */}
          <FilterSection
            label="Has"
            description="Includes any of the selected types of data"
          >
            <HasMultiSelect
              selected={draft.hasTypes}
              onToggle={(v) => toggle("hasTypes", v)}
            />
          </FilterSection>

          {/* Mentions */}
          <FilterSection
            label="Mentions"
            description="Mentions any of the selected users"
          >
            <UserMultiSelect
              placeholder="e.g. aryan_96970"
              members={members ?? []}
              selectedIds={draft.mentionIds}
              onToggle={(id) => toggle("mentionIds", id)}
            />
          </FilterSection>

          {/* Date */}
          <FilterSection label="Date" description="When the message was sent">
            <DateSection
              before={draft.before ?? null}
              after={draft.after ?? null}
              during={draft.during ?? null}
              onChange={(part, value) =>
                setDraft((d) => ({
                  ...d,
                  before: part === "before" ? value : null,
                  after: part === "after" ? value : null,
                  during: part === "during" ? value : null,
                }))
              }
            />
          </FilterSection>

          {/* Author Type — Bot/Webhook disabled (single-user instance). */}
          <FilterSection
            label="Author Type"
            description="Sent by any of the selected types of author"
          >
            <NativeSelect
              value=""
              placeholder="e.g. Bot"
              disabled
              title="Author Type filter not applicable in this single-user instance"
              options={[
                { value: "user", label: "User" },
                { value: "bot", label: "Bot (n/a)", disabled: true },
                { value: "webhook", label: "Webhook (n/a)", disabled: true },
              ]}
              onChange={() => undefined}
            />
          </FilterSection>

          {/* Pinned */}
          <FilterSection
            label="Pinned"
            description="If the message is pinned or not"
          >
            <NativeSelect
              value={
                draft.pinned === true ? "true" : draft.pinned === false ? "false" : ""
              }
              placeholder="e.g. True"
              options={[
                { value: "", label: "Any" },
                { value: "true", label: "True" },
                { value: "false", label: "False" },
              ]}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  pinned: v === "true" ? true : v === "false" ? false : null,
                }))
              }
            />
          </FilterSection>
        </div>

        {/* ── Footer ────────────────────────────────────────────────── */}
        <footer className={styles.footer}>
          <button
            type="button"
            className={`${styles.clearBtn} ${isEmpty ? styles.clearBtnDisabled : ""}`}
            disabled={isEmpty}
            onClick={() => setDraft({ ...initial, ...emptyFilterValues(initial) })}
          >
            Clear Filters
          </button>
          <div className={styles.footerActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={`${styles.applyBtn} ${isEmpty ? styles.applyBtnDisabled : ""}`}
              disabled={isEmpty}
              onClick={() => {
                onApply({ ...draft, offset: 0 });
              }}
            >
              Apply Filters
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/* ─── Reset helper — keeps sort/limit, drops every filter ───────────────── */

function emptyFilterValues(base: SearchFilters): Partial<SearchFilters> {
  return {
    content: "",
    authorIds: [],
    channelIds: [],
    hasTypes: [],
    mentionIds: [],
    before: null,
    after: null,
    during: null,
    pinned: null,
    // sortBy / sortOrder / limit preserved from `base` — they're not filters.
    sortBy: base.sortBy,
    sortOrder: base.sortOrder,
    limit: base.limit,
  };
}

/* ─── Generic section wrapper (label + description + control) ───────────── */

function FilterSection({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <label className={styles.sectionLabel}>{label}</label>
        <div className={styles.sectionDesc}>{description}</div>
      </div>
      <div className={styles.sectionControl}>{children}</div>
    </section>
  );
}

/* ─── Multi-select: members (From / Mentions) ───────────────────────────── */

function UserMultiSelect({
  placeholder,
  members,
  selectedIds,
  onToggle,
}: {
  placeholder: string;
  members: GuildMember[];
  selectedIds: number[];
  onToggle: (userId: number) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const wrapRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const filtered = React.useMemo(() => {
    if (!query) return members;
    const q = query.toLowerCase();
    return members.filter((m) =>
      (m.username || m.display_name || "").toLowerCase().includes(q),
    );
  }, [members, query]);

  const selectedRows = React.useMemo(
    () => members.filter((m) => selectedIds.includes(m.user_id)),
    [members, selectedIds],
  );

  return (
    <div ref={wrapRef} className={styles.dropdownWrap}>
      <div className={`${styles.dropdownInput} ${open ? styles.dropdownInputOpen : ""}`}>
        <div className={styles.chipRow}>
          {selectedRows.map((m) => (
            <span key={m.user_id} className={styles.chip}>
              <Avatar
                src={m.avatar_url ?? m.user_avatar_url}
                alt={m.display_name || m.username || ""}
                size={16}
                seed={m.user_id}
              />
              <span className={styles.chipText}>{m.display_name || m.username}</span>
              <button
                type="button"
                className={styles.chipRemove}
                onClick={() => onToggle(m.user_id)}
                aria-label="Remove"
              >
                <CloseIcon width={12} height={12} />
              </button>
            </span>
          ))}
          <input
            className={styles.dropdownTextInput}
            type="text"
            placeholder={selectedRows.length === 0 ? placeholder : ""}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setOpen(true)}
          />
        </div>
        {/* UserMultiSelect already has a focusable text input — the chevron
            doesn't need to be in the tab order. */}
        <ChevronToggle open={open} onClick={() => setOpen((v) => !v)} focusable={false} />
      </div>
      {open && (
        <ul className={styles.dropdownList}>
          {filtered.length === 0 ? (
            <li className={styles.dropdownEmpty}>No members</li>
          ) : (
            filtered.map((m) => {
              const sel = selectedIds.includes(m.user_id);
              const displayName = m.display_name || m.username || "Unknown";
              return (
                <li key={m.user_id}>
                  <button
                    type="button"
                    className={styles.dropdownRow}
                    onClick={() => onToggle(m.user_id)}
                  >
                    <span
                      className={`${styles.check} ${sel ? styles.checkOn : ""}`}
                      aria-hidden="true"
                    >
                      {sel ? "✓" : null}
                    </span>
                    <Avatar
                      src={m.avatar_url ?? m.user_avatar_url}
                      alt={displayName}
                      size={20}
                      seed={m.user_id}
                    />
                    <span className={styles.dropdownRowText}>{displayName}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

/* ─── Multi-select: channels (In) ───────────────────────────────────────── */

function ChannelMultiSelect({
  channels,
  selectedIds,
  onToggle,
}: {
  channels: Channel[];
  selectedIds: number[];
  onToggle: (channelId: number) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // Include BOTH channels and threads — Discord's `in:` picker shows both
  // (threads render with the stacked-sheets glyph). Threads sit right after
  // their parent so the visual hierarchy mirrors the sidebar.
  const all = React.useMemo(() => {
    return [...channels].sort((a, b) => {
      if (a.parent_channel_id === b.channel_id) return 1;
      if (b.parent_channel_id === a.channel_id) return -1;
      return a.position - b.position;
    });
  }, [channels]);
  const selectedRows = all.filter((c) => selectedIds.includes(c.channel_id));

  function iconFor(c: Channel) {
    if (c.parent_channel_id != null) return ThreadsIcon;
    if (VOICE_TYPES.has(c.type)) return VolumeIcon;
    if (FORUM_TYPES.has(c.type)) return ForumIcon;
    return HashtagIcon;
  }

  return (
    <div ref={wrapRef} className={styles.dropdownWrap}>
      <div className={`${styles.dropdownInput} ${open ? styles.dropdownInputOpen : ""}`}>
        <div className={styles.chipRow}>
          {selectedRows.map((c) => {
            const ChipIcon = iconFor(c);
            return (
              <span key={c.channel_id} className={styles.chip}>
                <ChipIcon width={14} height={14} className={styles.chipIcon} />
                <span className={styles.chipText}>{c.name}</span>
                <button
                  type="button"
                  className={styles.chipRemove}
                  onClick={() => onToggle(c.channel_id)}
                  aria-label="Remove"
                >
                  <CloseIcon width={12} height={12} />
                </button>
              </span>
            );
          })}
          {selectedRows.length === 0 ? (
            <span className={styles.placeholderText}>e.g. general</span>
          ) : null}
        </div>
        <ChevronToggle open={open} onClick={() => setOpen((v) => !v)} />
      </div>
      {open && (
        <ul className={styles.dropdownList}>
          {all.length === 0 ? (
            <li className={styles.dropdownEmpty}>No channels</li>
          ) : (
            all.map((c) => {
              const sel = selectedIds.includes(c.channel_id);
              const RowIcon = iconFor(c);
              return (
                <li key={c.channel_id}>
                  <button
                    type="button"
                    className={styles.dropdownRow}
                    onClick={() => onToggle(c.channel_id)}
                  >
                    <span
                      className={`${styles.check} ${sel ? styles.checkOn : ""}`}
                      aria-hidden="true"
                    >
                      {sel ? "✓" : null}
                    </span>
                    <RowIcon width={20} height={20} className={styles.dropdownRowIcon} />
                    <span className={styles.dropdownRowText}>{c.name}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

/* ─── Multi-select: has-types ───────────────────────────────────────────── */

function HasMultiSelect({
  selected,
  onToggle,
}: {
  selected: SearchHasFilter[];
  onToggle: (value: SearchHasFilter) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div ref={wrapRef} className={styles.dropdownWrap}>
      <div className={`${styles.dropdownInput} ${open ? styles.dropdownInputOpen : ""}`}>
        <div className={styles.chipRow}>
          {selected.map((v) => (
            <span key={v} className={styles.chip}>
              <span className={styles.chipText}>{v}</span>
              <button
                type="button"
                className={styles.chipRemove}
                onClick={() => onToggle(v)}
                aria-label="Remove"
              >
                <CloseIcon width={12} height={12} />
              </button>
            </span>
          ))}
          {selected.length === 0 ? (
            <span className={styles.placeholderText}>Any content</span>
          ) : null}
        </div>
        <ChevronToggle open={open} onClick={() => setOpen((v) => !v)} />
      </div>
      {open && (
        <ul className={styles.dropdownList}>
          {HAS_CHIPS.map(({ value, label, disabled, disabledReason }) => {
            const sel = selected.includes(value);
            return (
              <li key={value}>
                <button
                  type="button"
                  className={`${styles.dropdownRow} ${disabled ? styles.dropdownRowDisabled : ""}`}
                  onClick={() => {
                    if (disabled) return;
                    onToggle(value);
                  }}
                  disabled={disabled}
                  title={disabled ? disabledReason : undefined}
                >
                  <span
                    className={`${styles.check} ${sel ? styles.checkOn : ""}`}
                    aria-hidden="true"
                  >
                    {sel ? "✓" : null}
                  </span>
                  <span className={styles.dropdownRowText}>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ─── Date section — chip-style "Add date" → opens before/after/during ──── */

function DateSection({
  before,
  after,
  during,
  onChange,
}: {
  before: string | null;
  after: string | null;
  during: string | null;
  onChange: (
    part: "before" | "after" | "during",
    value: string | null,
  ) => void;
}) {
  const [mode, setMode] = React.useState<"before" | "after" | "during" | null>(
    before ? "before" : after ? "after" : during ? "during" : null,
  );
  // Sync mode when the parent clears all date fields (e.g. "Clear Filters").
  // Without this effect, mode stays at its last value even after the parent
  // resets before/after/during to null.
  React.useEffect(() => {
    if (before) setMode("before");
    else if (after) setMode("after");
    else if (during) setMode("during");
    else setMode(null);
  }, [before, after, during]);
  const activeValue =
    mode === "before" ? before : mode === "after" ? after : mode === "during" ? during : "";

  if (mode === null) {
    return (
      <button
        type="button"
        className={styles.addDateBtn}
        onClick={() => setMode("during")}
      >
        <PlusIcon width={20} height={20} />
        <span>Add date</span>
      </button>
    );
  }

  return (
    <div className={styles.dateRow}>
      <select
        className={styles.dateMode}
        value={mode}
        onChange={(e) => {
          const next = e.target.value as "before" | "after" | "during";
          setMode(next);
          // Migrate the current value to the new mode column.
          const v = activeValue;
          onChange("before", next === "before" ? v : null);
          onChange("after", next === "after" ? v : null);
          onChange("during", next === "during" ? v : null);
        }}
      >
        <option value="during">During</option>
        <option value="before">Before</option>
        <option value="after">After</option>
      </select>
      <input
        className={styles.dateInput}
        type="date"
        value={activeValue ? activeValue.slice(0, 10) : ""}
        onChange={(e) => {
          const iso = e.target.value ? `${e.target.value}T00:00:00Z` : null;
          onChange(mode, iso);
        }}
      />
      <button
        type="button"
        className={styles.dateClear}
        onClick={() => {
          onChange("before", null);
          onChange("after", null);
          onChange("during", null);
          setMode(null);
        }}
        aria-label="Clear date"
      >
        <CloseIcon width={14} height={14} />
      </button>
    </div>
  );
}

/* ─── Native select (Author Type / Pinned) ──────────────────────────────── */

function NativeSelect({
  value,
  placeholder,
  options,
  onChange,
  disabled,
  title,
}: {
  value: string;
  placeholder: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  title?: string;
}) {
  // Only render the hidden placeholder option when no real option already uses
  // value="" — otherwise the placeholder competes with it (e.g. the "Any" option
  // in the Pinned picker) and produces confusing selected-text behaviour.
  const hasExplicitEmpty = options.some((o) => o.value === "");
  return (
    <div
      className={`${styles.dropdownInput} ${disabled ? styles.dropdownInputDisabled : ""}`}
      title={title}
    >
      <select
        className={styles.nativeSelect}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {!hasExplicitEmpty && (
          <option value="" disabled hidden>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      {/* The native <select> is the keyboard target; the chevron is purely
          decorative here, so it's hidden from the tab order + a11y tree. */}
      <ChevronToggle open={false} onClick={() => undefined} focusable={false} />
    </div>
  );
}

/* ─── Chevron toggle (right edge of each dropdown input) ────────────────── */

function ChevronToggle({
  open,
  onClick,
  focusable = true,
}: {
  open: boolean;
  onClick: () => void;
  /** When false, the chevron is hidden from the tab order and from assistive
   *  tech — used when there's already a focusable sibling that drives the
   *  control (text input in UserMultiSelect, native `<select>` in
   *  NativeSelect). Default `true` so ChannelMultiSelect / HasMultiSelect —
   *  which have no other focusable element when no chips are selected —
   *  stay keyboard-accessible. */
  focusable?: boolean;
}) {
  return (
    <button
      type="button"
      className={styles.chevronBtn}
      onClick={onClick}
      aria-label={open ? "Close" : "Open"}
      tabIndex={focusable ? 0 : -1}
      aria-hidden={focusable ? undefined : true}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          fill="currentColor"
          d={
            open
              ? "M20.7 15.7a1 1 0 0 1-1.4 0L12 8.42l-7.3 7.3a1 1 0 1 1-1.4-1.42l8-8a1 1 0 0 1 1.4 0l8 8a1 1 0 0 1 0 1.42Z"
              : "M3.3 8.3a1 1 0 0 1 1.4 0l7.3 7.29 7.3-7.3a1 1 0 1 1 1.4 1.42l-8 8a1 1 0 0 1-1.4 0l-8-8a1 1 0 0 1 0-1.42Z"
          }
        />
      </svg>
    </button>
  );
}
