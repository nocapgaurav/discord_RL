"use client";

import React, { useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS, READ_STATE_ENDPOINTS } from "@/api/endpoints";
import ConfirmDangerModal from "@/components/ConfirmDangerModal";
import styles from "./LeaveGroupConfirmModal.module.css";

interface Props {
  isOpen: boolean;
  /** The group DM being left. */
  channelId: number;
  /** Group name shown in the title + body (member-name list when unnamed). */
  groupName: string;
  /** Dismiss without leaving. */
  onClose: () => void;
  /** Called after a successful leave (e.g. navigate away from the channel). */
  onLeft?: () => void;
}

/**
 * Discord's standard "Leave 'X'" confirmation for a group DM (the non-blocked
 * variant). Reuses {@link ConfirmDangerModal} for the shell and adds the
 * "Leave without notifying other members" checkbox. Owns the leave mutation +
 * cache invalidation so every entry point (rail menu, DM sidebar, chat header)
 * shares one implementation.
 */
export default function LeaveGroupConfirmModal({
  isOpen,
  channelId,
  groupName,
  onClose,
  onLeft,
}: Props) {
  const { mutate } = useSWRConfig();
  const [silent, setSilent] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function confirmLeave() {
    if (leaving) return;
    setLeaving(true);
    try {
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.close(channelId), { method: "DELETE" });
      await Promise.all([
        mutate(DM_CHANNEL_ENDPOINTS.list),
        mutate(READ_STATE_ENDPOINTS.list),
        mutate(
          (key) => typeof key === "string" && key.startsWith("/api/quick-switcher"),
        ),
      ]);
      onClose();
      onLeft?.();
    } finally {
      setLeaving(false);
    }
  }

  return (
    <ConfirmDangerModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={() => void confirmLeave()}
      title={`Leave '${groupName}'`}
      body={
        <>
          Are you sure you want to leave <strong>{groupName}</strong>? You won&apos;t be
          able to rejoin this group unless you are re-invited.
        </>
      }
      cancelLabel="Cancel"
      dangerLabel="Leave Group"
      width={480}
      extra={
        <label className={styles.notifyRow}>
          <input
            type="checkbox"
            className={styles.checkbox}
            checked={silent}
            onChange={(e) => setSilent(e.target.checked)}
          />
          <span>Leave without notifying other members</span>
        </label>
      }
    />
  );
}
