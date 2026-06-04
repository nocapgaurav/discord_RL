"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";

export interface KaomojiCategory {
  name: string;
  slug: string;
  kaomojis: string[];
}

/**
 * Loads the baked kaomoji catalog (public/kaomoji/kaomoji-data.json). Kaomoji
 * are a fixed, static text set — no scraping, no CDN.
 */
export function useKaomojiData(): { categories: KaomojiCategory[]; isLoading: boolean } {
  const { data, isLoading } = useSWR<KaomojiCategory[]>(
    "/kaomoji/kaomoji-data.json",
    fetcher,
  );
  return { categories: data ?? [], isLoading };
}
