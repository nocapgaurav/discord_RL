"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";

export interface EmojiEntry {
  char: string;
  code: string;
  name: string;
  slug: string;
}
export interface EmojiCategory {
  name: string;
  slug: string;
  emojis: EmojiEntry[];
}

interface EmojiData {
  categories: EmojiCategory[];
  /** slug (`:thumbs_up:`) → emoji char. */
  bySlug: Map<string, string>;
  /** all entries flattened, for search. */
  all: EmojiEntry[];
}

/**
 * Loads the generated emoji dataset (public/emoji/emoji-data.json) once and
 * builds lookup maps. SWR dedupes the fetch across every consumer.
 */
export function useEmojiData(): EmojiData {
  const { data } = useSWR<EmojiCategory[]>("/emoji/emoji-data.json", fetcher);
  return useMemo(() => {
    const categories = data ?? [];
    const bySlug = new Map<string, string>();
    const all: EmojiEntry[] = [];
    for (const cat of categories) {
      for (const e of cat.emojis) {
        all.push(e);
        if (!bySlug.has(e.slug)) bySlug.set(e.slug, e.char);
      }
    }
    return { categories, bySlug, all };
  }, [data]);
}

/** Substring search over slug + name, capped. */
export function searchEmoji(all: EmojiEntry[], query: string, limit = 12): EmojiEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: EmojiEntry[] = [];
  for (const e of all) {
    if (e.slug.includes(q) || e.name.includes(q)) {
      out.push(e);
      if (out.length >= limit) break;
    }
  }
  return out;
}
