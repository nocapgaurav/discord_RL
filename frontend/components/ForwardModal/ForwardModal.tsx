"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, MESSAGE_ENDPOINTS } from "@/api/endpoints";
import {
  Channel,
  Guild,
  Message,
  Attachment,
  VOICE_TYPES,
  isImageAttachment,
} from "@/lib/discord";
import {
  CloseIcon,
  SearchIcon,
  HashtagIcon,
  ForumIcon,
  VolumeIcon,
  CheckIcon,
  ForwardIcon,
  ImageAttachmentIcon,
} from "@/components/icons";
import GuildIcon from "@/components/common/GuildIcon";
import styles from "./ForwardModal.module.css";

interface Props {
  message: Message;
  onClose: () => void;
}

// Channel type → small badge icon overlaid on the guild icon. Voice / stage
// channels are filtered out upstream (can't forward into a voice channel).
function channelTypeIcon(type: string) {
  if (type === "forum" || type === "media") return ForumIcon;
  if (type === "announcement") return VolumeIcon;
  return HashtagIcon;
}

export default function ForwardModal({ message, onClose }: Props) {
  const { mutate } = useSWRConfig();
  const { data: guilds } = useSWR<Guild[]>(GUILD_ENDPOINTS.list, fetcher);

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const lowerQuery = query.trim().toLowerCase();

  function toggle(channelId: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
  }

  async function send() {
    if (selected.size === 0 || sending) return;
    setSending(true);
    try {
      const trimmedNote = note.trim();
      for (const channelId of selected) {
        // Forward the source message first, then post the optional note as a
        // follow-up message — mirrors Discord (the note arrives as its own row
        // immediately after the forwarded card).
        await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
          method: "POST",
          body: {
            forward_message_id: message.message_id,
            forward_channel_id: message.channel_id,
          },
        });
        if (trimmedNote) {
          await mutationFetcher(MESSAGE_ENDPOINTS.create(channelId), {
            method: "POST",
            body: { content: trimmedNote },
          });
        }
        await mutate(MESSAGE_ENDPOINTS.list(channelId));
      }
      onClose();
    } finally {
      setSending(false);
    }
  }

  // Attachment-only preview at the footer (image count + 56×56 thumb). When
  // the message has no attachments we fall back to a quoted text preview.
  const imageAttachments = message.attachments.filter(isImageAttachment);
  const firstImage = imageAttachments[0];
  const previewSlot = previewFor(message, imageAttachments, firstImage);

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        {/* Top header — title row + subtitle */}
        <header className={styles.header}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Forward To</h1>
            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Close"
              onClick={onClose}
            >
              <CloseIcon width={20} height={20} />
            </button>
          </div>
          <p className={styles.subtitle}>Select where you want to share this message.</p>
        </header>

        {/* Search row */}
        <div className={styles.searchWrap}>
          <div className={styles.searchInput}>
            <SearchIcon width={16} height={16} className={styles.searchIcon} />
            <input
              type="text"
              className={styles.input}
              placeholder="Search"
              aria-label="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Scrollable destination list — one block per guild */}
        <div className={styles.list}>
          {(guilds ?? []).map((g) => (
            <GuildDestinations
              key={g.server_id}
              guild={g}
              query={lowerQuery}
              selected={selected}
              onToggle={toggle}
              currentChannelId={message.channel_id}
            />
          ))}
        </div>

        {/* Source-message preview pinned above the composer row. */}
        {previewSlot && <div className={styles.previewDivider}>{previewSlot}</div>}

        {/* Composer row — optional note textarea + Send button */}
        <footer className={styles.composer}>
          <div className={styles.noteBox}>
            <textarea
              className={styles.noteInput}
              placeholder="Add an optional message..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={1}
            />
          </div>
          <button
            type="button"
            className={styles.sendBtn}
            disabled={selected.size === 0 || sending}
            onClick={() => void send()}
          >
            <span>Send</span>
            <ForwardIcon width={20} height={20} />
          </button>
        </footer>
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────── *
 *  GuildDestinations — one guild's filtered, forwardable channels.
 * ───────────────────────────────────────────────────────────────────────── */
