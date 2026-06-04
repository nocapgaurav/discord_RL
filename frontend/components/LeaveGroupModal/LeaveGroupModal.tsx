"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Avatar from "@/components/common/Avatar";
import { CheckCircleIcon, CloseIcon, InfoIcon } from "@/components/icons";
import styles from "./LeaveGroupModal.module.css";

/** A group member the current user has blocked (shown in the warning list). */
export interface BlockedGroupMember {
  user_id: number;
  name: string;
  avatar_url: string | null;
}

interface Props {
  isOpen: boolean;
  /** Blocked members present in the group — drives the "Someone you blocked is
   *  here" warning + the member rows. */
  blockedMembers: BlockedGroupMember[];
  /** Dismiss without leaving (Don't leave / Escape / overlay / close X). */
  onCancel: () => void;
  /** Confirm leaving the group. */
  onLeave: () => void;
}

/**
 * Discord's "Leave group?" confirmation — shown when leaving a group DM that
 * contains someone the current user has blocked. Warns that the block persists,
 * lists the blocked member(s), and notes the leave is silent + re-joining needs
 * an invite. Cone artwork header, Don't leave / Leave footer.
 */
export default function LeaveGroupModal({ isOpen, blockedMembers, onCancel, onLeave }: Props) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onCancel]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className={styles.overlay} onMouseDown={onCancel} role="presentation">
      <div
        className={styles.modal}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-group-title"
      >
        <header className={styles.header}>
          <button type="button" className={styles.close} aria-label="Close" onClick={onCancel}>
            <CloseIcon width={20} height={20} />
          </button>
          <div className={styles.art}>
            <Image src="/svg/leave-group-cone.svg" alt="" width={288} height={162} />
          </div>
          <h1 id="leave-group-title" className={styles.title}>
            Leave group?
          </h1>
          <p className={styles.subtitle}>
            Someone you blocked is here. If you leave, they will still be blocked.
          </p>
        </header>

        <main className={styles.body}>
          {blockedMembers.map((m) => (
            <div key={m.user_id} className={styles.row}>
              <Avatar src={m.avatar_url} alt={m.name} seed={m.user_id} size={32} />
              <span className={styles.rowText}>
                <strong>{m.name}</strong> is here
              </span>
            </div>
          ))}
          <div className={styles.row}>
            <CheckCircleIcon className={styles.rowIcon} width={24} height={24} />
            <span className={styles.rowText}>If you leave we won&apos;t notify anyone</span>
          </div>
          <div className={styles.row}>
            <InfoIcon className={styles.rowIcon} width={24} height={24} />
            <span className={styles.rowText}>To join this group again, ask a friend to add you</span>
          </div>
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancelBtn} onClick={onCancel}>
            Don&apos;t leave
          </button>
          <button type="button" className={styles.leaveBtn} onClick={onLeave}>
            Leave
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
