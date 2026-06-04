"use client";

import React, { useState } from "react";
import { Message } from "@/lib/discord";
import { channelIcon } from "@/lib/channelIcon";
import MessageList from "@/components/MessageList";
import MessageComposer from "@/components/MessageComposer";
import { ChannelLockBadgeIcon, CloseIcon } from "@/components/icons";
import styles from "./ChannelPreviewPanel.module.css";

interface Props {
  channelId: number;
  channelName: string;
  channelType: string;
  serverId: number;
  me: number;
  isPrivate?: boolean;
  onClose: () => void;
  onForward: (m: Message) => void;
}

/** Right-side channel preview opened from Browse Channels' "View" button.
 *  Mirrors ThreadPanel's split-view layout — reuses MessageList (which renders
 *  the "Mark As Read" unread banner) and MessageComposer (self-disables when
 *  the user lacks send permission). */
export default function ChannelPreviewPanel({
  channelId,
  channelName,
  channelType,
  serverId,
  me,
  isPrivate = false,
  onClose,
  onForward,
}: Props) {
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const Icon = channelIcon(channelType);

  return (
    <section className={styles.panel} aria-label={`${channelName} (channel preview)`}>
      <header className={styles.header}>
        <div className={styles.title}>
          <span className={styles.titleIconWrap}>
            <Icon width={20} height={20} className={styles.titleIcon} />
            {isPrivate && (
              <ChannelLockBadgeIcon width={9} height={9} className={styles.titleLock} />
            )}
          </span>
          <span className={styles.titleName}>{channelName}</span>
        </div>
        <button className={styles.headerIcon} aria-label="Close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </header>

      <MessageList
        channelId={channelId}
        serverId={serverId}
        me={me}
        channelName={channelName}
        isPrivate={isPrivate}
        onReply={setReplyTarget}
        onForward={onForward}
        onCreateThread={() => {}}
      />
      <MessageComposer
        channelId={channelId}
        channelName={channelName}
        serverId={serverId}
        replyTarget={replyTarget}
        onClearReply={() => setReplyTarget(null)}
        onCreatePoll={() => {}}
        onCreateThread={() => {}}
      />
    </section>
  );
}
