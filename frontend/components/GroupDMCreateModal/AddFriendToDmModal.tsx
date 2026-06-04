"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import { mutationFetcher } from "@/lib/fetcher";
import { RELATIONSHIP_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon } from "@/components/icons";
import styles from "./AddFriendToDmModal.module.css";

interface Props {
  /** Username of the non-friend the user tried to add. */
  username: string;
  onClose: () => void;
}

/**
 * Discord's "Add Friends to DM" gate. Group DMs can only include accepted
 * friends — when the user picks a non-friend from the create-modal search, this
 * appears: a Send Friend Request button that, once clicked, becomes a disabled
 * "Friend Request Sent" state until the other person accepts.
 */
export default function AddFriendToDmModal({ username, onClose }: Props) {
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function sendRequest() {
    if (sent || submitting) return;
    setSubmitting(true);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.addByUsername, {
        method: "POST",
        body: { username },
      });
      setSent(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h1 className={styles.title}>Add Friends to DM</h1>
          <button className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>
        <p className={styles.body}>
          You need to be friends with <strong>{username}</strong> to start a
          group DM.
        </p>
        <button
          type="button"
          className={`${styles.action} ${sent ? styles.actionSent : ""}`}
          onClick={sendRequest}
          disabled={sent || submitting}
        >
          {sent ? "Friend Request Sent" : "Send Friend Request"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
