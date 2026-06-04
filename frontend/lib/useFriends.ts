"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { RELATIONSHIP_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import { useCurrentUser } from "@/lib/useCurrentUser";

interface Relationship {
  user_id1: number;
  user_id2: number;
  status: string;
}

/** A hydrated friend row (subset of the user record the friend pickers render). */
export interface FriendRow {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

/**
 * Resolve the current user's **accepted** friends, hydrated to user rows.
 *
 * Encapsulates the `relationships → filter accepted → byIds` SWR chain shared by
 * every friend-picker (Group DM create / invite, server invite modal). Pass
 * `excludeIds` to drop friends already in the target (e.g. existing group-DM
 * members) from the result.
 *
 * @returns `friends` — hydrated rows (empty until both requests resolve);
 *          `friendIds` — the accepted-friend ids after exclusion (drives the
 *          "you can add N more" caps callers compute).
 */
export function useFriends(excludeIds?: readonly number[]): {
  friends: FriendRow[];
  friendIds: number[];
} {
  const { userId: currentUserId } = useCurrentUser();
  const { data: rels } = useSWR<Relationship[]>(RELATIONSHIP_ENDPOINTS.list, fetcher);

  const friendIds = useMemo(() => {
    if (!rels || currentUserId === undefined) return [];
    const exclude = new Set(excludeIds ?? []);
    const ids: number[] = [];
    for (const r of rels) {
      if (r.status !== "accepted") continue;
      const other = r.user_id1 === currentUserId ? r.user_id2 : r.user_id1;
      if (!exclude.has(other)) ids.push(other);
    }
    return ids;
  }, [rels, currentUserId, excludeIds]);

  const { data: users } = useSWR<FriendRow[]>(
    friendIds.length > 0 ? USER_ENDPOINTS.byIds(friendIds) : null,
    fetcher,
  );

  return { friends: users ?? [], friendIds };
}
