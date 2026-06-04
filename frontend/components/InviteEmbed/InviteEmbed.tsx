"use client";

import React, { useMemo } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, INVITE_ENDPOINTS } from "@/api/endpoints";
import { parseUtc } from "@/lib/time";
import ServerPreviewCard from "@/components/common/ServerPreviewCard";
import GuildIcon from "@/components/common/GuildIcon";
import styles from "./InviteEmbed.module.css";

/** Minimal slice of the invite-resolve response (GET /api/invites/{code}). */
interface ResolvedInvite {
  code: string;
  server_id: number;
  channel_id: number;
}

/** Minimal slice of the guild-detail response (GET /api/guilds/{id}). */
interface GuildDetail {
  server_id: number;
  name: string;
  icon_url: string | null;
  banner_swatch_index?: number;
  created_at: string;
}

interface GuildMember {
  user_id: number;
  /** Presence: `online` / `idle` / `dnd` / `offline`. */
  status?: string | null;
}

/** Discord's "Server Icon Color" preset banner gradient (swatch 0). */
const DEFAULT_BANNER =
  "radial-gradient(105.43% 127.05% at 50.1% 127.05%, rgb(118, 119, 125) 20.65%, rgb(44, 45, 50) 85.16%)";

/**
 * Renders an invite-link message as Discord's invite-embed card: server icon,
 * name, "N Online · N Members", "Est. <month year>", and a Join / Go to Server
 * button. Resolves the invite → guild detail → members on the fly (frontend
 * only, no embed payload on the message). Shows a compact fallback while
 * loading or if the invite is invalid/expired.
 *
 * `sentByMe` drives the button: an invite the current user shared shows
 * "Go to Server" (it's their own server); an invite someone else sent always
 * shows "Join", even if the user already happens to be a member.
 */
export default function InviteEmbed({
  code,
  sentByMe,
}: {
  code: string;
  sentByMe: boolean;
}) {
  const router = useRouter();

  const { data: invite, error: inviteError } = useSWR<ResolvedInvite>(
    INVITE_ENDPOINTS.resolve(code),
    fetcher,
  );
  const serverId = invite?.server_id ?? null;

  const { data: guild, error: guildError } = useSWR<GuildDetail>(
    serverId != null ? GUILD_ENDPOINTS.detail(serverId) : null,
    fetcher,
  );
  const { data: members } = useSWR<GuildMember[]>(
    serverId != null ? GUILD_ENDPOINTS.members(serverId) : null,
    fetcher,
  );

  const estDate = useMemo(() => {
    if (!guild?.created_at) return "";
    const d = parseUtc(guild.created_at);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  }, [guild?.created_at]);

  // Invalid / expired / revoked invite, or the guild failed to resolve —
  // Discord shows a muted "invite invalid" pill rather than a card (and we
  // avoid a permanent loader when GET /api/guilds/{id} errors).
  if (inviteError || guildError) {
    return <div className={styles.invalid}>Invalid Invite</div>;
  }
  if (!invite || !guild) {
    return <div className={styles.loading} aria-busy="true" />;
  }

  const memberCount = members?.length ?? 0;
  const onlineCount = (members ?? []).filter((m) => m.status === "online").length;

  const handleClick = () => {
    if (sentByMe) {
      router.push(`/channels/${guild.server_id}/${invite.channel_id}`);
    } else {
      router.push(`/invite/${code}`);
    }
  };

  return (
    <ServerPreviewCard
      className={styles.card}
      bannerGradient={DEFAULT_BANNER}
      icon={<GuildIcon name={guild.name} iconUrl={guild.icon_url} size={64} />}
      name={guild.name}
      meta={
        <>
          <div className={styles.stats}>
            <span className={styles.stat}>
              <span className={styles.dotOnline} />
              {onlineCount} Online
            </span>
            <span className={styles.stat}>
              <span className={styles.dotMember} />
              {memberCount} {memberCount === 1 ? "Member" : "Members"}
            </span>
          </div>
          {estDate && <div className={styles.est}>Est. {estDate}</div>}
          <button type="button" className={styles.joinBtn} onClick={handleClick}>
            {sentByMe ? "Go to Server" : "Join"}
          </button>
        </>
      }
    />
  );
}
