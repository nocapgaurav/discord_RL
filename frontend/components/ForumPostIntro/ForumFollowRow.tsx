"use client";

import React, { useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { THREAD_ENDPOINTS } from "@/api/endpoints";
import { NotificationsIcon, LinkIcon } from "@/components/icons";
import styles from "./ForumFollowRow.module.css";

interface Props {
  postChannelId: number;
  /** Current follow state (from the thread summary). */
  following: boolean;
}

/**
 * The Follow / Copy-Link divider row Discord renders directly under a forum
 * post's OP message, separating it from the comments. Follow toggles the
 * current user's `thread_members` row via PUT/DELETE; Copy Link copies the post
 * URL to the clipboard.
 */
export default function ForumFollowRow({ postChannelId, following }: Props) {
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const toggleFollow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await mutationFetcher(THREAD_ENDPOINTS.follow(postChannelId), {
        method: following ? "DELETE" : "PUT",
      });
      await mutate(THREAD_ENDPOINTS.detail(postChannelId));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    const loc = typeof location !== "undefined" ? location : null;
    const url = loc ? `${loc.origin}${loc.pathname}` : "";
    try {
      await navigator.clipboard?.writeText(url);
      // Only show "Copied!" once the write actually resolved.
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={styles.row}>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.followButton} ${following ? styles.following : ""}`}
          onClick={() => void toggleFollow()}
          disabled={busy}
        >
          <NotificationsIcon width={16} height={16} />
          <span>{following ? "Following" : "Follow"}</span>
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Copy Link"
          onClick={() => void copyLink()}
        >
          <LinkIcon width={16} height={16} />
          {copied && <span className={styles.copied}>Copied!</span>}
        </button>
      </div>
    </div>
  );
}
