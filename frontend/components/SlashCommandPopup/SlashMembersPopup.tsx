"use client";

import React, { useEffect, useMemo, useRef } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import {
  USER_ENDPOINTS,
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
} from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import { useCurrentUser } from "@/lib/useCurrentUser";
import styles from "./SlashQuery.module.css";

export interface MemberRow {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface DMChannelRow {
  channel_id: number;
  type: string;
  recipient_ids: number[];
}

interface GuildMemberRow {
  user_id: number;
  nickname: string | null;
}

/**
 * Hook — returns the user list the `/msg user` picker should show, scoped to
 * the current channel.
 *   • DM context → only the channel's participants (me + the DM's recipients).
 *   • Server context → all members of the server.
 * The full list is fetched once, then filtered by `query` client-side. Used by
 * both SlashMembersPopup (rendering) and the parent MessageComposer (keyboard
 * nav over the same canonical list).
 */
export function useUserPickerSource(
  scope: "dm" | "server",
  channelId: number,
  serverId: number | undefined,
  query: string,
): MemberRow[] {
  const { userId: currentUserId, user: currentUser } = useCurrentUser();

  // DM path — pull the user's DM list, find the matching channel, then hydrate
  // [me, ...recipients] from USER_ENDPOINTS.byIds.
  const { data: dmList } = useSWR<DMChannelRow[]>(
    scope === "dm" ? DM_CHANNEL_ENDPOINTS.list : null,
    fetcher,
  );
  const dmUserIds = useMemo(() => {
    if (scope !== "dm" || !dmList || currentUserId === undefined) return [];
    const row = dmList.find((c) => c.channel_id === channelId);
    if (!row) return [];
    return [currentUserId, ...row.recipient_ids];
  }, [scope, dmList, channelId, currentUserId]);

  // Server path — pull all members, then hydrate via USER_ENDPOINTS.byIds.
  const { data: guildMembers } = useSWR<GuildMemberRow[]>(
    scope === "server" && serverId !== undefined
      ? GUILD_ENDPOINTS.members(serverId)
      : null,
    fetcher,
  );
  const guildUserIds = useMemo(() => {
    if (scope !== "server" || !guildMembers) return [];
    return guildMembers.map((m) => m.user_id);
  }, [scope, guildMembers]);

  const ids = scope === "dm" ? dmUserIds : guildUserIds;
  const { data: users } = useSWR<MemberRow[]>(
    ids.length > 0 ? USER_ENDPOINTS.byIds(ids) : null,
    fetcher,
  );

  // For DMs, the byIds response may not include `me` if the endpoint excludes
  // the current user — fall back to the live current-user profile.
  const augmented = useMemo<MemberRow[]>(() => {
    if (!users) return [];
    if (scope !== "dm" || currentUserId === undefined) return users;
    const hasMe = users.some((u) => u.user_id === currentUserId);
    if (hasMe) return users;
    if (!currentUser) return users;
    const me: MemberRow = {
      user_id: currentUserId,
      username: currentUser.username ?? "",
      display_name: currentUser.display_name ?? null,
      avatar_url: currentUser.avatar_url ?? null,
    };
    return [me, ...users];
  }, [users, scope, currentUserId, currentUser]);

  return useMemo(() => {
    if (augmented.length === 0) return [];
    const q = query.trim().toLowerCase();
    if (!q) return augmented;
    return augmented.filter((u) => {
      const display = (u.display_name ?? "").toLowerCase();
      const username = (u.username ?? "").toLowerCase();
      return display.includes(q) || username.includes(q);
    });
  }, [augmented, query]);
}

interface Props {
  members: MemberRow[];
  selectedIndex: number;
  onHover: (index: number) => void;
  onPick: (user: MemberRow) => void;
}

/** Members picker — purely presentational. Parent owns the list + index. */
export default function SlashMembersPopup({ members, selectedIndex, onHover, onPick }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.children[selectedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (members.length === 0) return null;

  return (
    <div className={styles.popup}>
      <div className={styles.header}>
        <span className={styles.headerLabel}>Members</span>
      </div>
      <div ref={listRef} className={styles.memberList}>
        {members.map((u, i) => (
          <button
            key={u.user_id}
            type="button"
            className={`${styles.memberRow} ${i === selectedIndex ? styles.memberRowActive : ""}`}
            onMouseEnter={() => onHover(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(u);
            }}
          >
            <Avatar
              src={u.avatar_url}
              alt={u.display_name ?? u.username}
              seed={u.user_id}
              size={28}
            />
            <span className={styles.memberName}>{u.display_name ?? u.username}</span>
            <span className={styles.memberHandle}>{u.username}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
