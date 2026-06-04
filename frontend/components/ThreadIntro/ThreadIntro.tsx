"use client";

import React from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { THREAD_ENDPOINTS } from "@/api/endpoints";
import { ThreadSummary } from "@/lib/discord";
import { ThreadsIcon, ChannelLockBadgeIcon } from "@/components/icons";
import styles from "./ThreadIntro.module.css";

interface Props {
  threadChannelId: number;
  /** Fallback name shown before the summary loads. */
  name: string;
}

/** Thread-view header block: large icon, thread name, "Started by {owner}". */
export default function ThreadIntro({ threadChannelId, name }: Props) {
  const { data } = useSWR<ThreadSummary>(THREAD_ENDPOINTS.detail(threadChannelId), fetcher);
  const isPrivate = data?.is_private ?? false;
  return (
    <div className={styles.intro}>
      <div className={styles.iconWrap}>
        <ThreadsIcon width={32} height={32} />
        {isPrivate && (
          <ChannelLockBadgeIcon width={14} height={14} className={styles.iconLock} />
        )}
      </div>
      <h3 className={styles.title}>{data?.name ?? name}</h3>
      {data && (
        <div className={styles.sub}>
          Started by <span className={styles.owner}>{data.owner_name}</span>
        </div>
      )}
      {isPrivate && (
        <div className={styles.privateHint}>
          @mention users to add them to this private thread.
        </div>
      )}
    </div>
  );
}
