"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";

export interface GifEntry {
  name: string;
  slug: string;
  /** Local public path, e.g. `/gifs/no.webm`. */
  asset: string;
  type: "video" | "image";
}

/**
 * Loads the baked GIF catalog (public/gifs/gif-data.json, built by
 * `scripts/build-gifs.mjs`). Discord's GIF tab is Tenor-backed and live; we
 * bake a curated set so nothing hits a third-party CDN at runtime.
 */
export function useGifData(): { gifs: GifEntry[]; isLoading: boolean } {
  const { data, isLoading } = useSWR<GifEntry[]>("/gifs/gif-data.json", fetcher);
  return { gifs: data ?? [], isLoading };
}
