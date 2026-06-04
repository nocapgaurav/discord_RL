"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import {
  ChevronDownIcon,
  ForumIcon,
  SearchIcon,
  SortIcon,
} from "@/components/icons";
import { fetcher } from "@/lib/fetcher";
import { isUnread, useReadState } from "@/lib/unread";
import { FORUM_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import {
  CHANNEL_FLAG_REQUIRE_TAG,
  type Channel,
  type ForumPost,
  type ForumTag,
} from "@/lib/discord";
import { useGuildPermissions, useChannelPermissions } from "@/lib/usePermissions";
import ForumPostContextMenu from "@/components/ServerChannelSidebar/ForumPostContextMenu";
import ForumPostCard from "./ForumPostCard";
import ForumSortViewMenu, {
  type ForumSort,
  type ForumLayout,
} from "./ForumSortViewMenu";
import ForumGetStarted, { type GetStartedStepId } from "./ForumGetStarted";
import ForumNewPostComposer from "./ForumNewPostComposer";
import ChannelSettingsModal, {
  ForumPostSettingsModal,
} from "@/components/ChannelSettingsModal";
import styles from "./ForumView.module.css";

interface ForumViewProps {
  channelId: number;
  channelName: string;
  serverId: number;
  /** Incremented by the header info ("i") icon to open the Get Started panel.
   *  Each bump re-opens it even after the user dismissed it. */
  openGetStartedSignal?: number;
}

/**
 * Forum-channel feed — search bar + sort chip + scrolling list of post cards.
 * Each card is a thread under the forum channel; clicking it routes to the
 * full-page thread view (Discord opens the post inline; we mirror that via
 * the existing `/channels/<server>/<post-channel>` route).
 */
export default function ForumView({
  channelId,
  serverId,
  openGetStartedSignal = 0,
}: ForumViewProps) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { has: hasPermission } = useGuildPermissions(serverId);
  const canManageChannels = hasPermission("manage_channels");
  // Opening a forum post requires `create_public_threads` (channel-scoped,
  // honoring overwrites) — gates the New Post button + composer.
  const { has: hasChannelPermission } = useChannelPermissions(channelId);
  const canCreatePost = hasChannelPermission("create_public_threads");
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  // Get Started panel: opened by the header info icon (signal bump) or
  // auto-shown on an empty forum; `dismissed` (the X) hides it either way until
  // the info icon re-opens it.
  const [getStartedOpen, setGetStartedOpen] = useState(false);
  const [getStartedDismissed, setGetStartedDismissed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Right-click post context menu: anchor position + target post.
  const [postMenu, setPostMenu] = useState<{ x: number; y: number; post: ForumPost } | null>(
    null,
  );
  // "Edit Post" → post settings modal (the post-channel id being edited).
  const [editPostId, setEditPostId] = useState<number | null>(null);
  // Sort & view popover state.
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [sort, setSort] = useState<ForumSort>("recent");
  const [layout, setLayout] = useState<ForumLayout>("list");
  // True when settings was opened specifically from the "Create tags" step, so
  // the Create Tag dialog auto-opens on the Overview tab.
  const [openTagCreator, setOpenTagCreator] = useState(false);

  const { data: posts } = useSWR<ForumPost[]>(
    FORUM_ENDPOINTS.posts(channelId),
    fetcher,
  );
  const { data: tags } = useSWR<ForumTag[]>(
    FORUM_ENDPOINTS.tags(channelId),
    fetcher,
  );
  // The forum channel row (for the REQUIRE_TAG flag) lives in the guild's
  // channel list, already fetched by ServerView.
  const { data: channels } = useSWR<Channel[]>(
    GUILD_ENDPOINTS.channels(serverId),
    fetcher,
  );
  // Read-state drives each post card's "NEW" pill: a post is unread when its
  // newest message id is past the user's read marker for that post channel.
  // Opening a post advances the marker (ack-on-dwell in MessageList), which
  // revalidates this map → the pill clears automatically.
  const { byChannel: readStateByChannel } = useReadState();

  const forumChannel = useMemo(
    () => (channels ?? []).find((c) => c.channel_id === channelId) ?? null,
    [channels, channelId],
  );
  const requireTag = Boolean(
    (forumChannel?.flags ?? 0) & CHANNEL_FLAG_REQUIRE_TAG,
  );

  const handlePostCreated = async (postChannelId: number) => {
    setComposing(false);
    await Promise.all([
      mutate(FORUM_ENDPOINTS.posts(channelId)),
      mutate(GUILD_ENDPOINTS.channels(serverId)),
    ]);
    router.push(`/channels/${serverId}/${postChannelId}`);
  };

  // "Get Started" rows route to where each task is done. The tag / guidelines /
  // permissions / default-reaction editors all live in Channel Settings →
  // Overview; "Make the first post" opens the inline composer.
  const handleGetStartedStep = (step: GetStartedStepId) => {
    if (step === "first-post") {
      setComposing(true);
    } else {
      setOpenTagCreator(step === "tags");
      setSettingsOpen(true);
    }
  };

  const tagsById = useMemo(() => {
    const map = new Map<number, ForumTag>();
    (tags ?? []).forEach((t) => map.set(t.tag_id, t));
    return map;
  }, [tags]);

  const visiblePosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = !q
      ? (posts ?? [])
      : (posts ?? []).filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.op_message_preview?.toLowerCase().includes(q) ?? false),
        );
    // Pinned posts float to the top; within each group sort by the chosen key —
    // "recent" = most recent activity, "date" = newest post first.
    const sortKey = (p: ForumPost) =>
      new Date(sort === "recent" ? p.last_active_at : p.created_at).getTime();
    return [...matched].sort((a, b) => {
      if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
      return sortKey(b) - sortKey(a);
    });
  }, [posts, query, sort]);

  const openPost = (post: ForumPost) => {
    router.push(`/channels/${serverId}/${post.channel_id}`);
  };

  // The moderator-only "Get Started" checklist shows on a fresh forum (no posts
  // yet) until dismissed. Completion ticks derive from real forum data:
  //   guidelines → channel.topic set · tags → ≥1 tag · reaction →
  //   default_reaction_emoji set · first-post → ≥1 post.
  const getStartedCompleted = useMemo<Record<GetStartedStepId, boolean>>(
    () => ({
      permissions: true,
      guidelines: Boolean(forumChannel?.topic?.trim()),
      tags: (tags?.length ?? 0) > 0,
      reaction: Boolean(forumChannel?.default_reaction_emoji),
      "first-post": (posts?.length ?? 0) > 0,
    }),
    [forumChannel, tags, posts],
  );
  // "New/empty forum" = no posts yet. Once the forum has posts, Discord stops
  // auto-surfacing the onboarding panel (the info icon can still re-open it).
  const showGetStartedAuto = posts !== undefined && posts.length === 0;

  // Each info-icon click bumps `openGetStartedSignal` → re-open the panel
  // (clearing any prior dismiss).
  React.useEffect(() => {
    if (openGetStartedSignal > 0) {
      setGetStartedOpen(true);
      setGetStartedDismissed(false);
    }
  }, [openGetStartedSignal]);

  // Visible when opened via the info icon or auto-shown on a fresh forum, and
  // not currently dismissed via the X.
  const getStartedVisible = (getStartedOpen || showGetStartedAuto) && !getStartedDismissed;

  return (
    <div className={styles.root}>
      {/* Search bar + New Post — swaps to the inline composer when creating. */}
      <div className={styles.searchRow}>
        {composing && canCreatePost ? (
          <ForumNewPostComposer
            forumId={channelId}
            tags={tags ?? []}
            requireTag={requireTag}
            onClose={() => setComposing(false)}
            onCreated={handlePostCreated}
          />
        ) : (
          <div className={styles.searchBox}>
            <span className={styles.searchIcon}>
              <SearchIcon width={18} height={18} />
            </span>
            <input
              type="text"
              className={styles.searchInput}
              placeholder={canCreatePost ? "Search or create a post..." : "Search posts..."}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {/* New Post requires `create_public_threads` in this forum. */}
            {canCreatePost && (
              <button
                type="button"
                className={styles.newPostButton}
                onClick={() => setComposing(true)}
              >
                <ForumIcon width={16} height={16} />
                <span>New Post</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sort & view chip + popover */}
      <div className={styles.sortRow}>
        <button
          type="button"
          className={styles.sortButton}
          aria-label="Sort & view"
          aria-expanded={sortMenuOpen}
          onClick={() => setSortMenuOpen((v) => !v)}
        >
          <SortIcon width={16} height={16} />
          <span className={styles.sortLabel}>Sort &amp; view</span>
          <ChevronDownIcon width={20} height={20} />
        </button>
        {sortMenuOpen && (
          <ForumSortViewMenu
            sort={sort}
            layout={layout}
            onSortChange={setSort}
            onLayoutChange={setLayout}
            onClose={() => setSortMenuOpen(false)}
          />
        )}
      </div>

      {/* Moderator-only onboarding checklist — auto-shown on a fresh forum,
          and re-openable via the header info ("i") icon. */}
      <ForumGetStarted
        forumId={channelId}
        completed={getStartedCompleted}
        onStepClick={handleGetStartedStep}
        open={getStartedVisible}
        onDismiss={() => {
          setGetStartedOpen(false);
          setGetStartedDismissed(true);
        }}
      />

      {/* Feed */}
      {posts === undefined ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>Loading posts…</p>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>
            {query
              ? `No posts match “${query}”.`
              : "No posts yet. Be the first to start one!"}
          </p>
        </div>
      ) : (
        <ul className={`${styles.feed} ${layout === "gallery" ? styles.feedGallery : ""}`}>
          {visiblePosts.map((post) => (
            <li key={post.channel_id} className={styles.feedItem}>
              <ForumPostCard
                post={post}
                tagsById={tagsById}
                unread={isUnread(
                  post.last_message_id,
                  readStateByChannel.get(post.channel_id)?.last_read_message_id ??
                    null,
                )}
                layout={layout}
                onOpen={openPost}
                onContextMenu={(e, p) => {
                  e.preventDefault();
                  setPostMenu({ x: e.clientX, y: e.clientY, post: p });
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Channel Settings (Overview tab) — opened from the Get Started rows. */}
      {settingsOpen && (
        <ChannelSettingsModal
          channelId={channelId}
          serverId={serverId}
          isOpen
          openTagCreatorOnMount={openTagCreator}
          onClose={() => {
            setSettingsOpen(false);
            setOpenTagCreator(false);
          }}
        />
      )}

      {/* Post right-click context menu (shared with the channel sidebar). */}
      {postMenu && (
        <ForumPostContextMenu
          channelId={postMenu.post.channel_id}
          forumChannelId={channelId}
          serverId={serverId}
          x={postMenu.x}
          y={postMenu.y}
          canManageChannels={canManageChannels}
          onEdit={() => {
            setEditPostId(postMenu.post.channel_id);
            setPostMenu(null);
          }}
          onClose={() => setPostMenu(null)}
        />
      )}

      {/* Edit Post settings modal. */}
      {editPostId != null && (
        <ForumPostSettingsModal
          channelId={editPostId}
          forumChannelId={channelId}
          serverId={serverId}
          isOpen
          onClose={() => setEditPostId(null)}
        />
      )}
    </div>
  );
}
