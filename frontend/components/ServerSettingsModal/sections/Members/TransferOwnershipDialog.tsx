"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Avatar from "@/components/common/Avatar";
import { CloseIcon } from "@/components/icons";
import type { GuildMember } from "@/lib/discord";
import styles from "./TransferOwnershipDialog.module.css";

interface Props {
  open: boolean;
  /** The member who will become the new owner. */
  member: GuildMember | null;
  guildName: string;
  /** Disables the buttons while the transfer request is in flight. */
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

function memberName(m: GuildMember): string {
  return m.nickname || m.display_name || m.username || "Unknown";
}

/**
 * "Transfer Server Ownership" confirmation — fired from the member 3-dot menu
 * (owner only). The destructive confirm stays disabled until the owner ticks
 * the acknowledgement checkbox, matching Discord's flow.
 */
export default function TransferOwnershipDialog({
  open,
  member,
  guildName,
  busy,
  onClose,
  onConfirm,
}: Props) {
  const [acknowledged, setAcknowledged] = useState(false);

  // Block every dismiss path (Escape / backdrop / close button) while the
  // transfer is in flight — the request is irreversible, so the UI must not
  // look canceled while it continues in the background.
  const handleClose = useCallback(() => {
    if (busy) return;
    onClose();
  }, [busy, onClose]);

  // Reset the checkbox each time the dialog opens.
  useEffect(() => {
    if (open) setAcknowledged(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleClose]);

  if (!open || !member || typeof document === "undefined") return null;

  const name = memberName(member);

  return createPortal(
    <div className={styles.overlay} onMouseDown={handleClose} role="presentation">
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-owner-title"
      >
        <header className={styles.header}>
          <h1 id="transfer-owner-title" className={styles.title}>
            Transfer Server Ownership
          </h1>
          <button type="button" className={styles.close} aria-label="Close" onClick={handleClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <main className={styles.body}>
          <div className={styles.target}>
            <Avatar
              src={member.user_avatar_url || member.avatar_url}
              alt={name}
              seed={member.user_id}
              size={40}
            />
            <div className={styles.targetText}>
              <span className={styles.targetName}>{name}</span>
              {member.username && <span className={styles.targetUsername}>{member.username}</span>}
            </div>
          </div>

          <label className={styles.acknowledge}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            <span>
              I acknowledge that by transferring ownership of <strong>{guildName}</strong> to{" "}
              <strong>{name}</strong>, this action is permanent and cannot be undone.
            </span>
          </label>
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancel} onClick={handleClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.confirm}
            onClick={onConfirm}
            disabled={!acknowledged || busy}
          >
            Transfer Ownership
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
