"use client";

import { useMemo } from "react";
import useSWR, { mutate } from "swr";
import { fetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS, RELATIONSHIP_ENDPOINTS } from "@/api/endpoints";

/**
 * Revalidate every SWR cache that a block/unblock action affects, so the UI
 * updates consistently no matter where the action was triggered (DM header,
 * DM context menu, message context menu, profile pane):
 *
 * - `blocksList` — drives the message-feed collapse of a blocked author's
 *   messages (consumed via {@link useBlockedUsers}).
 * - `DM_CHANNEL_ENDPOINTS.list` — carries the derived `recipient_relationship`
 *   the DM composer / welcome-intro buttons / right-side profile pane render
 *   against.
 * - `RELATIONSHIP_ENDPOINTS.list` — the friends/relationships list.
 *
 * Before this helper existed, each call site invalidated a different subset,
 * so blocking from one place updated the messages but not the composer (or
 * vice-versa). Always call this after a block/unblock mutation.
 */
export function invalidateBlockState(): void {
  void mutate(RELATIONSHIP_ENDPOINTS.blocksList);
  void mutate(DM_CHANNEL_ENDPOINTS.list);
  void mutate(RELATIONSHIP_ENDPOINTS.list);
}

/** One row from `GET /users/@me/blocks` (matches the backend `BlockedUserResponse`). */
export interface BlockedUser {
  blocked_id: number;
  created_at: string;
}

/** One row from `GET /users/@me/ignores` (matches the backend `IgnoredUserResponse`). */
export interface IgnoredUser {
  ignored_id: number;
  created_at: string;
}

interface RelationshipSet {
  /** Set of target user ids (stable until the underlying data changes). */
  ids: Set<number>;
  /** id → `created_at` of the relationship row. A fresh block/ignore (after an
   *  unblock/unignore) gets a new timestamp, so callers can treat re-blocking as
   *  a distinct event. */
  createdAt: Map<number, string>;
  isLoading: boolean;
  mutate: () => Promise<unknown>;
}

/** Shared SWR subscription that resolves a relationship endpoint into a
 *  `Set<number>` of target user ids (+ a id→created_at map), keyed off whichever
 *  id field the row uses (`blocked_id` / `ignored_id`). */
function useRelationshipIdSet(
  endpoint: string,
  idField: "blocked_id" | "ignored_id",
): RelationshipSet {
  const { data, isLoading, mutate } = useSWR<Record<string, number | string>[]>(
    endpoint,
    fetcher,
  );
  const ids = useMemo(
    () => new Set((data ?? []).map((row) => row[idField] as number)),
    [data, idField],
  );
  const createdAt = useMemo(() => {
    const m = new Map<number, string>();
    for (const row of data ?? []) m.set(row[idField] as number, String(row.created_at));
    return m;
  }, [data, idField]);
  return { ids, createdAt, isLoading, mutate: () => mutate() };
}

/**
 * The set of user ids the current user has **blocked**.
 *
 * Backed by a single shared SWR subscription on `GET /users/@me/blocks`, so
 * message lists can collapse runs of messages from blocked authors into a
 * "N blocked messages — Show" divider. `mutate` revalidates after a
 * block/unblock action.
 */
export function useBlockedUsers(): {
  blockedIds: Set<number>;
  /** blocked user id → block `created_at` (changes on re-block). */
  blockedAt: Map<number, string>;
  isLoading: boolean;
  mutate: () => Promise<unknown>;
} {
  const { ids, createdAt, isLoading, mutate } = useRelationshipIdSet(
    RELATIONSHIP_ENDPOINTS.blocksList,
    "blocked_id",
  );
  return { blockedIds: ids, blockedAt: createdAt, isLoading, mutate };
}

/**
 * The set of user ids the current user has **ignored** (softer than block — the
 * other user can still message you). Drives the "N ignored messages — Show"
 * divider, mirroring blocks.
 */
export function useIgnoredUsers(): {
  ignoredIds: Set<number>;
  isLoading: boolean;
  mutate: () => Promise<unknown>;
} {
  const { ids, isLoading, mutate } = useRelationshipIdSet(
    RELATIONSHIP_ENDPOINTS.ignoresList,
    "ignored_id",
  );
  return { ignoredIds: ids, isLoading, mutate };
}
