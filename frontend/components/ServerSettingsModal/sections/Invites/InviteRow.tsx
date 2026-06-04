"use client";

import React from "react";
import Avatar from "@/components/common/Avatar";
import { XmarkIcon } from "@/components/icons";
import { GuildInvite } from "@/lib/discord";
import { formatInviteCountdown } from "@/lib/time";
import styles from "./InvitesSection.module.css";

interface Props {
  invite: GuildInvite;
  /** Live tick value — re-renders the countdown every second from the parent. */
  now: number;
  onRevoke: (code: string) => void;
}

/**
 * One row of the Server Settings → Invites table: inviter (avatar + name with
 * #channel subtext), invite code (mono), uses, live expiry countdown, roles,
 * and the revoke action.
 */
export default function InviteRow({ invite, now, onRevoke }: Props) {
  // `now` is referenced so React re-runs the countdown each tick.
  void now;
  const inviterName = invite.inviter_name ?? "Unknown";
  return (
    <div className={styles.row}>
      <span className={styles.colInviter}>
        <Avatar
          src={invite.inviter_avatar_url}
          alt={inviterName}
          size={32}
          seed={invite.inviter_id ?? 0}
        />
        <span className={styles.inviterText}>
          <span className={styles.inviterName}>{inviterName}</span>
          {invite.channel_name ? (
            <span className={styles.inviterChannel}>#{invite.channel_name}</span>
          ) : null}
        </span>
      </span>
      <span className={styles.colCode}>{invite.code}</span>
      <span className={styles.colUses}>{invite.uses}</span>
      <span className={styles.colExpires}>
        {formatInviteCountdown(invite.expires_at)}
      </span>
      <span className={styles.colRoles} aria-hidden="true" />
      <button
        type="button"
        className={styles.revokeBtn}
        onClick={() => onRevoke(invite.code)}
        aria-label={`Revoke invite ${invite.code}`}
      >
        <XmarkIcon width={16} height={16} />
      </button>
    </div>
  );
}
