"use client";

import React, { useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS } from "@/api/endpoints";
import { InboxSource, Message } from "@/lib/discord";
import { formatDaySeparator, localDayKey } from "@/lib/time";
import GuildIcon from "@/components/common/GuildIcon";
import Tooltip from "@/components/common/Tooltip";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import {
  AnnouncementIcon,
  ChevronDownIcon,
  HashtagIcon,
  NotificationSettingsBellIcon,
  CheckBoldIcon,
  XmarkIcon,
} from "@/components/icons";
import InboxMessage from "./InboxMessage";
import styles from "./InboxPopover.module.css";

type InboxTab = "unreads" | "mentions";

interface Props {
  source: InboxSource;
  tab: InboxTab;
  /** SWR key of the feed this source belongs to — revalidated after mutations. */
  feedKey: string;
  onJump: (message: Message) => void;
  /** Mark this whole source (channel) read — Unreads only. */
  onMarkRead: (channelId: number) => void;
  /** Dismiss every mention in this source — Mentions only. */
  onDismissSource: (source: InboxSource) => void;
}

const LEVELS: { value: string; label: string; sublabel?: string }[] = [
  { value: "category", label: "Use Category Default" },
  { value: "all", label: "All Messages" },
  { value: "mentions", label: "Only @mentions" },
  { value: "nothing", label: "Nothing" },
];

/** Split a source's messages into day buckets so we can render a separator
 *  before each new local day (matches the channel feed + the TOON). */
function groupByDay(
  messages: Message[],
): { day: string; first: string; firstId: number; items: Message[] }[] {
  const out: { day: string; first: string; firstId: number; items: Message[] }[] = [];
  for (const m of messages) {
    const day = localDayKey(m.created_at);
    const last = out[out.length - 1];
    // Only merge into the PREVIOUS bucket — a non-contiguous repeat of the same
    // day starts a fresh bucket, so we can't key React rows on `day` alone.
    if (last && last.day === day) last.items.push(m);
    else out.push({ day, first: m.created_at, firstId: m.message_id, items: [m] });
  }
  return out;
}

export default function InboxSourceGroup({
  source,
  tab,
  feedKey,
  onJump,
  onMarkRead,
  onDismissSource,
}: Props) {
  const { mutate } = useSWRConfig();
  const [collapsed, setCollapsed] = useState(false);
  const [bellMenu, setBellMenu] = useState<{ x: number; y: number } | null>(null);

  const isAnnouncement = source.channel_type === "announcement";
  const GlyphIcon = isAnnouncement ? AnnouncementIcon : HashtagIcon;
  const days = groupByDay(source.messages);

  async function setLevel(level: string) {
    setBellMenu(null);
    await mutationFetcher(CHANNEL_ENDPOINTS.notificationSettings(source.channel_id), {
      method: "PUT",
      body: { level },
    });
    await mutate(feedKey);
    await mutate(CHANNEL_ENDPOINTS.notificationSettings(source.channel_id));
  }

  const bellItems: MenuItem[] = LEVELS.map((l) => ({
    label: l.label,
    radio: { selected: source.notification_level === l.value },
    onClick: () => void setLevel(l.value),
  }));

  return (
    <section className={styles.group}>
      <header className={styles.groupHeader}>
        <button
          type="button"
          className={`${styles.collapseBtn} ${collapsed ? styles.collapseBtnClosed : ""}`}
          aria-label={collapsed ? "Expand" : "Collapse"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
        >
          <ChevronDownIcon width={16} height={16} />
        </button>

        <div className={styles.groupIcon} aria-hidden="true">
          <GuildIcon
            name={source.server_name ?? source.channel_name ?? "?"}
            iconUrl={source.server_icon_url}
            size={40}
          />
        </div>

        <div className={styles.groupTitleWrap}>
          <h2 className={styles.groupTitle}>
            <span className={styles.groupTitleRow}>
              <GlyphIcon className={styles.groupGlyph} width={18} height={18} />
              <span className={styles.groupName}>{source.channel_name}</span>
              {source.unread_count > 0 && (
                <span className={styles.groupBadge}>{source.unread_count}</span>
              )}
            </span>
          </h2>
          {source.server_name && (
            <div className={styles.groupSubtitle}>
              <span className={styles.groupSubtitleText}>{source.server_name}</span>
            </div>
          )}
        </div>

        <div className={styles.groupActions}>
          {tab === "unreads" && (
            <>
              <Tooltip label="Notification Settings" position="top">
                <button
                  type="button"
                  className={styles.groupActionBtn}
                  aria-label="Notification Settings"
                  onClick={(e) => setBellMenu({ x: e.clientX, y: e.clientY })}
                >
                  <NotificationSettingsBellIcon width={16} height={16} />
                </button>
              </Tooltip>
              <Tooltip label="Mark As Read" position="top">
                <button
                  type="button"
                  className={styles.groupActionBtn}
                  aria-label="Mark As Read"
                  onClick={() => onMarkRead(source.channel_id)}
                >
                  <CheckBoldIcon width={16} height={16} />
                </button>
              </Tooltip>
            </>
          )}
          {tab === "mentions" && (
            <Tooltip label="Dismiss" position="top">
              <button
                type="button"
                className={styles.groupActionBtn}
                aria-label="Dismiss"
                onClick={() => onDismissSource(source)}
              >
                <XmarkIcon width={16} height={16} />
              </button>
            </Tooltip>
          )}
        </div>
      </header>

      {!collapsed && (
        <div className={styles.card}>
          {days.map((d) => (
            <React.Fragment key={`${d.day}-${d.firstId}`}>
              <div className={styles.daySeparator}>
                <span className={styles.daySeparatorLabel}>{formatDaySeparator(d.first)}</span>
              </div>
              {d.items.map((m) => (
                <InboxMessage
                  key={m.message_id}
                  message={m}
                  serverId={source.server_id}
                  feedKey={feedKey}
                  onJump={onJump}
                />
              ))}
            </React.Fragment>
          ))}
        </div>
      )}

      {bellMenu && (
        <ContextMenu
          x={bellMenu.x}
          y={bellMenu.y}
          items={bellItems}
          onClose={() => setBellMenu(null)}
        />
      )}
    </section>
  );
}
