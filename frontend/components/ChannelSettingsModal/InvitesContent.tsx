"use client";

import React, { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS } from "@/api/endpoints";
import { ChannelInvite } from "@/lib/discord";
import { parseUtc } from "@/lib/time";
import Avatar from "@/components/common/Avatar";
import styles from "./InvitesContent.module.css";

interface Props {
  channelId: number;
}

function formatExpires(invite: ChannelInvite): string {
  if (!invite.expires_at) return "∞";
  const d = parseUtc(invite.expires_at);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function InvitesContent({ channelId }: Props) {
  const { data: invites } = useSWR<ChannelInvite[]>(
    CHANNEL_ENDPOINTS.invites(channelId),
    fetcher,
  );
  const { mutate } = useSWRConfig();
  const [paused, setPaused] = useState(false);

  const rows = invites ?? [];

  const handleRevoke = async (code: string) => {
    await mutationFetcher(`/api/invites/${code}`, { method: "DELETE" });
    await mutate(CHANNEL_ENDPOINTS.invites(channelId));
  };

  return (
    <div className={styles.root}>
      <h1 className={styles.heading}>Invites</h1>
      <p className={styles.subhead}>
        Here&apos;s a list of all active invite links. You can revoke any one or{" "}
        <button type="button" className={styles.inlineLink} disabled>
          create one
        </button>
        .
      </p>

      <button
        type="button"
        className={styles.pauseBtn}
        onClick={() => setPaused((p) => !p)}
      >
        {paused ? "Resume Invites" : "Pause Invites"}
      </button>

      <div className={styles.table}>
        <div className={styles.headerRow}>
          <span className={styles.colInviter}>Inviter</span>
          <span className={styles.colCode}>Invite Code</span>
          <span className={styles.colUses}>Uses</span>
          <span className={styles.colExpires}>Expires</span>
          <span className={styles.colRoles}>Roles</span>
          <span className={styles.colAction} aria-hidden="true" />
        </div>

        {rows.length === 0 ? (
          <div className={styles.empty}>No active invites for this channel.</div>
        ) : (
          rows.map((row) => (
            <div className={styles.row} key={row.invite_id}>
              <span className={styles.colInviter}>
                <Avatar
                  src={row.inviter_avatar_url}
                  alt={row.inviter_name ?? "Unknown"}
                  size={24}
                  seed={row.inviter_id ?? 0}
                />
                <span className={styles.inviterName}>
                  {row.inviter_name ?? "Unknown"}
                </span>
              </span>
              <span className={`${styles.colCode} ${styles.codeText}`}>
                {row.code}
              </span>
              <span className={styles.colUses}>{row.uses}</span>
              <span className={styles.colExpires}>{formatExpires(row)}</span>
              <span className={styles.colRoles}>—</span>
              <button
                type="button"
                className={styles.revokeBtn}
                onClick={() => handleRevoke(row.code)}
                aria-label={`Revoke invite ${row.code}`}
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
