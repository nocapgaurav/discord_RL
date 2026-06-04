"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
  INVITE_ENDPOINTS,
  MESSAGE_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import { Channel, GuildInvite } from "@/lib/discord";
import { useFriends, type FriendRow } from "@/lib/useFriends";
import { useEscapeKey } from "@/lib/useEscapeKey";
import Avatar from "@/components/common/Avatar";
import GroupDMIcon from "@/components/common/GroupDMIcon";
import { CloseIcon, HashtagIcon, MembersIcon, SearchIcon } from "@/components/icons";
import base from "@/components/GroupDMCreateModal/GroupDMCreateModal.module.css";
import styles from "@/components/ServerSettingsModal/sections/Invites/CreateInviteModal.module.css";
import local from "./ServerInviteModal.module.css";

interface Props {
  guildId: number;
  guildName: string;
  /** Guild's system channel — Discord's default invite landing channel. */
  systemChannelId: number | null;
  onClose: () => void;
}

/** Slice of /api/users/@me/channels we need to list group DMs as invite rows. */
interface DmChannel {
  channel_id: number;
  type: "dm" | "group_dm" | string;
  name: string | null;
  recipient_ids: number[];
  icon: string | null;
}

/** A unified row in the invite list — either a single friend or a group DM. */
interface InviteItem {
  kind: "friend" | "group";
  /** Stable list key + invited-state key, e.g. "friend:5" / "group:42". */
  id: string;
  /** Primary line (friend display name, or the group's combined member names). */
  label: string;
  /** Secondary handle (friends only). */
  handle?: string;
  /** Friend avatar url. */
  avatarUrl?: string | null;
  /** Group custom-icon url. */
  icon?: string | null;
  /** Deterministic avatar color seed (user id / channel id). */
  seed: number;
}

/** "Expire after" options — seconds (0 = never). Mirrors Discord's menu. */
const EXPIRE_OPTIONS = [
  { value: "1800", label: "30 minutes" },
  { value: "3600", label: "1 hour" },
  { value: "21600", label: "6 hours" },
  { value: "43200", label: "12 hours" },
  { value: "86400", label: "1 day" },
  { value: "604800", label: "7 days" },
  { value: "0", label: "Never" },
] as const;

const DEFAULT_EXPIRE = "604800"; // 7 days
const DEFAULT_MAX_USES = "0"; // unlimited

function expireLabel(seconds: string): string {
  return EXPIRE_OPTIONS.find((o) => o.value === seconds)?.label ?? "7 days";
}

/**
 * "Invite friends to {server}" modal — opened from the server header's invite
 * button (the person-plus icon). Lists the current user's friends with a
 * per-friend Invite button, exposes the live server invite link with a Copy
 * button, and an "Edit invite link" panel for expiry / max-uses that
 * regenerates a real guild invite via the backend.
 *
 * Adapted from `CreateInviteModal` (Server Settings → Invites). That one stays
 * dedicated to the settings surface; this is the standalone header-triggered
 * variant, so the two can evolve independently.
 */
