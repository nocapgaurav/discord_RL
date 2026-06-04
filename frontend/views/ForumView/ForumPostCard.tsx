"use client";

import React, { useMemo } from "react";
import ForumTagChip from "@/components/common/ForumTagChip";
import MessageContent from "@/components/MessageContent";
import { ChatIcon, PinIcon } from "@/components/icons";
import type { ForumPost, ForumTag } from "@/lib/discord";
import { formatRelativeTime } from "@/lib/time";
import styles from "./ForumPostCard.module.css";

interface ForumPostCardProps {
  post: ForumPost;
  /** Full tag catalog for the forum — used to resolve applied_tag_ids. */
  tagsById: Map<number, ForumTag>;
  /** True when the post has messages newer than the user's read marker. */
  unread?: boolean;
  /** "list" (compact row) or "gallery" (tall card with a framed body box). */
  layout?: "list" | "gallery";
  onOpen?: (post: ForumPost) => void;
  /** Right-click → post context menu (Follow / Copy Link / Delete …). */
  onContextMenu?: (e: React.MouseEvent, post: ForumPost) => void;
}

/**
 * A single post in the forum feed. Layout mirrors Discord's compact list view:
 *   1. Post title
 *   2. `Author: <op message preview>` (preview rendered with the same emoji /
 *      markdown pipeline as real messages)
 *   3. reply-count badge · relative time  (applied tags trail on the same row)
 * Click opens the post as a thread.
 */
export default function ForumPostCard({
  post,
  tagsById,
  unread,
  layout = "list",
  onOpen,
  onContextMenu,
}: ForumPostCardProps) {
  const appliedTags = useMemo(
    () =>
      post.applied_tag_ids
        .map((id) => tagsById.get(id))
        .filter((t): t is ForumTag => t !== undefined),
    [post.applied_tag_ids, tagsById],
  );
  const replyCount = Math.max(0, post.message_count - 1);

  if (layout === "gallery") {
    return (
      <button
        type="button"
        className={`${styles.galleryCard} ${unread ? styles.galleryCardUnread : styles.galleryCardRead}`}
        onClick={() => onOpen?.(post)}
        onContextMenu={(e) => onContextMenu?.(e, post)}
        aria-label={`Open post: ${post.name}`}
      >
        <div className={styles.galleryHead}>
          <span className={styles.galleryAuthor}>{post.owner_name}</span>
          <span className={styles.galleryPosted}>
            Posted {formatRelativeTime(post.created_at)}
          </span>
        </div>
        <div className={styles.galleryTitleRow}>
          <h3 className={styles.galleryTitle}>{post.name}</h3>
          {unread && <span className={styles.newPill}>New</span>}
        </div>
        <div className={styles.galleryBody}>
          {post.op_message_preview ? (
            <MessageContent content={post.op_message_preview} serverId={post.server_id} />
          ) : null}
          {post.pinned && (
            <span className={styles.galleryPinBadge} aria-label="Pinned" title="Pinned">
              <PinIcon width={14} height={14} />
            </span>
          )}
        </div>
        <div className={styles.galleryFooter}>
          <div className={styles.replies}>
            <ChatIcon width={16} height={16} />
            <span>{replyCount}</span>
          </div>
          {appliedTags.length > 0 && (
            <div className={styles.tags}>
              {appliedTags.map((tag) => (
                <ForumTagChip key={tag.tag_id} tag={tag} variant="applied" />
              ))}
            </div>
          )}
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`${styles.card} ${unread ? styles.cardUnread : styles.cardRead}`}
      onClick={() => onOpen?.(post)}
      onContextMenu={(e) => onContextMenu?.(e, post)}
      aria-label={`Open post: ${post.name}`}
    >
      {post.pinned && (
        <span className={styles.pinBadge} aria-label="Pinned" title="Pinned">
          <PinIcon width={14} height={14} />
        </span>
      )}
      <div className={styles.titleRow}>
        <h3 className={styles.title}>{post.name}</h3>
        {unread && <span className={styles.newPill}>New</span>}
      </div>

      {post.op_message_preview ? (
        <div className={styles.preview}>
          <span className={styles.author}>{post.owner_name}:</span>{" "}
          {/* div (not span) wrapper: MessageContent renders a root <div>, so a
              <span> here would be invalid div-in-span nesting. `.previewBody`
              forces `display: inline` to keep it on one line. */}
          <div className={styles.previewBody}>
            <MessageContent content={post.op_message_preview} serverId={post.server_id} />
          </div>
        </div>
      ) : null}

      <div className={styles.footer}>
        <div className={styles.replies}>
          <ChatIcon width={16} height={16} />
          <span>{replyCount}</span>
        </div>
        <span className={styles.dot}>·</span>
        <span className={styles.time}>{formatRelativeTime(post.last_active_at)}</span>
        {appliedTags.length > 0 && (
          <div className={styles.tags}>
            {appliedTags.map((tag) => (
              <ForumTagChip key={tag.tag_id} tag={tag} variant="applied" />
            ))}
          </div>
        )}
      </div>
    </button>
  );
}
