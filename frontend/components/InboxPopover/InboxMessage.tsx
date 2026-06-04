"use client";

import React, { useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { REACTION_ENDPOINTS } from "@/api/endpoints";
import { Message, isJumboEmoji } from "@/lib/discord";
import { useUserSettings } from "@/lib/useUserSettings";
import { formatMessageTimestamp } from "@/lib/time";
import Avatar from "@/components/common/Avatar";
import MessageContent from "@/components/MessageContent";
import Twemoji from "@/components/Twemoji";
import EmojiPicker from "@/components/EmojiPicker";
import { AddReactionIcon } from "@/components/icons";
import styles from "./InboxPopover.module.css";

interface Props {
  message: Message;
  serverId: number | null;
  /** SWR key of the inbox feed this row belongs to — revalidated after a reaction. */
  feedKey: string;
  /** Navigate to the source channel and scroll to this message, then close the popover. */
  onJump: (message: Message) => void;
}

const EMOJI_PICKER_W = 498;
const EMOJI_PICKER_H = 509;

/**
 * A single message row inside an Inbox source card. Reuses the channel feed's
 * `MessageContent` renderer (markdown / mentions / emoji) and the same reaction
 * toggle flow as `MessageItem`, but without the hover action bar / context menu
 * that the inbox design omits. A hover "Jump" pill links back to the channel.
 */
export default function InboxMessage({ message, serverId, feedKey, onJump }: Props) {
  const { mutate } = useSWRConfig();
  const { settings } = useUserSettings();
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null);

  const author =
    message.author?.display_name ?? message.author?.username ?? "Unknown User";
  const nameColor = message.author?.color ?? undefined;

  async function toggleReaction(emoji: string, meReacted: boolean) {
    await mutationFetcher(
      REACTION_ENDPOINTS.me(
        message.channel_id,
        message.message_id,
        encodeURIComponent(emoji),
      ),
      { method: meReacted ? "DELETE" : "PUT" },
    );
    await mutate(feedKey);
  }

  async function addReaction(char: string) {
    setPicker(null);
    await mutationFetcher(
      REACTION_ENDPOINTS.me(
        message.channel_id,
        message.message_id,
        encodeURIComponent(char),
      ),
      { method: "PUT" },
    );
    await mutate(feedKey);
  }

  return (
    <article className={styles.message}>
      <Avatar
        alt={author}
        src={message.author?.avatar_url}
        seed={message.user_id}
        size={40}
        className={styles.messageAvatar}
      />
      <header className={styles.messageHead}>
        <span
          className={`${styles.messageAuthor}${nameColor ? " rc-name" : ""}`}
          style={nameColor ? ({ "--role-color": nameColor } as React.CSSProperties) : undefined}
        >
          {author}
        </span>
        <time className={styles.messageTime} dateTime={message.created_at}>
          {formatMessageTimestamp(message.created_at)}
        </time>
      </header>

      {message.content && (
        <div className={styles.messageBody}>
          <MessageContent
            content={message.content}
            jumbo={isJumboEmoji(message.content)}
            serverId={serverId ?? undefined}
          />
          {message.edited_at && <span className={styles.editedTag}>(edited)</span>}
        </div>
      )}

      {settings.show_reactions === 1 && message.reactions.length > 0 && (
        <div className={styles.reactions}>
          {message.reactions.map((r, i) =>
            r.emoji ? (
              <button
                key={`${r.emoji}-${i}`}
                type="button"
                title={`${r.count} ${r.count === 1 ? "person" : "people"} reacted${
                  r.me ? " (including you)" : ""
                }`}
                className={`${styles.reaction} ${r.me ? styles.reactionMe : ""}`}
                onClick={() => void toggleReaction(r.emoji as string, r.me)}
              >
                <Twemoji char={r.emoji} size={16} />
                <span className={styles.reactionCount}>{r.count}</span>
              </button>
            ) : null,
          )}
          <button
            type="button"
            className={styles.reactionAdd}
            aria-label="Add Reaction"
            onClick={(e) => setPicker({ x: e.clientX, y: e.clientY })}
          >
            <AddReactionIcon width={16} height={16} />
          </button>
        </div>
      )}

      <button
        type="button"
        className={styles.jumpButton}
        onClick={() => onJump(message)}
        aria-label={`Jump to ${author}'s message`}
      >
        Jump
      </button>

      {picker && (
        <EmojiPicker
          onSelect={addReaction}
          onClose={() => setPicker(null)}
          style={{
            left: Math.max(8, Math.min(picker.x, window.innerWidth - EMOJI_PICKER_W - 8)),
            top: Math.max(8, Math.min(picker.y, window.innerHeight - EMOJI_PICKER_H - 8)),
          }}
        />
      )}
    </article>
  );
}
