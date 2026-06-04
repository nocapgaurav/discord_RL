"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";

export type StickerFormat = "png" | "apng" | "lottie" | "gif";

export interface StickerEntry {
  id: string;
  name: string;
  tags: string;
  description: string;
  format_type: number;
  format: StickerFormat;
  /** Local public path, e.g. `/stickers/<id>.json`. */
  asset: string;
}

export interface StickerPackEntry {
  id: string;
  name: string;
  description: string;
  cover_sticker_id: string | null;
  stickers: StickerEntry[];
}

/**
 * Loads the baked sticker catalog (public/stickers/sticker-packs.json, built by
 * `scripts/build-stickers.mjs`). All assets are local — no runtime CDN.
 */
export function useStickerData(): { packs: StickerPackEntry[]; isLoading: boolean } {
  const { data, isLoading } = useSWR<StickerPackEntry[]>(
    "/stickers/sticker-packs.json",
    fetcher,
  );
  return { packs: data ?? [], isLoading };
}