function GuildDestinations({
  guild,
  query,
  selected,
  onToggle,
  currentChannelId,
}: {
  guild: Guild;
  query: string;
  selected: Set<number>;
  onToggle: (id: number) => void;
  currentChannelId: number;
}) {
  const { data: channels } = useSWR<Channel[]>(
    GUILD_ENDPOINTS.channels(guild.server_id),
    fetcher,
  );

  const visible = useMemo(() => {
    const rows = (channels ?? []).filter(
      (c) => !VOICE_TYPES.has(c.type) && c.type !== "category",
    );
    if (!query) return rows;
    const guildHit = guild.name.toLowerCase().includes(query);
    return rows.filter(
      (c) => guildHit || (c.name ?? "").toLowerCase().includes(query),
    );
  }, [channels, query, guild.name]);

  if (visible.length === 0) return null;

  return (
    <>
      {visible.map((c) => (
        <DestinationRow
          key={c.channel_id}
          guild={guild}
          channel={c}
          selected={selected.has(c.channel_id)}
          onToggle={onToggle}
          isCurrent={c.channel_id === currentChannelId}
        />
      ))}
    </>
  );
}

/* ───────────────────────────────────────────────────────────────────────── *
 *  DestinationRow — guild icon + channel-type badge + name + server sublabel
 *                   + selection circle.
 * ───────────────────────────────────────────────────────────────────────── */
function DestinationRow({
  guild,
  channel,
  selected,
  onToggle,
  isCurrent,
}: {
  guild: Guild;
  channel: Channel;
  selected: boolean;
  onToggle: (id: number) => void;
  isCurrent: boolean;
}) {
  const TypeIcon = channelTypeIcon(channel.type);
  return (
    <button
      type="button"
      className={styles.row}
      onClick={() => onToggle(channel.channel_id)}
      aria-pressed={selected}
    >
      <div className={styles.rowLeft}>
        <div className={styles.guildIconWrap}>
          <GuildIcon
            name={guild.name}
            iconUrl={guild.icon_url}
            size={32}
            className={styles.guildIconImage}
          />
          <span className={styles.typeBadge} aria-hidden="true">
            <TypeIcon width={12} height={12} />
          </span>
        </div>
        <div className={styles.rowText}>
          <strong className={styles.rowName}>
            {channel.name ?? "(unnamed)"}
            {isCurrent && <span className={styles.currentTag}> (current)</span>}
          </strong>
          <span className={styles.rowSub}>{guild.name}</span>
        </div>
      </div>
      <span
        className={[styles.check, selected ? styles.checkSelected : ""]
          .filter(Boolean)
          .join(" ")}
        aria-hidden="true"
      >
        {selected ? (
          <CheckIcon width={14} height={14} />
        ) : (
          <span className={styles.checkDot} />
        )}
      </span>
    </button>
  );
}

/* ───────────────────────────────────────────────────────────────────────── *
 *  previewFor — pick the right preview block for the source message:
 *    • images → "N image(s)" badge + first-image thumbnail
 *    • text   → italic-quoted plaintext block
 *    • else   → null (no preview row)
 * ───────────────────────────────────────────────────────────────────────── */
function previewFor(
  message: Message,
  imageAttachments: Attachment[],
  firstImage: Attachment | undefined,
) {
  if (firstImage) {
    return (
      <div className={styles.previewAttachments}>
        <div className={styles.previewBadge}>
          <ImageAttachmentIcon width={20} height={20} className={styles.previewIcon} />
          <span>
            {imageAttachments.length} {imageAttachments.length === 1 ? "image" : "images"}
          </span>
        </div>
        <div className={styles.previewThumb}>
          <Image
            src={firstImage.file_url}
            alt={firstImage.file_name ?? "attachment preview"}
            width={56}
            height={56}
            className={styles.previewThumbImg}
            unoptimized
          />
        </div>
      </div>
    );
  }
  if (message.content) {
    return <div className={styles.previewText}>{message.content}</div>;
  }
  return null;
}
