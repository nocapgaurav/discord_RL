"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import { mutationFetcher, uploadFetcher } from "@/lib/fetcher";
import { FORUM_ENDPOINTS, UPLOAD_ENDPOINTS } from "@/api/endpoints";
import type { ForumTag } from "@/lib/discord";
import ForumTagChip from "@/components/common/ForumTagChip";
import EmojiPicker from "@/components/EmojiPicker";
import { ChatIcon, CloseIcon, SmileyIcon, UploadImageIcon } from "@/components/icons";
import styles from "./ForumNewPostComposer.module.css";

interface UploadedAttachment {
  file_url: string;
  file_name: string;
  file_size: number;
  mime_type: string;
}

interface Props {
  forumId: number;
  /** Forum tag catalog — rendered as a pickable chip row. */
  tags: ForumTag[];
  /** When true, the post can't be created without at least one tag. */
  requireTag: boolean;
  onClose: () => void;
  /** Called with the new post's channel id after a successful create. */
  onCreated: (postChannelId: number) => void;
}

const TITLE_MAX = 100;
const MESSAGE_MAX = 4000;

/**
 * Discord's forum New Post composer — replaces the search bar inline. Title +
 * message body, a forum-tag picker row, an Add Media tile (uploads images and
 * attaches them to the OP message), an emoji button that inserts into the
 * message, and a Post button (disabled until the post is valid). Posts via the
 * existing `POST /channels/{forum_id}/posts`.
 */
export default function ForumNewPostComposer({
  forumId,
  tags,
  requireTag,
  onClose,
  onCreated,
}: Props) {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasBody = message.trim().length > 0 || attachments.length > 0;
  const tagsOk = !requireTag || selectedTagIds.length > 0;
  const canPost = title.trim().length > 0 && hasBody && tagsOk && !posting;

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : prev.length >= 5
          ? prev
          : [...prev, tagId],
    );
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    // Upload each file independently so one failure doesn't drop the rest.
    const results = await Promise.allSettled(
      Array.from(files).map(async (file): Promise<UploadedAttachment> => {
        const res = await uploadFetcher<{ url: string }>(
          UPLOAD_ENDPOINTS.images,
          file,
        );
        return {
          file_url: res.url,
          file_name: file.name,
          file_size: file.size,
          mime_type: file.type,
        };
      }),
    );
    const uploaded = results
      .filter(
        (r): r is PromiseFulfilledResult<UploadedAttachment> =>
          r.status === "fulfilled",
      )
      .map((r) => r.value);
    if (uploaded.length > 0) {
      setAttachments((prev) => [...prev, ...uploaded]);
    }
    const failed = results.length - uploaded.length;
    if (failed > 0) {
      setError(`${failed} file${failed === 1 ? "" : "s"} failed to upload.`);
    }
  };

  const removeAttachment = (url: string) =>
    setAttachments((prev) => prev.filter((a) => a.file_url !== url));

  const handlePost = async () => {
    if (!canPost) return;
    setPosting(true);
    setError(null);
    try {
      const created = await mutationFetcher<{ channel_id: number }>(
        FORUM_ENDPOINTS.createPost(forumId),
        {
          method: "POST",
          body: {
            name: title.trim(),
            content: message,
            applied_tag_ids: selectedTagIds,
            attachments,
          },
        },
      );
      onCreated(created.channel_id);
    } catch (err) {
      // Stay on the composer (don't navigate) and tell the user it failed.
      const detail =
        err instanceof Error && err.message ? err.message : undefined;
      setError(detail ?? "Couldn't create the post. Please try again.");
    } finally {
      setPosting(false);
    }
  };

  return (
    <form
      className={styles.composer}
      aria-label="Create Post"
      onSubmit={(e) => {
        e.preventDefault();
        void handlePost();
      }}
    >
      <div className={styles.topRow}>
        <button
          type="button"
          className={styles.closeButton}
          aria-label="Cancel"
          onClick={onClose}
        >
          <CloseIcon width={18} height={18} />
        </button>

        <div className={styles.fields}>
          <textarea
            className={styles.titleInput}
            placeholder="Title"
            value={title}
            maxLength={TITLE_MAX}
            rows={1}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className={styles.messageInput}
            placeholder="Enter a message..."
            value={message}
            maxLength={MESSAGE_MAX}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        <button
          type="button"
          className={styles.mediaTile}
          aria-label="Add Media"
          onClick={() => fileInputRef.current?.click()}
        >
          <UploadImageIcon width={28} height={28} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          multiple
          hidden
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {attachments.length > 0 && (
        <div className={styles.attachmentTray}>
          {attachments.map((a) => (
            <div key={a.file_url} className={styles.attachmentCard}>
              <Image
                src={a.file_url}
                alt={a.file_name}
                width={80}
                height={80}
                className={styles.attachmentImage}
                unoptimized
              />
              <button
                type="button"
                className={styles.attachmentRemove}
                aria-label={`Remove ${a.file_name}`}
                onClick={() => removeAttachment(a.file_url)}
              >
                <CloseIcon width={14} height={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {tags.length > 0 && (
        <div className={styles.tagRow}>
          {tags.map((tag) => (
            <ForumTagChip
              key={tag.tag_id}
              tag={tag}
              variant="picker"
              selected={selectedTagIds.includes(tag.tag_id)}
              onClick={() => toggleTag(tag.tag_id)}
            />
          ))}
        </div>
      )}

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.divider} />

      <div className={styles.footer}>
        <div className={styles.emojiPickerWrap}>
          <button
            type="button"
            className={styles.emojiButton}
            aria-label="Add Emoji"
            onClick={() => setEmojiOpen((v) => !v)}
          >
            <SmileyIcon width={20} height={20} />
          </button>
          {emojiOpen && (
            <EmojiPicker
              onSelect={(char) => {
                setMessage((m) => m + char);
                setEmojiOpen(false);
              }}
              onClose={() => setEmojiOpen(false)}
              // Open downward from the button: the composer sits at the top of
              // the forum view, so opening upward (bottom) overflowed into the
              // channel header. Floating below overlays the feed instead.
              style={{ position: "absolute", top: 44, left: 0 }}
            />
          )}
        </div>

        <button type="submit" className={styles.postButton} disabled={!canPost}>
          <ChatIcon width={16} height={16} />
          <span>Post</span>
        </button>
      </div>
    </form>
  );
}
