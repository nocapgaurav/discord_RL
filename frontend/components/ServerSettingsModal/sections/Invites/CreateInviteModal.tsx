"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, INVITE_ENDPOINTS } from "@/api/endpoints";
import { Channel, GuildInvite } from "@/lib/discord";
import { useFriends } from "@/lib/useFriends";
import Avatar from "@/components/common/Avatar";
import Select from "@/components/common/Select";
import { CloseIcon } from "@/components/icons";
import base from "@/components/GroupDMCreateModal/GroupDMCreateModal.module.css";
import styles from "./CreateInviteModal.module.css";

interface Props {
  guildId: number;
  guildName: string;
  /** Guild's system channel — Discord's default invite landing channel. */
  systemChannelId: number | null;
  onClose: () => void;
  /** Fires after a new invite link is generated so the table can revalidate. */
  onCreated: () => void;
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

/** "Max number of uses" options (0 = no limit). */
const MAX_USES_OPTIONS = [
  { value: "0", label: "No limit" },
  { value: "1", label: "1 use" },
  { value: "5", label: "5 uses" },
  { value: "10", label: "10 uses" },
  { value: "25", label: "25 uses" },
  { value: "50", label: "50 uses" },
  { value: "100", label: "100 uses" },
] as const;

const DEFAULT_EXPIRE = "604800"; // 7 days
const DEFAULT_MAX_USES = "0"; // unlimited

function expireLabel(seconds: string): string {
  return EXPIRE_OPTIONS.find((o) => o.value === seconds)?.label ?? "7 days";
}

/**
 * "Invite friends to {server}" modal opened from Server Settings → Invites.
 * Lists the current user's friends (cosmetic per-friend Invite buttons),
 * exposes the live invite link with a Copy button, and an "Edit invite link"
 * panel for expiry / max-uses that regenerates a real guild invite via the
 * backend.
 */
export default function CreateInviteModal({
  guildId,
  guildName,
  systemChannelId,
  onClose,
  onCreated,
}: Props) {
  const [query, setQuery] = useState("");
  const [invitedIds, setInvitedIds] = useState<number[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [expireSecs, setExpireSecs] = useState<string>(DEFAULT_EXPIRE);
  const [maxUses, setMaxUses] = useState<string>(DEFAULT_MAX_USES);
  const [generating, setGenerating] = useState(false);
  const ensured = useRef(false);

  // Landing channel: the first text channel (lowest position) of the guild.
  const { data: channels } = useSWR<Channel[]>(
    GUILD_ENDPOINTS.channels(guildId),
    fetcher,
  );
  const landingChannel = useMemo(() => {
    const text = (channels ?? [])
      .filter((c) => c.type === "text")
      .sort((a, b) => a.position - b.position);
    // Prefer the guild's system channel (Discord's default), else first text.
    const system = text.find((c) => c.channel_id === systemChannelId);
    return system ?? text[0] ?? null;
  }, [channels, systemChannelId]);

  // Existing invites — so we reuse one for the landing channel instead of
  // spawning a fresh row every time the modal opens.
  const { data: existingInvites } = useSWR<GuildInvite[]>(
    INVITE_ENDPOINTS.list(guildId),
    fetcher,
  );

  // Friends list (accepted relationships → hydrated user rows) via shared hook.
  const { friends } = useFriends();
  const filteredFriends = useMemo(() => {
    const all = friends;
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (u) =>
        (u.display_name ?? "").toLowerCase().includes(q) ||
        (u.username ?? "").toLowerCase().includes(q),
    );
  }, [friends, query]);

  const createInvite = useCallback(
    async (channelId: number, secs: string, uses: string): Promise<void> => {
      try {
        const created = await mutationFetcher<GuildInvite>(
          INVITE_ENDPOINTS.create(guildId),
          {
            method: "POST",
            body: {
              channel_id: channelId,
              max_age_secs: Number(secs),
              max_uses: Number(uses),
            },
          },
        );
        setCode(created.code);
        onCreated();
      } catch (err) {
        console.error("Failed to create invite link", err);
      }
    },
    [guildId, onCreated],
  );

  // Ensure a link exists once the landing channel + existing invites resolve.
  // Reuse the newest existing invite for that channel if present.
  useEffect(() => {
    if (ensured.current || !landingChannel || existingInvites === undefined) return;
    ensured.current = true;
    const reusable = existingInvites.find(
      (i) => i.channel_id === landingChannel.channel_id,
    );
    if (reusable) {
      setCode(reusable.code);
    } else {
      void createInvite(landingChannel.channel_id, DEFAULT_EXPIRE, DEFAULT_MAX_USES);
    }
  }, [landingChannel, existingInvites, createInvite]);

  const handleGenerate = useCallback(async () => {
    if (generating || !landingChannel) return;
    setGenerating(true);
    try {
      await createInvite(landingChannel.channel_id, expireSecs, maxUses);
      setCopied(false);
    } finally {
      setGenerating(false);
    }
  }, [generating, landingChannel, expireSecs, maxUses, createInvite]);

  const inviteOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const inviteLink = code ? `${inviteOrigin}/invite/${code}` : "";

  const handleCopy = useCallback(async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
    } catch {
      // Clipboard may be unavailable; leave the button label unchanged.
    }
  }, [inviteLink]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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
      <div className={base.modal}>
        <header className={base.header}>
          <h2 className={base.title}>Invite friends to {guildName}</h2>
          <button type="button" className={base.closeBtn} aria-label="Close" onClick={onClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </header>
        <p className={base.subhead}>
          Recipients will land in{" "}
          <strong className={styles.channelTag}>
            # {landingChannel?.name ?? "general"}
          </strong>
        </p>

        <input
          type="text"
          className={styles.searchBox}
          placeholder="Search for friends"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className={base.friendList}>
          {filteredFriends.length === 0 ? (
            <div className={base.empty}>No friends found.</div>
          ) : (
            filteredFriends.map((u) => {
              const invited = invitedIds.includes(u.user_id);
              return (
                <div key={u.user_id} className={styles.friendRow}>
                  <Avatar
                    src={u.avatar_url}
                    alt={u.display_name ?? u.username}
                    seed={u.user_id}
                    size={32}
                  />
                  <span className={styles.friendName}>{u.display_name ?? u.username}</span>
                  <span className={styles.friendHandle}>{u.username}</span>
                  <button
                    type="button"
                    className={`${styles.inviteBtn} ${invited ? styles.inviteBtnDone : ""}`}
                    onClick={() =>
                      setInvitedIds((prev) =>
                        prev.includes(u.user_id) ? prev : [...prev, u.user_id],
                      )
                    }
                    disabled={invited}
                  >
                    {invited ? "Sent" : "Invite"}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className={styles.linkSection}>
          <p className={styles.linkLabel}>Or, send a server invite link to a friend</p>
          <div className={styles.linkRow}>
            <input
              type="text"
              className={styles.linkInput}
              readOnly
              value={inviteLink}
              placeholder="Generating link…"
            />
            <button
              type="button"
              className={styles.copyBtn}
              onClick={() => void handleCopy()}
              disabled={!inviteLink}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className={styles.linkFootnote}>
            Your invite link expires in {expireLabel(expireSecs)}.{" "}
            <button
              type="button"
              className={styles.editLink}
              onClick={() => setEditOpen((v) => !v)}
            >
              Edit invite link.
            </button>
          </p>

          {editOpen && (
            <div className={styles.editPanel}>
              <label className={styles.editLabel}>Expire after</label>
              <Select
                value={expireSecs}
                options={EXPIRE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                onChange={setExpireSecs}
                ariaLabel="Expire after"
              />
              <label className={styles.editLabel}>Max number of uses</label>
              <Select
                value={maxUses}
                options={MAX_USES_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                onChange={setMaxUses}
                ariaLabel="Max number of uses"
              />
              <button
                type="button"
                className={styles.generateBtn}
                onClick={() => void handleGenerate()}
                disabled={generating || !landingChannel}
              >
                Generate a New Link
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
