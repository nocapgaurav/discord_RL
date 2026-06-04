"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, MESSAGE_ENDPOINTS, THREAD_ENDPOINTS } from "@/api/endpoints";
import { Channel } from "@/lib/discord";
import { CloseIcon, ForumIcon } from "@/components/icons";
import styles from "./CreateThreadModal.module.css";

interface Props {
  channelId: number;
  serverId: number;
  starterMessageId: number | null;
  onClose: () => void;
}

export default function CreateThreadModal({
  channelId,
  serverId,
  starterMessageId,
  onClose,
}: Props) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setName("");
    setSubmitting(false);
  }, [starterMessageId]);

  const canCreate = name.trim().length > 0 && !submitting;

  async function create() {
    if (!canCreate) return;
    setSubmitting(true);
    try {
      const thread = await mutationFetcher<Channel>(THREAD_ENDPOINTS.create(channelId), {
        method: "POST",
        body: { name: name.trim(), starter_message_id: starterMessageId },
      });
      await Promise.all([
        mutate(GUILD_ENDPOINTS.channels(serverId)),
        mutate(MESSAGE_ENDPOINTS.list(channelId)),
      ]);
      onClose();
      router.push(`/channels/${serverId}/${thread.channel_id}`);
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.titleWrap}>
            <ForumIcon width={22} height={22} className={styles.titleIcon} />
            <h1 className={styles.title}>Create Thread</h1>
          </div>
          <button className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>
        <div className={styles.body}>
          <label className={styles.label}>Thread Name</label>
          <input
            className={styles.input}
            placeholder="New Thread"
            value={name}
            maxLength={100}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void create();
            }}
          />
        </div>
        <div className={styles.footer}>
          <button className={styles.cancel} onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button className={styles.create} onClick={create} disabled={!canCreate}>
            {submitting ? "Creating…" : "Create Thread"}
          </button>
        </div>
      </div>
    </div>
  );
}
