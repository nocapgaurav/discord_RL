"use client";

import React from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  CHANNEL_ENDPOINTS,
  FORUM_ENDPOINTS,
  THREAD_ENDPOINTS,
} from "@/api/endpoints";
import { Channel, CHANNEL_FLAG_PINNED, type ThreadSummary } from "@/lib/discord";
import { useReadState, isUnread } from "@/lib/unread";
import { useCurrentUser } from "@/lib/useCurrentUser";
import ContextMenu, { type MenuItem } from "./ContextMenu";

interface Props {
  /** The forum-post (thread) channel id. */
  channelId: number;
  /** Parent forum channel id — used to revalidate the post feed after mutations. */
  forumChannelId: number;
  serverId: number;
  x: number;
  y: number;
  /** True if the viewer can manage channels (can always delete). */
  canManageChannels: boolean;
  /** Open the "Edit Post" settings modal for this post. */
  onEdit: () => void;
  /** Called after the post is deleted (e.g. navigate away). */
  onDeleted?: () => void;
  onClose: () => void;
}

/**
 * The forum-post right-click menu (Follow/Unfollow · Edit · Copy Link ·
 * Pin/Unpin · Delete, plus disabled Close/Lock/Mute/Notification rows). Shared
 * by the forum feed (post cards) and the channel sidebar (post rows). Fetches
 * its own follow/pin/owner state from the channel + thread detail so callers
 * only need the post's channel id.
 */
export default function ForumPostContextMenu({
  channelId,
  forumChannelId,
  serverId,
  x,
  y,
  canManageChannels,
  onEdit,
  onDeleted,
  onClose,
}: Props) {
  const { mutate } = useSWRConfig();
  const { byChannel: readStateByChannel, ack } = useReadState();
  const { userId: currentUserId } = useCurrentUser();

  // Channel detail → flags (pin), last_message_id (mark-as-read).
  const { data: channel } = useSWR<Channel>(CHANNEL_ENDPOINTS.detail(channelId), fetcher);
  // Thread summary → following + owner (for the Follow/Delete gating).
  const { data: thread } = useSWR<ThreadSummary>(THREAD_ENDPOINTS.detail(channelId), fetcher);

  const pinned = Boolean((channel?.flags ?? 0) & CHANNEL_FLAG_PINNED);
  const following = Boolean(thread?.following);
  const ownerId = thread?.owner_id;
  const lastMessageId = channel?.last_message_id ?? null;

  const refreshFeed = () => mutate(FORUM_ENDPOINTS.posts(forumChannelId));

  const toggleFollow = async () => {
    try {
      await mutationFetcher(THREAD_ENDPOINTS.follow(channelId), {
        method: following ? "DELETE" : "PUT",
      });
      await Promise.all([mutate(THREAD_ENDPOINTS.detail(channelId)), refreshFeed()]);
    } catch {
      /* best-effort */
    }
  };

  const togglePin = async () => {
    try {
      const current = channel?.flags ?? 0;
      const nextFlags = pinned ? current & ~CHANNEL_FLAG_PINNED : current | CHANNEL_FLAG_PINNED;
      await mutationFetcher(CHANNEL_ENDPOINTS.update(channelId), {
        method: "PATCH",
        body: { flags: nextFlags },
      });
      await Promise.all([mutate(CHANNEL_ENDPOINTS.detail(channelId)), refreshFeed()]);
    } catch {
      /* best-effort */
    }
  };

  const copyLink = () => {
    void navigator.clipboard?.writeText(
      `${location.origin}/channels/${serverId}/${channelId}`,
    );
  };

  const deletePost = async () => {
    try {
      await mutationFetcher(CHANNEL_ENDPOINTS.delete(channelId), { method: "DELETE" });
      await refreshFeed();
      onDeleted?.();
    } catch {
      /* best-effort */
    }
  };

  const rs = readStateByChannel.get(channelId);
  const unread = isUnread(lastMessageId, rs?.last_read_message_id ?? null);
  const canDelete = canManageChannels || (ownerId != null && ownerId === currentUserId);

  // Actions without backend support in this clone (close / lock / mute /
  // notification settings) render disabled — mirroring how Discord greys
  // unavailable rows.
  const items: MenuItem[] = [
    {
      label: "Mark as Read",
      disabled: !unread || lastMessageId == null,
      onClick:
        unread && lastMessageId != null
          ? () => void ack(channelId, lastMessageId)
          : undefined,
    },
    {
      label: following ? "Unfollow Post" : "Follow Post",
      separator: true,
      onClick: () => void toggleFollow(),
    },
    { label: "Close Post", disabled: true },
    { label: "Lock Post", disabled: true },
    { label: "Edit Post", onClick: onEdit },
    { label: "Copy Link", onClick: copyLink },
    { label: "Mute Post", separator: true, disabled: true },
    { label: "Notification Settings", disabled: true },
    {
      label: pinned ? "Unpin Post" : "Pin Post",
      separator: true,
      onClick: () => void togglePin(),
    },
    {
      label: "Delete Post",
      danger: true,
      disabled: !canDelete,
      onClick: canDelete ? () => void deletePost() : undefined,
    },
  ];

  return <ContextMenu x={x} y={y} items={items} onClose={onClose} />;
}
