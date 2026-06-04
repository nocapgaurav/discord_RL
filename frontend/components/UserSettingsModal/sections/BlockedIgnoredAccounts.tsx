"use client";

import React, { useMemo } from "react";
import useSWR from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { RELATIONSHIP_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import {
  useBlockedUsers,
  useIgnoredUsers,
  invalidateBlockState,
} from "@/lib/useBlockedUsers";
import Avatar from "@/components/common/Avatar";
import { BlockIcon, EyeSlashIcon } from "@/components/icons";
import styles from "../UserSettingsModal.module.css";

interface AccountRow {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

type IconComponent = React.ComponentType<{ width?: number; height?: number; className?: string }>;

/**
 * "Accounts You've Blocked or Ignored" section of Content & Social settings.
 * Renders a "Blocked accounts" card and/or an "Ignored accounts" card, each
 * listing the affected users with an Unblock / Unignore action. The whole
 * section is omitted when the user has neither blocked nor ignored anyone.
 */
export default function BlockedIgnoredAccounts() {
  const { blockedIds } = useBlockedUsers();
  const { ignoredIds, mutate: mutateIgnores } = useIgnoredUsers();

  // Hydrate every blocked/ignored id to a user row in one request.
  const allIds = useMemo(
    () => Array.from(new Set([...blockedIds, ...ignoredIds])).sort((a, b) => a - b),
    [blockedIds, ignoredIds],
  );
  const { data: users } = useSWR<AccountRow[]>(
    allIds.length > 0 ? USER_ENDPOINTS.byIds(allIds) : null,
    fetcher,
  );
  const byId = useMemo(() => {
    const m = new Map<number, AccountRow>();
    for (const u of users ?? []) m.set(u.user_id, u);
    return m;
  }, [users]);

  const blocked = useMemo(
    () => [...blockedIds].map((id) => byId.get(id)).filter(Boolean) as AccountRow[],
    [blockedIds, byId],
  );
  const ignored = useMemo(
    () => [...ignoredIds].map((id) => byId.get(id)).filter(Boolean) as AccountRow[],
    [ignoredIds, byId],
  );

  // Section is entirely absent when there's nothing blocked or ignored.
  if (blockedIds.size === 0 && ignoredIds.size === 0) return null;

  const unblock = async (id: number) => {
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unblock(id), { method: "DELETE" });
      // Revalidate the full block-affected set (not just blocksList) so an open
      // DM with this user re-enables its composer and un-collapses the feed.
      invalidateBlockState();
    } catch (err) {
      // Keep the row; surface the failure rather than a misleading optimistic drop.
      console.error("Failed to unblock user", id, err);
    }
  };
  const unignore = async (id: number) => {
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unignore(id), { method: "DELETE" });
      void mutateIgnores();
    } catch (err) {
      console.error("Failed to unignore user", id, err);
    }
  };

  return (
    <section>
      <h3 className={styles.csSectionTitle}>Accounts You&apos;ve Blocked or Ignored</h3>
      <p className={styles.biSectionDesc}>
        You&apos;re in control. To compare your options for reducing unwanted interactions,{" "}
        <span className={`${styles.csLinkBtn} ${styles.csLinkDisabled}`}>
          explore our feature guide
        </span>
      </p>

      {blockedIds.size > 0 && (
        <AccountsCard
          icon={BlockIcon}
          title="Blocked accounts"
          count={blockedIds.size}
          rows={blocked}
          actionLabel="Unblock"
          onAction={unblock}
        />
      )}
      {ignoredIds.size > 0 && (
        <AccountsCard
          icon={EyeSlashIcon}
          title="Ignored accounts"
          count={ignoredIds.size}
          rows={ignored}
          actionLabel="Unignore"
          onAction={unignore}
        />
      )}

      <div className={styles.spacer40} />
    </section>
  );
}

interface CardProps {
  icon: IconComponent;
  title: string;
  count: number;
  rows: AccountRow[];
  actionLabel: string;
  onAction: (userId: number) => void | Promise<void>;
}

function AccountsCard({ icon: Icon, title, count, rows, actionLabel, onAction }: CardProps) {
  return (
    <div className={styles.biCard}>
      <div className={styles.biCardHeader}>
        <span className={styles.biCardIcon} aria-hidden="true">
          <Icon width={24} height={24} />
        </span>
        <div className={styles.biCardHeaderText}>
          <div className={styles.biCardTitle}>{title}</div>
          <div className={styles.biCardCount}>
            {count} account{count === 1 ? "" : "s"}
          </div>
        </div>
      </div>
      {rows.map((u) => (
        <div key={u.user_id} className={styles.biRow}>
          <div className={styles.biRowLeft}>
            <Avatar
              src={u.avatar_url}
              alt={u.display_name ?? u.username}
              seed={u.user_id}
              size={40}
            />
            <div className={styles.biRowText}>
              <div className={styles.biName}>{u.display_name ?? u.username}</div>
              <div className={styles.biUsername}>{u.username}</div>
            </div>
          </div>
          <button
            type="button"
            className={styles.biActionBtn}
            onClick={() => void onAction(u.user_id)}
          >
            {actionLabel}
          </button>
        </div>
      ))}
    </div>
  );
}
