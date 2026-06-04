"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import useSWR from "swr";

import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { fetcher } from "@/lib/fetcher";
import { formatRelativeTime } from "@/lib/time";
import type { ActiveThread } from "@/lib/discord";
import Avatar from "@/components/common/Avatar";
import { CloseIcon } from "@/components/icons";
import styles from "./ActiveThreadsModal.module.css";

interface Props {
  serverId: number;
  /** Mount + fetch only while open. */
  open: boolean;
  onClose: () => void;
}

/**
 * "All Active Threads" modal — opened from the server-name dropdown's Active
 * Threads row. Lists every non-archived thread across the guild (newest activity
 * first); each row shows the thread name, its parent channel, a latest-message
 * preview, and the author/owner avatar. Clicking a row jumps to that thread.
 *
 * Structure mirrors `components/common/ConfirmDialog` (portal + overlay + dialog).
 */
export default function ActiveThreadsModal({ serverId, open, onClose }: Props) {
  const router = useRouter();
  const { data, isLoading } = useSWR<ActiveThread[]>(
    open ? GUILD_ENDPOINTS.activeThreads(serverId) : null,
    fetcher,
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  // Backend returns every active thread (newest-first); the modal shows the 6
  // most-recently-active, matching Discord's compact All Active Threads list.
  const threads = (data ?? []).slice(0, 6);

  function jump(channelId: number) {
    onClose();
    router.push(`/channels/${serverId}/${channelId}`);
  }

  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={onClose}
      role="presentation"
    >
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="active-threads-title"
      >
        <div className={styles.header}>
          <h2 id="active-threads-title" className={styles.title}>
            All Active Threads
          </h2>
          <button
            type="button"
            className={styles.close}
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon width={24} height={24} />
          </button>
        </div>

        <div className={styles.body}>
          {isLoading && <p className={styles.empty}>Loading threads…</p>}
          {!isLoading && threads.length === 0 && (
            <p className={styles.empty}>There are no active threads.</p>
          )}
          {threads.map((thread) => (
            <ThreadRow key={thread.channel_id} thread={thread} onJump={jump} />
          ))}
        </div>

        <div className={styles.footer}>
          <button type="button" className={styles.closeBtn} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ThreadRow({
  thread,
  onJump,
}: {
  thread: ActiveThread;
  onJump: (channelId: number) => void;
}) {
  const last = thread.last_message;
  const time = formatRelativeTime(thread.last_active_at);
  const name = thread.name ?? "Thread";

  return (
    <button type="button" className={styles.row} onClick={() => onJump(thread.channel_id)}>
      <div className={styles.rowBody}>
        <div className={styles.rowTitle}>
          <span className={styles.threadName}>{name}</span>
          {thread.parent_channel_name && (
            <span className={styles.parentName}>#{thread.parent_channel_name}</span>
          )}
        </div>
        <div className={styles.rowPreview}>
          {last ? (
            <>
              <Avatar
                src={last.author_avatar_url}
                alt={last.author_name}
                seed={last.author_id}
                size={16}
                className={styles.previewAvatar}
              />
              <span className={styles.previewText}>
                <span className={styles.previewAuthor}>{last.author_name}</span>
                {last.content ? `: ${last.content}` : ""}
              </span>
            </>
          ) : (
            <span className={styles.previewText}>No recent messages</span>
          )}
          <span className={styles.dot} aria-hidden="true">
            •
          </span>
          <span className={styles.previewTime}>{time}</span>
        </div>
      </div>
      <Avatar
        src={thread.icon_avatar_url}
        alt={name}
        seed={thread.icon_user_id}
        size={40}
        className={styles.rowIcon}
      />
    </button>
  );
}