export default function ServerInviteModal({
  guildId,
  guildName,
  systemChannelId,
  onClose,
}: Props) {
  const [query, setQuery] = useState("");
  const [invitedIds, setInvitedIds] = useState<string[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const ensured = useRef(false);
  // The link footer is disabled; expiry is a fixed default used only for the
  // "expires in 7 days" label (the link is still created once on open for
  // display).
  const expireSecs = DEFAULT_EXPIRE;

  // Landing channel: prefer the guild's system channel (Discord's default),
  // else the first text channel by position.
  const { data: channels } = useSWR<Channel[]>(GUILD_ENDPOINTS.channels(guildId), fetcher);
  const landingChannel = useMemo(() => {
    const text = (channels ?? [])
      .filter((c) => c.type === "text")
      .sort((a, b) => a.position - b.position);
    const system = text.find((c) => c.channel_id === systemChannelId);
    return system ?? text[0] ?? null;
  }, [channels, systemChannelId]);

  // Existing invites — reuse one for the landing channel instead of spawning a
  // fresh row every time the modal opens.
  const { data: existingInvites } = useSWR<GuildInvite[]>(
    INVITE_ENDPOINTS.list(guildId),
    fetcher,
  );

  // Friends list (accepted relationships → hydrated user rows) via shared hook.
  const { friends } = useFriends();

  // Group DMs the user is in — Discord lists these alongside friends so you can
  // invite an entire existing group to the server in one click.
  const { data: dmChannels } = useSWR<DmChannel[]>(DM_CHANNEL_ENDPOINTS.list, fetcher);
  const groupDms = useMemo(
    () => (dmChannels ?? []).filter((c) => c.type === "group_dm"),
    [dmChannels],
  );

  // Hydrate every group member's name so group rows can read
  // "alice, bob, carol" when the group has no explicit name. Friends are
  // already hydrated; fetch the union of remaining group-member ids.
  const memberIdsToHydrate = useMemo(() => {
    const known = new Set(friends.map((f) => f.user_id));
    const need = new Set<number>();
    for (const g of groupDms) {
      for (const id of g.recipient_ids) if (!known.has(id)) need.add(id);
    }
    return [...need].sort((a, b) => a - b);
  }, [groupDms, friends]);
  const { data: extraMembers } = useSWR<FriendRow[]>(
    memberIdsToHydrate.length > 0 ? USER_ENDPOINTS.byIds(memberIdsToHydrate) : null,
    fetcher,
  );
  const userById = useMemo(() => {
    const map = new Map<number, FriendRow>();
    for (const u of friends) map.set(u.user_id, u);
    for (const u of extraMembers ?? []) map.set(u.user_id, u);
    return map;
  }, [friends, extraMembers]);

  // Unified, searchable invite list — group DMs first (matching Discord's
  // ordering), then individual friends.
  const items = useMemo<InviteItem[]>(() => {
    const groups: InviteItem[] = groupDms.map((g) => ({
      kind: "group",
      id: `group:${g.channel_id}`,
      label:
        g.name ??
        g.recipient_ids
          .map((id) => userById.get(id)?.display_name ?? userById.get(id)?.username ?? "…")
          .join(", "),
      icon: g.icon,
      seed: g.channel_id,
    }));
    const people: InviteItem[] = friends.map((u) => ({
      kind: "friend",
      id: `friend:${u.user_id}`,
      label: u.display_name ?? u.username,
      handle: u.username,
      avatarUrl: u.avatar_url,
      seed: u.user_id,
    }));
    return [...groups, ...people];
  }, [groupDms, friends, userById]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        (it.handle ?? "").toLowerCase().includes(q),
    );
  }, [items, query]);

  const createInvite = useCallback(
    async (channelId: number, secs: string, uses: string): Promise<void> => {
      const created = await mutationFetcher<GuildInvite>(INVITE_ENDPOINTS.create(guildId), {
        method: "POST",
        body: {
          channel_id: channelId,
          max_age_secs: Number(secs),
          max_uses: Number(uses),
        },
      });
      // Refresh the invites cache so the reuse path sees this new row, then
      // surface the code. Errors propagate to the caller (the bootstrap effect)
      // so a failed create can be retried.
      await mutate(INVITE_ENDPOINTS.list(guildId));
      setCode(created.code);
    },
    [guildId],
  );

  // Per-friend / per-group "Invite" — DMs the recipient the single existing
  // server invite link (the one shown in the Copy field), like Discord. The
  // recipient's DM renders it as an invite-embed card. Reuses the one link
  // (no new invites-table row per click). Marks the row "Sent" optimistically.
  const handleInviteFriend = useCallback(
    async (item: InviteItem) => {
      if (invitedIds.includes(item.id) || !code) return;
      setInvitedIds((prev) => [...prev, item.id]);
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const link = `${origin}/invite/${code}`;
      try {
        let channelId: number;
        if (item.kind === "group") {
          // Group DM is already a channel — post straight into it.
          channelId = item.seed;
        } else {
          // 1:1 friend — find-or-create the DM channel, then post.
          const dm = await mutationFetcher<{ channel_id: number }>(
            DM_CHANNEL_ENDPOINTS.create,
            { method: "POST", body: { recipient_id: item.seed } },
          );
          channelId = dm.channel_id;
        }
        await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
          method: "POST",
          body: { content: link },
        });
      } catch (err) {
        console.error("Failed to send invite DM", err);
        setInvitedIds((prev) => prev.filter((id) => id !== item.id));
      }
    },
    [invitedIds, code],
  );

  // Ensure a link exists once the landing channel + existing invites resolve.
  // Reuse the newest existing invite for that channel if present.
  useEffect(() => {
    if (ensured.current || !landingChannel || existingInvites === undefined) return;
    const reusable = existingInvites.find((i) => i.channel_id === landingChannel.channel_id);
    if (reusable) {
      ensured.current = true;
      setCode(reusable.code);
      return;
    }
    // Mark the in-flight attempt so the effect doesn't re-fire while the POST
    // is pending, but only latch `ensured` permanently on success — a failed
    // create resets the flag so a later render can retry.
    ensured.current = true;
    void createInvite(landingChannel.channel_id, DEFAULT_EXPIRE, DEFAULT_MAX_USES).catch(
      (err) => {
        ensured.current = false;
        console.error("Failed to create invite link", err);
      },
    );
  }, [landingChannel, existingInvites, createInvite]);

  const inviteOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const inviteLink = code ? `${inviteOrigin}/invite/${code}` : "";

  useEscapeKey(onClose);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={`${base.overlay} ${styles.overlayBoost}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Invite friends to ${guildName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`${base.modal} ${local.modal}`}>
        <header className={`${base.header} ${local.header}`}>
          <h2 className={base.title}>Invite friends to {guildName}</h2>
          <button type="button" className={base.closeBtn} aria-label="Close" onClick={onClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </header>
        <p className={`${base.subhead} ${local.subhead}`}>
          Recipients will land in{" "}
          <strong className={styles.channelTag}>
            <HashtagIcon width={16} height={16} /> {landingChannel?.name ?? "general"}
          </strong>
        </p>

        <div className={local.searchRow}>
          <SearchIcon width={20} height={20} className={local.searchIcon} />
          <input
            type="text"
            className={local.searchInput}
            placeholder="Search for friends"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className={`${base.friendList} ${local.friendList}`}>
          {filteredItems.length === 0 ? (
            <div className={base.empty}>No friends found.</div>
          ) : (
            filteredItems.map((it) => {
              const invited = invitedIds.includes(it.id);
              return (
                <div key={it.id} className={`${styles.friendRow} ${local.friendRow}`}>
                  {it.kind === "group" ? (
                    it.icon ? (
                      <GroupDMIcon src={it.icon} alt={it.label} size={32} />
                    ) : (
                      <span className={local.groupAvatar} aria-hidden="true">
                        <MembersIcon width={18} height={18} />
                      </span>
                    )
                  ) : (
                    <Avatar src={it.avatarUrl} alt={it.label} seed={it.seed} size={32} />
                  )}
                  <span className={local.meta}>
                    <span className={styles.friendName}>{it.label}</span>
                    {it.handle && <span className={local.handle}>{it.handle}</span>}
                  </span>
                  <button
                    type="button"
                    className={`${styles.inviteBtn} ${invited ? styles.inviteBtnDone : ""}`}
                    onClick={() => void handleInviteFriend(it)}
                    disabled={invited || !landingChannel}
                  >
                    {invited ? "Sent" : "Invite"}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Invite-link footer is disabled — invite friends via the per-friend
            buttons above. Grayed out + non-interactive (aria-disabled). */}
        <div
          className={`${styles.linkSection} ${local.linkSection} ${local.disabledSection}`}
          aria-disabled="true"
        >
          <p className={`${styles.linkLabel} ${local.linkLabel}`}>
            Or send a server invite link to a friend
          </p>
          <div className={styles.linkRow}>
            <input
              type="text"
              className={styles.linkInput}
              readOnly
              disabled
              value={inviteLink}
              placeholder="Generating link…"
              tabIndex={-1}
            />
            <button type="button" className={styles.copyBtn} disabled tabIndex={-1}>
              Copy
            </button>
          </div>
          <p className={styles.linkFootnote}>
            Your invite link expires in {expireLabel(expireSecs)}.{" "}
            <span className={styles.editLink}>Edit invite link.</span>
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
