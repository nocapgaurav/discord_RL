"use client";

import { useCallback } from "react";
import useSWR from "swr";
import { GUILD_FOLDER_ENDPOINTS } from "@/api/endpoints";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import type { GuildFolderEntry, GuildFoldersResponse } from "./types";

interface UseGuildFolders {
  entries: GuildFolderEntry[];
  isLoading: boolean;
  /** Optimistically update + PATCH the new arrangement. Reverts on failure. */
  commit: (next: GuildFolderEntry[]) => Promise<void>;
}

/**
 * SWR-backed loader for the server-rail arrangement. The PATCH path uses
 * optimistic update — drops always feel instant, and we revert to server
 * truth if the request fails (e.g. 422 on a stale guild_id reference).
 */
export function useGuildFolders(): UseGuildFolders {
  const { data, isLoading, mutate } = useSWR<GuildFoldersResponse>(
    GUILD_FOLDER_ENDPOINTS.list,
    fetcher,
  );
  const entries = data?.entries ?? [];

  const commit = useCallback(
    async (next: GuildFolderEntry[]) => {
      const optimistic: GuildFoldersResponse = { entries: next };
      try {
        await mutate(
          async () => {
            // `mutationFetcher` does the JSON.stringify itself — pass the
            // object directly. Pre-stringifying would double-encode (string
            // wrapped in quotes) and FastAPI would 422 the request body.
            const body: GuildFoldersResponse = await mutationFetcher(
              GUILD_FOLDER_ENDPOINTS.update,
              { method: "PATCH", body: { entries: next } },
            );
            return body;
          },
          {
            optimisticData: optimistic,
            rollbackOnError: true,
            populateCache: true,
            revalidate: false,
          },
        );
      } catch {
        // SWR has already rolled back; force a revalidation to be safe.
        await mutate();
      }
    },
    [mutate],
  );

  return { entries, isLoading, commit };
}
