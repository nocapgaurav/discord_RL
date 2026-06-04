"use client";

import React, { useCallback, useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, FORUM_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import { Channel } from "@/lib/discord";
import { ForumIcon, TrashIcon } from "@/components/icons";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import SettingsModalShell from "@/components/common/SettingsModalShell";
import PostOverviewContent from "./PostOverviewContent";
import { ChannelSettingsProvider } from "./ChannelSettingsContext";
import styles from "./ChannelSettingsModal.module.css";

interface Props {
  /** The forum-post thread channel. */
  channelId: number;
  /** The parent forum channel id. */
  forumChannelId: number;
  serverId: number;
  isOpen: boolean;
  onClose: () => void;
  /** Called after the post is deleted (e.g. to refresh the feed / navigate). */
  onDeleted?: () => void;
}

/**
 * "Edit Post" surface — a slim forum-post variant of {@link ChannelSettingsModal}.
 * Single Overview section (editable Post Title + Slowmode + Hide-After-Inactivity)
 * and a Delete Post entry. Reuses the shared settings chrome (`SettingsModalShell`)
 * and the channel-settings sidebar styling.
 */
export default function ForumPostSettingsModal({
  channelId,
  forumChannelId,
  serverId,
  isOpen,
  onClose,
  onDeleted,
}: Props) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dirty, setDirtyState] = useState(false);
  const [shaking, setShaking] = useState(false);
  const { mutate } = useSWRConfig();

  const { data: channel } = useSWR<Channel>(
    isOpen ? CHANNEL_ENDPOINTS.detail(channelId) : null,
    fetcher,
  );
  const { data: forum } = useSWR<Channel>(
    isOpen ? CHANNEL_ENDPOINTS.detail(forumChannelId) : null,
    fetcher,
  );

  const triggerShake = useCallback(() => {
    setShaking(true);
    window.setTimeout(() => setShaking(false), 600);
  }, []);

  const setDirty = useCallback((next: boolean) => {
    setDirtyState((prev) => (prev === next ? prev : next));
  }, []);

  const ctxValue = useMemo(() => ({ shaking, setDirty }), [shaking, setDirty]);

  const requestClose = useCallback(() => {
    if (dirty) {
      triggerShake();
      return;
    }
    onClose();
  }, [dirty, triggerShake, onClose]);

  const requestDeleteOpen = useCallback(() => {
    if (dirty) {
      triggerShake();
      return;
    }
    setDeleteOpen(true);
  }, [dirty, triggerShake]);

  const handleDeleteConfirm = useCallback(async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await mutationFetcher(CHANNEL_ENDPOINTS.delete(channelId), { method: "DELETE" });
      await Promise.all([
        mutate(FORUM_ENDPOINTS.posts(forumChannelId)),
        mutate(GUILD_ENDPOINTS.channels(serverId)),
      ]);
      setDeleteOpen(false);
      onClose();
      onDeleted?.();
    } finally {
      setDeleting(false);
    }
  }, [deleting, mutate, channelId, forumChannelId, serverId, onClose, onDeleted]);

  if (!isOpen) return null;

  const postName = channel?.name ?? "";
  const forumName = forum?.name ?? "";

  const sidebar = (
    <div className={styles.sidebarRegion}>
      <nav className={styles.nav} aria-label="Post settings navigation">
        <div className={styles.navHeader}>
          <ForumIcon className={styles.navHeaderIcon} width={16} height={16} />
          <span className={styles.navHeaderChannel}>{postName}</span>
          <span className={styles.navHeaderGroup}>{forumName}</span>
        </div>

        <button type="button" className={`${styles.navItem} ${styles.navItemActive}`} aria-pressed>
          <span className={styles.navItemLabel}>Overview</span>
        </button>

        <div className={styles.navDivider} aria-hidden="true" />

        <button type="button" className={styles.navItemDanger} onClick={requestDeleteOpen}>
          <span className={styles.navItemLabel}>Delete Post</span>
          <TrashIcon className={styles.navItemTrailing} width={16} height={16} />
        </button>

        <div className={styles.navBottomSpacer} aria-hidden="true" />
      </nav>
    </div>
  );

  return (
    <ChannelSettingsProvider value={ctxValue}>
      <SettingsModalShell
        isOpen={isOpen}
        onClose={requestClose}
        ariaLabel={`${postName} post settings`}
        variant="fullscreen"
        sidebar={sidebar}
        modalClassName={shaking ? styles.shake : undefined}
      >
        <div className={styles.contentInner}>
          {channel && <PostOverviewContent channel={channel} />}
        </div>

        <ConfirmDialog
          open={deleteOpen}
          title="Delete Post"
          body={
            <span>
              Are you sure you want to delete <strong>{postName}</strong>? This
              cannot be undone.
            </span>
          }
          cancelLabel="Cancel"
          confirmLabel="Delete Post"
          intent="danger"
          onCancel={() => !deleting && setDeleteOpen(false)}
          onConfirm={handleDeleteConfirm}
        />
      </SettingsModalShell>
    </ChannelSettingsProvider>
  );
}
