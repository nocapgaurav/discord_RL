"use client";

import type { SearchFilters } from "@/lib/discord";

/* Per-channel recent-search history for the channel-header search dropdown.
   Mirrors the lib/recentEmoji.ts persistence pattern (localStorage, capped,
   most-recent-first), but keyed per (guild, channel) so each channel keeps its
   own recent-search list. */

const KEY_PREFIX = "rl_search_history:";
const CAP = 25;

/** A single display chunk of a stored search, resolved to a label at save
 *  time so rendering the history list never needs to re-fetch members or
 *  channels. */
export interface HistoryToken {
  kind: "from" | "in" | "mentions" | "has" | "text";
  label: string;
  /** For `in:` tokens — the channel's type + thread flag, so the chip can
   *  pick the matching glyph (thread / voice / forum / hashtag). */
  channelType?: string;
  isThread?: boolean;
}

/** One recent-search entry: the exact filters to re-run, plus the pre-rendered
 *  display tokens. `id` is a deterministic signature of the filters so the same
 *  search de-dupes (moves to front) instead of stacking. */
export interface SearchHistoryEntry {
  id: string;
  filters: SearchFilters;
  tokens: HistoryToken[];
}

function keyFor(guildId: number, channelId: number): string {
  return `${KEY_PREFIX}${guildId}:${channelId}`;
}

/** Deterministic signature of the meaningful filter fields — drives de-dup. */
function signature(f: SearchFilters): string {
  return JSON.stringify({
    c: f.content.trim(),
    a: [...f.authorIds].sort((x, y) => x - y),
    ch: [...f.channelIds].sort((x, y) => x - y),
    h: [...f.hasTypes].sort(),
    m: [...f.mentionIds].sort((x, y) => x - y),
    before: f.before ?? null,
    after: f.after ?? null,
    during: f.during ?? null,
    pinned: f.pinned ?? null,
  });
}

/** Read a channel's search history (most-recent first). */
export function getSearchHistory(
  guildId: number,
  channelId: number,
): SearchHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(keyFor(guildId, channelId));
    return raw ? (JSON.parse(raw) as SearchHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

/** Record a search — moves it to the front, capped at CAP entries. No-op when
 *  there are no display tokens (e.g. a date-only filter we don't render). */
export function pushSearchHistory(
  guildId: number,
  channelId: number,
  filters: SearchFilters,
  tokens: HistoryToken[],
): void {
  if (typeof window === "undefined" || tokens.length === 0) return;
  try {
    const id = signature(filters);
    const entry: SearchHistoryEntry = { id, filters, tokens };
    const next = [
      entry,
      ...getSearchHistory(guildId, channelId).filter((e) => e.id !== id),
    ].slice(0, CAP);
    window.localStorage.setItem(keyFor(guildId, channelId), JSON.stringify(next));
  } catch {
    /* storage unavailable — non-fatal */
  }
}

/** Wipe a channel's search history (the trash button in the dropdown header). */
export function clearSearchHistory(guildId: number, channelId: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(keyFor(guildId, channelId));
  } catch {
    /* storage unavailable — non-fatal */
  }
}
