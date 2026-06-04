"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { BAN_ENDPOINTS } from "@/api/endpoints";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import Button from "@/components/common/Button";
import SearchInput from "@/components/common/SearchInput";
import EmptyState from "@/components/common/EmptyState";
import BanDetailDialog from "./BanDetailDialog";
import BanRow from "./BanRow";
import BansEmptyState from "./BansEmptyState";
import type { Ban } from "./types";
import styles from "./BansSection.module.css";

interface Props {
  guildId: number;
}

/**
 * Server Settings → Moderation → Bans. Shows the guild's ban list with a
 * search-by-username/user-id input. Click a row to open the centred
 * `BanDetailDialog` and (optionally) revoke the ban.
 *
 * The list is keyed by the active `query` so SWR caches every distinct
 * filter; revoking mutates both the unfiltered list and the active filtered
 * list so the row disappears immediately regardless of the current filter.
 */
export default function BansSection({ guildId }: Props) {
  const [searchValue, setSearchValue] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [selected, setSelected] = useState<Ban | null>(null);
  const [revoking, setRevoking] = useState(false);

  // Debounce typing → activeQuery (250 ms). The Search button + Enter key
  // also push immediately via `commitSearch`.
  useEffect(() => {
    const t = window.setTimeout(() => setActiveQuery(searchValue.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchValue]);

  const listKey = useMemo(
    () =>
      activeQuery
        ? BAN_ENDPOINTS.listSearch(guildId, activeQuery)
        : BAN_ENDPOINTS.list(guildId),
    [guildId, activeQuery],
  );

  const { data, error, isLoading, mutate: mutateList } = useSWR<Ban[]>(listKey, fetcher);
  const bans = data ?? [];

  const commitSearch = useCallback(() => {
    setActiveQuery(searchValue.trim());
  }, [searchValue]);

  const handleRevoke = useCallback(
    async (ban: Ban) => {
      if (revoking) return;
      setRevoking(true);
      try {
        await mutationFetcher(BAN_ENDPOINTS.revoke(guildId, ban.user_id), {
          method: "DELETE",
        });
        await mutateList();
        // Also refresh the unfiltered list (active query may have hidden the
        // row already, but the cache should drop it everywhere).
        if (activeQuery) {
          await globalMutate(BAN_ENDPOINTS.list(guildId));
        }
        setSelected(null);
      } finally {
        setRevoking(false);
      }
    },
    [activeQuery, guildId, mutateList, revoking],
  );

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <h2 className={styles.title}>Server Ban List</h2>
        <p className={styles.description}>
          Bans by default are by account and IP. A user can circumvent an IP
          ban by using a proxy. Ban circumvention can be made very hard by
          enabling phone verification in{" "}
          <span className={styles.descriptionLink}>Moderation</span>.
        </p>
        <div className={styles.searchRow}>
          <div className={styles.searchInputWrap}>
            <SearchInput
              value={searchValue}
              onChange={setSearchValue}
              onSubmit={commitSearch}
              placeholder="Search Bans by User Id or Username"
              ariaLabel="Search Bans by User Id or Username"
            />
          </div>
          <Button
            variant="primary"
            className={styles.searchButton}
            onClick={commitSearch}
          >
            Search
          </Button>
        </div>
      </div>

      <div className={styles.listCard}>
        <div className={styles.scroller}>
          {error ? (
            <EmptyState
              title="Couldn't load bans"
              body="Something went wrong loading the ban list. Please try again."
            />
          ) : bans.length === 0 && !isLoading ? (
            <BansEmptyState />
          ) : (
            bans.map((ban) => (
              <BanRow key={ban.ban_id} ban={ban} onSelect={setSelected} />
            ))
          )}
        </div>
      </div>

      {selected != null && (
        <BanDetailDialog
          ban={selected}
          busy={revoking}
          onClose={() => setSelected(null)}
          onRevoke={handleRevoke}
        />
      )}
    </div>
  );
}

