"use client";

import React from "react";
import Avatar from "@/components/common/Avatar/Avatar";
import GuildIcon from "@/components/common/GuildIcon/GuildIcon";
import {
  HashtagIcon,
  VolumeIcon,
  AnnouncementIcon,
  StageIcon,
  ForumIcon,
} from "@/components/icons";
import { statusLabel } from "@/lib/statusColor";
import type { QuickSwitcherResult } from "./types";
import styles from "./QuickSwitcher.module.css";

/** Backend presence → dot class (mirrors the DM sidebar's mapping). */
const DOT_CLASS: Record<string, string> = {
  online: "dotOnline",
  idle: "dotIdle",
  dnd: "dotDnd",
  invisible: "dotOffline",
  offline: "dotOffline",
};

/** Pick the channel-type glyph for a channel result. */
function ChannelTypeIcon({ channelType }: { channelType: string | null }) {
  const cls = styles.channelGlyph;
  switch (channelType) {
    case "announcement":
    case "announcement_thread":
      return <AnnouncementIcon className={cls} width={16} height={16} />;
    case "voice":
      return <VolumeIcon className={cls} width={16} height={16} />;
    case "stage":
      return <StageIcon className={cls} width={16} height={16} />;
    case "forum":
    case "media":
      return <ForumIcon className={cls} width={16} height={16} />;
    default:
      return <HashtagIcon className={cls} width={16} height={16} />;
  }
}

interface RowProps {
  result: QuickSwitcherResult;
  selected: boolean;
  onHover: () => void;
  onSelect: () => void;
}

/** Build the screen-reader label Discord uses (`name, <Type>, <Server>`). */
function ariaLabelFor(r: QuickSwitcherResult): string {
  if (r.type === "user") return `${r.display_name || r.username}, Direct Message`;
  if (r.type === "guild") return `${r.server_name}, Server`;
  if (r.type === "group_dm") return `${r.name}, Group DM`;
  const kind = r.type === "voice_channel" ? "Voice Channel" : "Channel";
  return [r.name, kind, r.server_name].filter(Boolean).join(", ");
}

export default function QuickSwitcherRow({ result, selected, onHover, onSelect }: RowProps) {
  // Unread OR mentioned → bright text; read → muted (matches Discord / the TOON).
  const active = result.unread || result.mention_count > 0;

  const rowClass = `${styles.row} ${selected ? styles.rowSelected : ""} ${
    active ? styles.rowActive : styles.rowMuted
  }`;

  let glyph: React.ReactNode;
  let primaryName: string;
  let presence: React.ReactNode = null;

  if (result.type === "user") {
    primaryName = result.display_name || result.username || "Unknown";
    glyph = (
      <Avatar
        src={result.avatar_url}
        alt={primaryName}
        size={20}
        seed={result.user_id ?? result.channel_id ?? 0}
      />
    );
    const status = result.status ?? "offline";
    presence = (
      <span
        className={`${styles.presenceDot} ${styles[DOT_CLASS[status] ?? "dotOffline"]}`}
        aria-label={statusLabel(status)}
        role="img"
      />
    );
  } else if (result.type === "guild") {
    primaryName = result.server_name || "Server";
    glyph = (
      <GuildIcon
        name={primaryName}
        iconUrl={result.server_icon_url}
        size={20}
        className={styles.guildGlyph}
      />
    );
  } else if (result.type === "group_dm") {
    primaryName = result.name || "Group DM";
    glyph = (
      <Avatar src={null} alt={primaryName} size={20} seed={result.channel_id ?? 0} />
    );
  } else {
    primaryName = result.name || "channel";
    glyph = <ChannelTypeIcon channelType={result.channel_type} />;
  }

  return (
    <div
      className={rowClass}
      role="option"
      aria-selected={selected}
      aria-label={ariaLabelFor(result)}
      onMouseEnter={onHover}
      onMouseDown={(e) => {
        // Mouse-down (not click) so the input doesn't lose focus mid-navigate.
        e.preventDefault();
        onSelect();
      }}
    >
      <span className={styles.glyphWrap}>
        {glyph}
        {presence}
      </span>

      <span className={styles.middle}>
        <span className={styles.name}>{primaryName}</span>
        {result.mention_count > 0 && (
          <span className={styles.badge}>{result.mention_count}</span>
        )}
        {result.type === "user" && result.username && (
          <span className={styles.username}>{result.username}</span>
        )}
        {result.category_name && (
          <span className={styles.category}>{result.category_name}</span>
        )}
      </span>

      {result.server_name && result.type !== "guild" && result.type !== "user" && (
        <span className={styles.serverName}>{result.server_name}</span>
      )}
    </div>
  );
}
