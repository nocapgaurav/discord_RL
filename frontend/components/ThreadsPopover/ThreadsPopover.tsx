"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { useUserSettings } from "@/lib/useUserSettings";
import { THREAD_ENDPOINTS } from "@/api/endpoints";
import { ThreadSummary } from "@/lib/discord";
import { formatRelativeTime } from "@/lib/time";
import Avatar from "@/components/common/Avatar";
import { ThreadsIcon, SearchIcon } from "@/components/icons";
import styles from "./ThreadsPopover.module.css";

interface Props {
  channelId: number;
  serverId: number;
  onClose: () => void;
  onCreate: () => void;
}

/** Header "Threads" popover — search, Create, and active/older thread rows. */
export default function ThreadsPopover({ channelId, serverId, onClose, onCreate }: Props) {
  const router = useRouter();
  const { settings } = useUserSettings();
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const { data, isLoading } = useSWR<ThreadSummary[]>(THREAD_ENDPOINTS.list(channelId), fetcher);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const { active, older } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (data ?? []).filter((t) => (t.name ?? "").toLowerCase().includes(q));
    return {
      active: filtered.filter((t) => !t.archived),
      older: filtered.filter((t) => t.archived),
    };
  }, [data, query]);

  function openThread(t: ThreadSummary) {
    onClose();
    // "Open threads in split view": ON routes to the parent channel with the
    // thread in the right-hand split panel; OFF opens the thread full-page.
    // `channelId` is the parent channel of every thread listed here.
    if (settings.threads_split_view === 1) {
      router.push(`/channels/${serverId}/${channelId}/threads/${t.channel_id}`);
    } else {
      router.push(`/channels/${serverId}/${t.channel_id}`);
    }
  }

  function renderRow(t: ThreadSummary) {
    const meta =
      t.message_count === 0
        ? `No recent messages • ${formatRelativeTime(t.last_active_at)}`
        : `Started by ${t.owner_name} • Last active ${formatRelativeTime(t.last_active_at)}`;
    return (
      <button key={t.channel_id} className={styles.row} onClick={() => openThread(t)}>
        <div className={styles.rowMain}>
          <span className={styles.rowName}>{t.name}</span>
          <span className={styles.rowMeta}>{meta}</span>
        </div>
        <Avatar alt={t.owner_name} src={t.owner_avatar_url} seed={t.owner_id} size={24} />
      </button>
    );
  }

  return (
    <div ref={ref} className={styles.popover} role="dialog" aria-label="Threads">
      <div className={styles.header}>
        <ThreadsIcon width={24} height={24} className={styles.headerIcon} />
        <h1 className={styles.title}>Threads</h1>
        <div className={styles.search}>
          <SearchIcon width={12} height={12} className={styles.searchIcon} />
          <input
            className={styles.searchInput}
            placeholder="Search for Thread Name"
            aria-label="Search for Thread Name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          className={styles.createBtn}
          onClick={() => {
            onClose();
            onCreate();
          }}
        >
          Create
        </button>
      </div>

      <div className={styles.body}>
        {isLoading && <p className={styles.empty}>Loading threads…</p>}
        {!isLoading && active.length === 0 && older.length === 0 && (
          <p className={styles.empty}>There are no threads here… yet.</p>
        )}

        {active.length > 0 && (
          <>
            <div className={styles.sectionLabel}>{active.length} Active Threads</div>
            {active.map(renderRow)}
          </>
        )}
        {older.length > 0 && (
          <>
            <div className={styles.sectionLabel}>Older Threads</div>
            {older.map(renderRow)}
          </>
        )}
      </div>
    </div>
  );
}
