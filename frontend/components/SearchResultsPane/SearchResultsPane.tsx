"use client";

import React from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";

import { MESSAGE_SEARCH_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import {
  ChevronDownIcon,
  CloseIcon,
  HashtagIcon,
  SlidersIcon,
  SortIcon,
} from "@/components/icons";
import type { Channel, Message, MessageSearchResponse, SearchFilters } from "@/lib/discord";
import { FORUM_TYPES, VOICE_TYPES } from "@/lib/discord";
import { fetcher } from "@/lib/fetcher";
import { formatRelativeTime } from "@/lib/time";

import styles from "./SearchResultsPane.module.css";

interface Props {
  /** Guild id — drives the default search URL + jump route. Optional so DM
   *  consumers can omit it (they supply `searchUrl` + `jumpPathBuilder`). */
  guildId?: number;
  channels: Channel[] | undefined;
  filters: SearchFilters;
  onClose: () => void;
  onChangeFilters: (next: SearchFilters) => void;
  /** Opens the multi-select "Filters" modal (same modal the dropdown's
   *  "More filters" row opens). */
  onOpenFilters: () => void;
  /** Override the search GET URL. When omitted the default uses
   *  `MESSAGE_SEARCH_ENDPOINTS.search(guildId, filters)`. DM consumers pass
   *  the channel-scoped endpoint URL here. */
  searchUrl?: string;
  /** Override the route the result click navigates to. When omitted the
   *  default sends the user to `/channels/<guildId>/<messageChannelId>`.
   *  DM consumers send to `/channels/@me/<channelId>`. */
  jumpPathBuilder?: (msg: Message) => string;
}

/* ─── Sort label catalog ────────────────────────────────────────────────── */

interface SortChoice {
  label: string;
  sortBy: SearchFilters["sortBy"];
  sortOrder: SearchFilters["sortOrder"];
}

const SORT_CHOICES: SortChoice[] = [
  { label: "Newest", sortBy: "timestamp", sortOrder: "desc" },
  { label: "Oldest", sortBy: "timestamp", sortOrder: "asc" },
  { label: "Most Relevant", sortBy: "relevance", sortOrder: "desc" },
];

function activeSortLabel(f: SearchFilters): string {
  return (
    SORT_CHOICES.find((c) => c.sortBy === f.sortBy && c.sortOrder === f.sortOrder)?.label ??
    "Newest"
  );
}

/* ─── Component ─────────────────────────────────────────────────────────── */

export default function SearchResultsPane({
  guildId,
  channels,
  filters,
  onClose,
  onChangeFilters,
  onOpenFilters,
  searchUrl,
  jumpPathBuilder,
}: Props) {
  const router = useRouter();
  const [sortOpen, setSortOpen] = React.useState(false);
  const sortWrapRef = React.useRef<HTMLDivElement | null>(null);

  // Fire the search GET. The endpoint URL embeds every filter as query
  // string so SWR re-fetches automatically when any chip / sort toggles.
  // Caller can override the URL entirely (used by the DM consumer to hit
  // the channel-scoped endpoint instead of the guild-scoped one).
  const url =
    searchUrl ??
    (guildId != null ? MESSAGE_SEARCH_ENDPOINTS.search(guildId, filters) : null);
  const { data, isLoading, error } = useSWR<MessageSearchResponse>(url, fetcher);

  const total = data?.total_results ?? 0;
  const hits: Message[] = React.useMemo(() => {
    if (!data) return [];
    return data.messages.flatMap((block) => block); // single-msg blocks today
  }, [data]);

  // Group hits by channel for the section dividers in the pane.
  const grouped = React.useMemo(() => {
    const map = new Map<number, Message[]>();
    for (const m of hits) {
      const list = map.get(m.channel_id) ?? [];
      list.push(m);
      map.set(m.channel_id, list);
    }
    return [...map.entries()];
  }, [hits]);

  const channelById = React.useMemo(() => {
    const map = new Map<number, Channel>();
    for (const c of channels ?? []) map.set(c.channel_id, c);
    return map;
  }, [channels]);

  // Close the sort menu on outside-click.
  React.useEffect(() => {
    if (!sortOpen) return;
    function onDown(e: PointerEvent) {
      if (!sortWrapRef.current?.contains(e.target as Node)) setSortOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [sortOpen]);

  /** Navigate to the result message and dispatch the same jump event the
   *  pinned-messages popover uses, so MessageList highlights + scrolls. */
  function jumpTo(msg: Message) {
    const path =
      jumpPathBuilder?.(msg) ??
      (guildId != null ? `/channels/${guildId}/${msg.channel_id}` : null);
    if (path) router.push(path);
    // Same event the PinnedMessagesPopover dispatches — MessageList listens
    // for it to flip its scroll lock and the "Viewing older / Jump to
    // present" pill state.
    window.dispatchEvent(
      new CustomEvent("discord:jumped-to-message", {
        detail: { messageId: msg.message_id, channelId: msg.channel_id },
      }),
    );
  }

  return (
    <aside className={styles.pane} aria-label="Search Results">
      <header className={styles.header}>
        <span className={styles.count}>
          {isLoading ? "Searching…" : `${total} Result${total === 1 ? "" : "s"}`}
        </span>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.headerBtn}
            aria-label="Filters"
            onClick={onOpenFilters}
          >
            <SlidersIcon width={16} height={16} className={styles.btnGlyph} />
            <span>Filters</span>
          </button>
          <div ref={sortWrapRef} className={styles.sortWrap}>
            <button
              type="button"
              className={styles.headerBtn}
              aria-haspopup="menu"
              aria-expanded={sortOpen}
              onClick={() => setSortOpen((v) => !v)}
            >
              <SortIcon width={16} height={16} className={styles.btnGlyph} />
              <span>Sort</span>
              <ChevronDownIcon width={12} height={12} className={styles.btnChevron} />
            </button>
            {sortOpen ? (
              <ul className={styles.sortMenu} role="menu">
                {SORT_CHOICES.map((c) => {
                  const active = c.label === activeSortLabel(filters);
                  return (
                    <li key={c.label}>
                      <button
                        type="button"
                        className={styles.sortItem}
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          onChangeFilters({
                            ...filters,
                            sortBy: c.sortBy,
                            sortOrder: c.sortOrder,
                            offset: 0,
                          });
                          setSortOpen(false);
                        }}
                      >
                        <span>{c.label}</span>
                        <span className={`${styles.radio} ${active ? styles.radioOn : ""}`}>
                          {active ? <span className={styles.radioDot} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Close search results"
            onClick={onClose}
          >
            <CloseIcon width={16} height={16} />
          </button>
        </div>
      </header>

      <div className={styles.body}>
        {error ? (
          <div className={styles.empty}>Search failed. Try again.</div>
        ) : isLoading && hits.length === 0 ? (
          <div className={styles.empty}>Searching…</div>
        ) : total === 0 ? (
          <div className={styles.empty}>No results.</div>
        ) : (
          grouped.map(([channelId, msgs]) => {
            const ch = channelById.get(channelId);
            const Icon = ch ? channelTypeIcon(ch.type) : HashtagIcon;
            return (
              <section key={channelId} className={styles.group}>
                <header className={styles.groupHeader}>
                  <span className={styles.groupChannel}>
                    <Icon width={16} height={16} className={styles.groupChannelIcon} />
                    <span>{ch?.name ?? `channel-${channelId}`}</span>
                  </span>
                  <span className={styles.groupKind}>
                    {ch?.type ? prettyChannelKind(ch.type) : "Channel"}
                  </span>
                </header>
                <ul className={styles.results}>
                  {msgs.map((m) => (
                    <ResultRow
                      key={m.message_id}
                      msg={m}
                      query={filters.content}
                      onJump={() => jumpTo(m)}
                    />
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </aside>
  );
}

/* ─── Single result row ─────────────────────────────────────────────────── */

function ResultRow({
  msg,
  query,
  onJump,
}: {
  msg: Message;
  query: string;
  onJump: () => void;
}) {
  const displayName = msg.author?.display_name || msg.author?.username || "Unknown";
  return (
    <li className={styles.row}>
      <button
        type="button"
        className={styles.rowBtn}
        onClick={onJump}
        aria-label={`Jump to message from ${displayName}`}
      >
        <Avatar
          src={msg.author?.avatar_url ?? null}
          alt={displayName}
          size={40}
          seed={msg.user_id}
        />
        <div className={styles.rowContent}>
          <div className={styles.rowHead}>
            <span className={styles.rowName}>{displayName}</span>
            <span className={styles.rowTime}>{formatRelativeTime(msg.created_at)}</span>
          </div>
          <div className={styles.rowBody}>{highlightMatch(msg.content ?? "", query)}</div>
        </div>
        <span className={styles.jumpHint} aria-hidden="true">
          Jump
        </span>
      </button>
    </li>
  );
}

/* ─── Helpers ───────────────────────────────────────────────────────────── */

function channelTypeIcon(type: string) {
  if (VOICE_TYPES.has(type) || FORUM_TYPES.has(type)) return HashtagIcon;
  return HashtagIcon;
}

function prettyChannelKind(type: string): string {
  if (VOICE_TYPES.has(type)) return "Voice channels";
  if (FORUM_TYPES.has(type)) return "Forum channels";
  return "Text channels";
}

/** Wrap every case-insensitive occurrence of `query` in <mark> so it renders
 *  with the yellow/amber highlight. Empty query → text passes through. */
function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query || !text) return text;
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let idx = lower.indexOf(q);
  while (idx >= 0) {
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(
      <mark key={`m-${idx}`} className={styles.match}>
        {text.slice(idx, idx + q.length)}
      </mark>,
    );
    i = idx + q.length;
    idx = lower.indexOf(q, i);
  }
  if (i < text.length) parts.push(text.slice(i));
  return parts;
}
