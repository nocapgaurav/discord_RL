"use client";

/**
 * Fetches every guild's custom emojis in a single batched SWR call so the
 * Expression Picker can render per-server sections.
 *
 * The picker shows the active guild's emojis as **usable** and every other
 * guild's emojis as **locked** (Nitro upsell in the live Discord). One SWR
 * key — `server-emojis:<sorted-ids>` — covers the whole picker payload so we
 * don't pay N useSWR calls inside a render loop.
 *
 * Volume: tiny. A typical clone-server has ≤ 50 emojis; even with 30 guilds
 * that's a few hundred rows, well under the perf bar.
 */

import { useMemo } from "react";
import useSWR from "swr";

import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Guild } from "@/lib/discord";
import { fetcher } from "@/lib/fetcher";

/** Wire shape — mirrors `EmojiResponse` in `backend/app/schemas/expressions.py`. */
export interface ServerEmoji {
  emoji_id: number;
  server_id: number;
  name: string;
  image_url: string;
  is_animated: number;
  available: number;
  uploader_id: number | null;
  created_at: string;
}

export interface GuildEmojiGroup {
  guild: Guild;
  emojis: ServerEmoji[];
}

/** Fetches `/api/guilds/{id}/emojis` for every guild and groups the result. */
export function useServerEmojis(guilds: Guild[]): {
  groups: GuildEmojiGroup[];
  isLoading: boolean;
} {
  // SWR key is derived from the sorted id list so two equivalent guild arrays
  // map to the same cache entry. `null` skips the fetch entirely (initial
  // load, no guilds).
  const sortedIds = useMemo(() => {
    return guilds.map((g) => g.server_id).sort((a, b) => a - b);
  }, [guilds]);
  const swrKey = sortedIds.length > 0 ? `server-emojis:${sortedIds.join(",")}` : null;

  const { data, isLoading } = useSWR<GuildEmojiGroup[]>(swrKey, async () => {
    const byId = new Map(guilds.map((g) => [g.server_id, g] as const));
    const results = await Promise.all(
      sortedIds.map(async (id) => {
        try {
          const emojis = await fetcher<ServerEmoji[]>(GUILD_ENDPOINTS.emojis(id));
          return { id, emojis };
        } catch {
          // A single guild's failure shouldn't blank the whole picker —
          // fall back to an empty list for that guild.
          return { id, emojis: [] as ServerEmoji[] };
        }
      }),
    );
    return results
      .map(({ id, emojis }) => {
        const guild = byId.get(id);
        return guild ? { guild, emojis } : null;
      })
      .filter((g): g is GuildEmojiGroup => g !== null);
  });

  return { groups: data ?? [], isLoading: Boolean(isLoading) };
}
