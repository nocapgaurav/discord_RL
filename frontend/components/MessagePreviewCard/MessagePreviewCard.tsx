"use client";

import React from "react";
import Image from "next/image";
import Avatar from "@/components/common/Avatar";
import MessageContent from "@/components/MessageContent";
import LottiePlayer from "@/components/common/LottiePlayer";
import { formatMessageTimestamp } from "@/lib/time";
import {
  Attachment,
  Message,
  isImageAttachment,
  isVideoAttachment,
  isLottieSticker,
} from "@/lib/discord";
import styles from "./MessagePreviewCard.module.css";

interface Props {
  message: Message;
}

/**
 * Read-only message preview used inside confirm modals (Delete Message,
 * Report Message). Mirrors Discord's modal preview shape: avatar floats left,
 * content sits with 72px left padding, attachments render inline up to
 * 300x300. No interactions, no reactions, no hover bar.
 */
export default function MessagePreviewCard({ message }: Props) {
  const author = message.author;
  const name = author?.display_name ?? author?.username ?? "Unknown";

  return (
    <div className={styles.row}>
      <div className={styles.avatarSlot}>
        <Avatar
          alt={name}
          src={author?.avatar_url}
          seed={message.user_id}
          size={40}
        />
      </div>
      <h2 className={styles.header}>
        <span
          className={`${styles.author}${author?.color ? " rc-name" : ""}`}
          style={author?.color ? ({ "--role-color": author.color } as React.CSSProperties) : undefined}
        >
          {name}
        </span>
        <span className={styles.timestamp}>
          {formatMessageTimestamp(message.created_at)}
        </span>
      </h2>
      {message.content && (
        <div className={styles.content}>
          <MessageContent content={message.content} />
        </div>
      )}
      {message.attachments.length > 0 && (
        <div className={styles.attachments}>
          {message.attachments.map((a) => (
            <PreviewAttachment key={a.attachment_id} attachment={a} />
          ))}
        </div>
      )}
    </div>
  );
}

function PreviewAttachment({ attachment }: { attachment: Attachment }) {
  if (isLottieSticker(attachment)) {
    return <LottiePlayer src={attachment.file_url} size={160} />;
  }
  if (isImageAttachment(attachment)) {
    return (
      <Image
        className={styles.attachmentImage}
        src={attachment.file_url}
        alt={attachment.description ?? attachment.file_name ?? "image"}
        width={attachment.width ?? 300}
        height={attachment.height ?? 300}
        unoptimized
      />
    );
  }
  if (isVideoAttachment(attachment)) {
    return (
      <video
        className={styles.attachmentImage}
        src={attachment.file_url}
        muted
        playsInline
        loop
        autoPlay
      />
    );
  }
  return (
    <span className={styles.attachmentFile}>
      {attachment.file_name ?? "file"}
    </span>
  );
}
