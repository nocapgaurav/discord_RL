"use client";

/**
 * Fetches every guild's custom stickers in a single batched SWR call so the
 * Expression Picker's sticker tab can render per-server sections — active
 * guild usable, other guilds locked behind the Nitro upsell.
 *
 * Mirrors `lib/useServerEmojis.ts`. See that file for the rationale on the
 * single-key batching strategy.
 */

import { useMemo } from "react";
import useSWR from "swr";

import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Guild } from "@/lib/discord";
import { fetcher } from "@/lib/fetcher";

/** Wire shape — mirrors `StickerResponse` in `backend/app/schemas/expressions.py`. */
export interface ServerSticker {
  sticker_id: number;
  server_id: number | null;
  pack_id: number | null;
  name: string;
  description: string | null;
  tags: string | null;
  format_type: "png" | "apng" | "lottie" | "gif";
  type: "standard" | "guild";
  asset_url: string;
  available: number;
  uploader_id: number | null;
  sort_value: number | null;
  created_at: string;
}

export interface GuildStickerGroup {
  guild: Guild;
  stickers: ServerSticker[];
}

/** Fetches `/api/guilds/{id}/stickers` for every guild and groups the result. */
export function useServerStickers(guilds: Guild[]): {
  groups: GuildStickerGroup[];
  isLoading: boolean;
} {
  const sortedIds = useMemo(() => {
    return guilds.map((g) => g.server_id).sort((a, b) => a - b);
  }, [guilds]);
  const swrKey =
    sortedIds.length > 0 ? `server-stickers:${sortedIds.join(",")}` : null;

  const { data, isLoading } = useSWR<GuildStickerGroup[]>(swrKey, async () => {
    const byId = new Map(guilds.map((g) => [g.server_id, g] as const));
    const results = await Promise.all(
      sortedIds.map(async (id) => {
        try {
          const stickers = await fetcher<ServerSticker[]>(GUILD_ENDPOINTS.stickers(id));
          return { id, stickers };
        } catch {
          // A single guild's failure shouldn't blank the whole picker —
          // fall back to an empty list for that guild.
          return { id, stickers: [] as ServerSticker[] };
        }
      }),
    );
    return results
      .map(({ id, stickers }) => {
        const guild = byId.get(id);
        return guild ? { guild, stickers } : null;
      })
      .filter((g): g is GuildStickerGroup => g !== null);
  });

  return { groups: data ?? [], isLoading: Boolean(isLoading) };
}
