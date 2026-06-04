"use client";

import { useMemo } from "react";
import useSWR, { mutate } from "swr";
import { fetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS, RELATIONSHIP_ENDPOINTS } from "@/api/endpoints";

/** One row from `GET /users/@me/nicknames` (matches backend `FriendNicknameEntry`). */
export interface FriendNicknameEntry {
  target_id: number;
  /** DM main-name friend nickname (null when only a server nickname is set). */
  nickname: string | null;
  /** Server whose nickname feeds the "AKA" label. */
  source_server_id: number | null;
  source_server_name: string | null;
  /** The target's server nickname in the source server — the "AKA" value. */
  source_server_nickname: string | null;
}

/** Per-target nickname provenance for the DM header (main slot + "AKA" label). */
export interface FriendNicknameMeta {
  /** DM main-name friend nickname (null when only a server nickname is set). */
  nickname: string | null;
  sourceServerId: number | null;
  /** Source server name — the "AKA" tooltip. */
  sourceServerName: string | null;
  /** The target's server nickname in the source server — shown after "AKA". */
  sourceServerNickname: string | null;
}

/** Minimal shape of a user the DM surfaces render a name for. */
interface NamedUser {
  user_id?: number;
  display_name?: string | null;
  username?: string | null;
}

/**
 * Revalidate every cache a friend-nickname change affects. The personal
 * nickname is overlaid onto the user's display name in the DM list, DM header,
 * group-DM member names, and DM message authors — all of which read the bulk
 * nickname map plus the DM channel list. Call after a PUT/DELETE on a nickname.
 */
export function invalidateFriendNicknames(targetId?: number): void {
  void mutate(RELATIONSHIP_ENDPOINTS.nicknames);
  if (targetId !== undefined) void mutate(RELATIONSHIP_ENDPOINTS.nickname(targetId));
  // The DM list itself doesn't carry the nickname, but DM rows re-resolve their
  // name from the bulk map; revalidating keeps the sidebar in sync on next read.
  void mutate(DM_CHANNEL_ENDPOINTS.list);
}

/**
 * The current user's friend-nickname map: `userId → private nickname`.
 *
 * Backed by a single shared SWR subscription on `GET /users/@me/nicknames`, so
 * every DM surface resolves "what alias did I give this user" from one fetch
 * (no per-conversation N+1). The nickname is shown only in the author's own DMs
 * — never in servers — so server surfaces simply don't call this hook.
 */
export function useFriendNicknames(): {
  /** userId → DM main-name friend nickname (only rows with a friend nickname). */
  nicknames: Map<number, string>;
  /** userId → full provenance (friend nick + source-server "AKA" nick + tooltip).
   *  Has an entry whenever EITHER a friend nick or a server nick is set. */
  nicknameMeta: Map<number, FriendNicknameMeta>;
  isLoading: boolean;
} {
  const { data, isLoading } = useSWR<FriendNicknameEntry[]>(
    RELATIONSHIP_ENDPOINTS.nicknames,
    fetcher,
  );
  const { nicknames, nicknameMeta } = useMemo(() => {
    const m = new Map<number, string>();
    const meta = new Map<number, FriendNicknameMeta>();
    for (const row of data ?? []) {
      // Only the friend nickname overlays the main name slot; a row that exists
      // solely for the server-nick "AKA" link has null `nickname` → skip the map.
      if (row.nickname) m.set(row.target_id, row.nickname);
      meta.set(row.target_id, {
        nickname: row.nickname,
        sourceServerId: row.source_server_id,
        sourceServerName: row.source_server_name,
        sourceServerNickname: row.source_server_nickname,
      });
    }
    return { nicknames: m, nicknameMeta: meta };
  }, [data]);
  return { nicknames, nicknameMeta, isLoading };
}

/**
 * Resolve the name to show for a user **in a DM context**: the current user's
 * private friend nickname if one is set, otherwise the user's display name
 * (then username). Server surfaces must NOT use this — they show the server
 * nickname / display name instead.
 *
 * @param user      the user being named (needs `user_id`, `display_name`/`username`)
 * @param nicknames the map from {@link useFriendNicknames}
 * @param fallback  optional explicit fallback when `user` has no name fields
 */
export function resolveDmName(
  user: NamedUser | null | undefined,
  nicknames: Map<number, string>,
  fallback = "Unknown",
): string {
  const base = user?.display_name ?? user?.username ?? fallback;
  if (user?.user_id === undefined) return base;
  return nicknames.get(user.user_id) ?? base;
}

/** Like {@link resolveDmName} but takes an explicit id + base name (for surfaces
 *  that already computed the display name, e.g. a message author). */
export function resolveDmNameById(
  userId: number | undefined,
  baseName: string,
  nicknames: Map<number, string>,
): string {
  if (userId === undefined) return baseName;
  return nicknames.get(userId) ?? baseName;
}
