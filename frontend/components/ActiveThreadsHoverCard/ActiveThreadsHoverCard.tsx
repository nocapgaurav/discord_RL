"use client";

import React from "react";
import Link from "next/link";
import useSWR from "swr";

import { THREAD_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import { ThreadsIcon, ForumIcon } from "@/components/icons";
import { ThreadSummary } from "@/lib/discord";
import { fetcher } from "@/lib/fetcher";
import { formatRelativeTime } from "@/lib/time";

import styles from "./ActiveThreadsHoverCard.module.css";

interface Props {
  /** Channel being hovered — used to fetch its active threads. */
  channelId: number;
  /** Guild this channel belongs to — used to link "See All" and rows. */
  serverId: number;
  /** Bounding rect of the hovered row (in viewport coords). The card sits to
   *  its right with an 8px gap so the user can sweep into it without
   *  triggering an unrelated mouseleave first. */
  anchorRect: DOMRect;
  /** Stay open while the cursor is over the row OR the card — parent owns
   *  the row's enter/leave; we re-emit the card's enter/leave here. */
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  /** Forum / media channels list "posts" (forum threads) instead of "threads",
   *  so the title, icon and aria-label switch to the post-flavoured wording. */
  isForum?: boolean;
}

/**
 * Floating "More Active Threads" card shown on row-hover in the channel
 * sidebar. Mirrors Discord's behavior: title + up to 3 most recent active
 * threads (avatar + name + relative time) + "See All" footer.
 *
 * Positioning + dismiss-on-leave pattern is lifted from
 * `ServerChannelSidebar/ContextMenu` (the canonical floating-surface idiom
 * in this codebase — no Popper / floating-ui lib).
 */
export default function ActiveThreadsHoverCard({
  channelId,
  serverId,
  anchorRect,
  onMouseEnter,
  onMouseLeave,
  isForum = false,
}: Props) {
  const { data: threads } = useSWR<ThreadSummary[]>(
    THREAD_ENDPOINTS.list(channelId),
    fetcher,
  );
  // Forum/media channels surface "posts"; text channels surface "threads".
  const title = isForum ? "More Active Posts" : "More Active Threads";
  const SeeAllIcon = isForum ? ForumIcon : ThreadsIcon;

  // Pre-filter + slice: only active threads, three newest by last_active_at.
  // The endpoint already excludes archived by default, but we double-check
  // here so the card stays in sync with the channel header's Threads button.
  const top = React.useMemo(() => {
    if (!threads) return [];
    return [...threads]
      .filter((t) => !t.archived)
      .sort((a, b) => b.last_active_at.localeCompare(a.last_active_at))
      .slice(0, 3);
  }, [threads]);

  // Don't show the card while data is loading or the channel has no active
  // threads — matches Discord (no popover on a thread-less channel).
  if (top.length === 0) return null;

  // Position: 8px to the right of the row, vertically aligned with its top.
  // Clamped into the viewport so it doesn't overflow on narrow widths.
  const top_px = Math.max(8, Math.min(anchorRect.top, window.innerHeight - 200));
  const left_px = anchorRect.right + 8;

  return (
    <div
      className={styles.card}
      style={{ top: top_px, left: left_px }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      role="dialog"
      aria-label={title}
    >
      <div className={styles.header}>{title}</div>
      <ul className={styles.list}>
        {top.map((t) => (
          <li key={t.channel_id} className={styles.row}>
            <Link
              href={`/channels/${serverId}/${t.channel_id}`}
              className={styles.rowLink}
              aria-label={`${t.name ?? (isForum ? "Post" : "Thread")} ${isForum ? "post" : "thread"}`}
            >
              <span className={styles.avatarWrap}>
                <Avatar
                  src={t.owner_avatar_url}
                  alt={t.owner_name}
                  size={16}
                  seed={t.owner_id}
                />
              </span>
              <span className={styles.name}>{t.name ?? "Thread"}</span>
              <span className={styles.dot} aria-hidden="true">
                •
              </span>
              <span className={styles.time}>
                {formatRelativeTime(t.last_active_at)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={
          isForum
            ? `/channels/${serverId}/${channelId}`
            : `/channels/${serverId}/${channelId}?threads=1`
        }
        className={styles.seeAll}
      >
        <SeeAllIcon width={20} height={20} className={styles.seeAllIcon} />
        <span>See All</span>
      </Link>
    </div>
  );
}
