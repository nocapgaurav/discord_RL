"use client";

import useSWR from "swr";
import { fetcher } from "./fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";

export interface CurrentUser {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

/**
 * Resolves the signed-in user via `/api/users/@me` (backed by
 * `settings.current_user_id`). SWR dedupes — multiple consumers share one
 * request.
 */
export function useCurrentUser(): { user: CurrentUser | undefined; userId: number | undefined } {
  const { data } = useSWR<CurrentUser>(USER_ENDPOINTS.me, fetcher);
  return { user: data, userId: data?.user_id };
}
