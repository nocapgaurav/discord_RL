"use client";

import React, { useCallback, useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, INVITE_ENDPOINTS } from "@/api/endpoints";
import { GuildInvite } from "@/lib/discord";
import Button from "@/components/common/Button";
import InviteRow from "./InviteRow";
import InvitesEmptyState from "./InvitesEmptyState";
import CreateInviteModal from "./CreateInviteModal";
import styles from "./InvitesSection.module.css";

interface Props {
  guildId: number;
  guildName: string;
  invitesPaused: boolean;
  systemChannelId: number | null;
}

/**
 * Server Settings → People → Invites. Lists every active invite link for the
 * guild with a live expiry countdown, a server-wide Pause/Resume toggle, and a
 * "Create invite link" button that opens the Invite-friends modal.
 */
export default function InvitesSection({
  guildId,
  guildName,
  invitesPaused,
  systemChannelId,
}: Props) {
  const { mutate: globalMutate } = useSWRConfig();
  const { data, mutate: mutateList } = useSWR<GuildInvite[]>(
    INVITE_ENDPOINTS.list(guildId),
    fetcher,
  );
  const [paused, setPaused] = useState(invitesPaused);
  const [pausing, setPausing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // Keep the local toggle in sync when the guild detail revalidates.
  useEffect(() => setPaused(invitesPaused), [invitesPaused]);

  // Drive the per-row expiry countdown — re-render once per second.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const invites = data ?? [];

  const handleTogglePause = useCallback(async () => {
    if (pausing) return;
    setPausing(true);
    const next = !paused;
    try {
      await mutationFetcher(INVITE_ENDPOINTS.pause(guildId), {
        method: "PATCH",
        body: { paused: next },
      });
      setPaused(next);
      await globalMutate(GUILD_ENDPOINTS.detail(guildId));
    } catch (err) {
      console.error("Failed to toggle invite pause", err);
    } finally {
      setPausing(false);
    }
  }, [pausing, paused, guildId, globalMutate]);

  const handleRevoke = useCallback(
    async (code: string) => {
      try {
        await mutationFetcher(INVITE_ENDPOINTS.revoke(code), {
          method: "DELETE",
        });
        await mutateList();
      } catch (err) {
        console.error("Failed to revoke invite", err);
      }
    },
    [mutateList],
  );

  return (
    <div className={styles.root}>
      <h1 className={styles.title}>Invites</h1>

      <div className={styles.toolbar}>
        <span className={styles.activeLabel}>
          {invites.length > 0 ? "Active Invite Links" : "No Active Invite Links"}
        </span>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.pauseBtn}
            onClick={() => void handleTogglePause()}
            disabled={pausing}
          >
            {paused ? "Resume Invites" : "Pause Invites"}
          </button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            Create invite link
          </Button>
        </div>
      </div>

      {invites.length === 0 ? (
        <InvitesEmptyState />
      ) : (
        <div className={styles.table}>
          <div className={styles.headerRow}>
            <span className={styles.colInviter}>Inviter</span>
            <span className={styles.colCode}>Invite Code</span>
            <span className={styles.colUses}>Uses</span>
            <span className={styles.colExpires}>Expires</span>
            <span className={styles.colRoles}>Roles</span>
          </div>
          {invites.map((invite) => (
            <InviteRow
              key={invite.invite_id}
              invite={invite}
              now={tick}
              onRevoke={handleRevoke}
            />
          ))}
        </div>
      )}

      {createOpen && (
        <CreateInviteModal
          guildId={guildId}
          guildName={guildName}
          systemChannelId={systemChannelId}
          onClose={() => setCreateOpen(false)}
          onCreated={() => void mutateList()}
        />
      )}
    </div>
  );
}
