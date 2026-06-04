"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, MESSAGE_ENDPOINTS, THREAD_ENDPOINTS } from "@/api/endpoints";
import { Channel } from "@/lib/discord";
import { ThreadsIcon, CloseIcon, EmojiIcon, ChannelLockBadgeIcon } from "@/components/icons";
import ConfirmDangerModal from "@/components/ConfirmDangerModal";
import styles from "./NewThreadPanel.module.css";

interface Props {
  /** Parent channel the thread is created under. */
  channelId: number;
  serverId: number;
  onClose: () => void;
}

/**
 * Discord's right-side "New Thread" panel — thread name, private toggle, and a
 * starter-message composer. The starter message is required; sending it creates
 * the thread, posts the first message, and opens the thread panel.
 */
export default function NewThreadPanel({ channelId, serverId, onClose }: Props) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [message, setMessage] = useState("");
  const [showError, setShowError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Dirty-form guard — closing while the user has typed anything routes
  // through Discord's "Are you sure you want to go?" confirm.
  const [confirmExit, setConfirmExit] = useState(false);
  const isDirty = name.trim().length > 0 || isPrivate || message.trim().length > 0;
  const handleClose = () => {
    if (isDirty) setConfirmExit(true);
    else onClose();
  };

  async function create() {
    if (submitting) return;
    if (!message.trim()) {
      setShowError(true);
      return;
    }
    setSubmitting(true);
    try {
      const thread = await mutationFetcher<Channel>(THREAD_ENDPOINTS.create(channelId), {
        method: "POST",
        body: { name: name.trim() || "New Thread", is_private: isPrivate },
      });
      await mutationFetcher(MESSAGE_ENDPOINTS.create(thread.channel_id), {
        method: "POST",
        body: { content: message.trim() },
      });
      await Promise.all([
        mutate(GUILD_ENDPOINTS.channels(serverId)),
        mutate(MESSAGE_ENDPOINTS.list(channelId)),
        mutate(MESSAGE_ENDPOINTS.list(thread.channel_id)),
      ]);
      onClose();
      router.push(`/channels/${serverId}/${channelId}/threads/${thread.channel_id}`);
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <section className={styles.panel} aria-label="Create Thread">
      <header className={styles.header}>
        <div className={styles.title}>
          <ThreadsIcon width={20} height={20} className={styles.titleIcon} />
          <h1 className={styles.titleText}>New Thread</h1>
        </div>
        <button className={styles.headerIcon} aria-label="Close" onClick={handleClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </header>

      <div className={styles.body}>
        <div className={styles.iconWrap}>
          <ThreadsIcon width={32} height={32} />
          {isPrivate && (
            <ChannelLockBadgeIcon width={14} height={14} className={styles.iconLock} />
          )}
        </div>

        <label className={styles.label} htmlFor="thread-name">
          Thread Name
        </label>
        <input
          id="thread-name"
          className={styles.input}
          placeholder="New Thread"
          value={name}
          maxLength={100}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />

        <span className={styles.label}>Private Thread</span>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
          />
          <span>Only people you invite and moderators can see</span>
        </label>
        {isPrivate && (
          <p className={styles.privateHint}>You can invite new people by @mentioning them.</p>
        )}
      </div>

      <div className={styles.composerWrap}>
        {showError && <div className={styles.error}>Starter Message is required</div>}
        <div className={`${styles.composer} ${showError ? styles.composerError : ""}`}>
          <textarea
            className={styles.composerInput}
            placeholder="Enter a message to start the conversation!"
            value={message}
            rows={1}
            onChange={(e) => {
              setMessage(e.target.value);
              if (e.target.value.trim()) setShowError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void create();
              }
            }}
          />
          <button className={styles.emojiBtn} aria-label="Add Emoji" type="button">
            <EmojiIcon width={24} height={24} />
          </button>
        </div>
      </div>

      <ConfirmDangerModal
        isOpen={confirmExit}
        onClose={() => setConfirmExit(false)}
        onConfirm={() => {
          setConfirmExit(false);
          onClose();
        }}
        title="Are you sure you want to go?"
        body="Any changes you made will be lost if you exit now."
        cancelLabel="Back to editing"
        dangerLabel="Exit"
        width={400}
      />
    </section>
  );
}
