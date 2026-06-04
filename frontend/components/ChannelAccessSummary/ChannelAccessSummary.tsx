"use client";

import React, { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { ROLE_ENDPOINTS, MEMBER_ENDPOINTS } from "@/api/endpoints";
import { ChannelOverwriteEmbed, GuildMember, Role } from "@/lib/discord";
import { roleColorHex } from "@/lib/roleColor";
import Avatar from "@/components/common/Avatar/Avatar";
import RolePill from "@/components/common/RolePill/RolePill";
import styles from "./ChannelAccessSummary.module.css";

interface Props {
  serverId: number;
  /** The private channel's permission overwrites (Discord-compact shape). */
  overwrites: ChannelOverwriteEmbed[];
}

/**
 * "Who can access" row shown under a private channel's welcome intro — the
 * member avatars and role pills that were granted view access (the `@everyone`
 * deny is excluded). Mirrors Discord's empty-state access summary. Reuses the
 * shared `Avatar` + `RolePill` atoms.
 */
export default function ChannelAccessSummary({ serverId, overwrites }: Props) {
  const { data: roles } = useSWR<Role[]>(ROLE_ENDPOINTS.list(serverId), fetcher);
  const { data: members } = useSWR<GuildMember[]>(
    MEMBER_ENDPOINTS.list(serverId, { limit: 1000 }),
    fetcher,
  );

  const everyoneId = useMemo(
    () => roles?.find((r) => r.is_default)?.role_id ?? null,
    [roles],
  );
  const rolesById = useMemo(
    () => new Map((roles ?? []).map((r) => [r.role_id, r])),
    [roles],
  );
  const membersById = useMemo(
    () => new Map((members ?? []).map((m) => [m.user_id, m])),
    [members],
  );

  // Member overwrites → avatars; role overwrites (excluding @everyone) → pills.
  const memberIds = overwrites.filter((o) => o.type === 1).map((o) => Number(o.id));
  const roleIds = overwrites
    .filter((o) => o.type === 0 && Number(o.id) !== everyoneId)
    .map((o) => Number(o.id));

  if (memberIds.length === 0 && roleIds.length === 0) return null;

  return (
    <div className={styles.row}>
      {memberIds.length > 0 && (
        <div className={styles.avatars}>
          {memberIds.map((id) => {
            const m = membersById.get(id);
            const label = m ? m.display_name || m.username || "Member" : "Member";
            return (
              <span key={`m${id}`} className={styles.avatarWrap}>
                <Avatar
                  src={m?.avatar_url || m?.user_avatar_url}
                  alt={label}
                  size={24}
                  seed={id}
                />
              </span>
            );
          })}
        </div>
      )}
      {roleIds.map((id) => {
        const r = rolesById.get(id);
        if (!r) return null;
        return <RolePill key={`r${id}`} name={r.name} color={roleColorHex(r.color)} />;
      })}
    </div>
  );
}
