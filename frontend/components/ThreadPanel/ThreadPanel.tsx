"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, GUILD_ENDPOINTS, THREAD_ENDPOINTS } from "@/api/endpoints";
import { Message, ThreadSummary } from "@/lib/discord";
import MessageList from "@/components/MessageList";
import MessageComposer from "@/components/MessageComposer";
import ThreadIntro from "@/components/ThreadIntro";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import ConfirmDangerModal from "@/components/ConfirmDangerModal";
import {
  ThreadsIcon,
  ChannelLockBadgeIcon,
  NotificationSettingsIcon,
  MoreIcon,
  CloseIcon,
  ExternalLinkIcon,
} from "@/components/icons";
import {
  applyMuteOption,
  clearMute,
  formatMuteExpiry,
  MUTE_OPTIONS,
  setNotifLevel,
  useChannelNotifications,
} from "@/lib/channelNotifications";
import styles from "./ThreadPanel.module.css";

interface Props {
  threadChannelId: number;
  threadName: string;
  serverId: number;
  me: number;
  onClose: () => void;
  onForward: (m: Message) => void;
  onCreatePoll: (channelId: number) => void;
  /** Triggered from the menu's "Search ↗" row — opens the channel search
   *  results pane pre-filtered to this thread. */
  onOpenSearch?: () => void;
  /** Triggered from the menu's "Pins ↗" row — opens the pins popover for
   *  this thread. */
  onOpenPins?: () => void;
}

/** Discord's 480px right-side thread panel, opened from a starter card. */
export default function ThreadPanel({
  threadChannelId,
  threadName,
  serverId,
  me,
  onClose,
  onForward,
  onCreatePoll,
  onOpenSearch,
  onOpenPins,
}: Props) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  // Shares the SWR key with ThreadIntro below — no extra request, just the
  // privacy flag for the header lock icon.
  const { data: summary } = useSWR<ThreadSummary>(
    THREAD_ENDPOINTS.detail(threadChannelId),
    fetcher,
  );
  const isPrivate = summary?.is_private ?? false;
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Threads are channels — reuse the same per-channel notification store the
  // bell-popover writes to so mute / level changes are consistent.
  const notif = useChannelNotifications(threadChannelId);

  const fullView = () => router.push(`/channels/${serverId}/${threadChannelId}`);
  const copyLink = () =>
    void navigator.clipboard?.writeText(
      `${location.origin}/channels/${serverId}/${threadChannelId}`,
    );

  // Mute submenu / Unmute row — same logic the channel header uses.
  const muteSublabel = notif.muteForever
    ? "Muted indefinitely"
    : notif.muteUntil
      ? `Muted until ${formatMuteExpiry(notif.muteUntil)}`
      : "Muted";
  const muteRow: MenuItem = notif.muted
    ? {
        label: "Unmute Thread",
        sublabel: muteSublabel,
        onClick: () => void clearMute(threadChannelId),
      }
    : {
        label: "Mute Thread",
        submenu: MUTE_OPTIONS.map((opt) => ({
          label: opt.label,
          onClick: () => void applyMuteOption(threadChannelId, opt),
        })),
      };

  const menuItems: MenuItem[] = [
    { label: "Leave Thread", onClick: onClose },
    { label: "Open in Full View", onClick: fullView },
    // — Notification controls —
    { ...muteRow, separator: true },
    {
      label: "Notification Settings",
      submenu: [
        {
          label: "All Messages",
          radio: { selected: notif.level === "all" },
          onClick: () => void setNotifLevel(threadChannelId, "all"),
        },
        {
          label: "Only @mentions",
          radio: { selected: notif.level === "mentions" },
          onClick: () => void setNotifLevel(threadChannelId, "mentions"),
        },
        {
          label: "Nothing",
          radio: { selected: notif.level === "nothing" },
          onClick: () => void setNotifLevel(threadChannelId, "nothing"),
        },
      ],
    },
    // — Edit (stub) —
    { label: "Edit Thread", separator: true, disabled: true, onClick: () => undefined },
    // — Search / Pins (open from parent state) —
    {
      label: "Search",
      separator: true,
      trailingIcon: ExternalLinkIcon,
      onClick: () => onOpenSearch?.(),
    },
    {
      label: "Pins",
      trailingIcon: ExternalLinkIcon,
      onClick: () => onOpenPins?.(),
    },
    // — Moderation —
    { label: "Close Thread", separator: true, disabled: true, onClick: () => undefined },
    { label: "Lock Thread", disabled: true, onClick: () => undefined },
    {
      label: "Delete Thread",
      danger: true,
      // Discord shows a 400px confirm before deleting — wire to the shared
      // ConfirmDangerModal mounted below.
      onClick: () => setConfirmDelete(true),
    },
    // — Copy Link —
    { label: "Copy Link", separator: true, onClick: copyLink },
  ];

  function openMenu(e: React.MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ x: r.right, y: r.bottom + 4 });
  }

  return (
    <section className={styles.panel} aria-label={`${threadName} (thread)`}>
      <header className={styles.header}>
        <div className={styles.title}>
          <span className={styles.titleIconWrap}>
            <ThreadsIcon width={20} height={20} className={styles.titleIcon} />
            {isPrivate && (
              <ChannelLockBadgeIcon width={9} height={9} className={styles.titleLock} />
            )}
          </span>
          <span className={styles.titleName}>{threadName}</span>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.headerIcon} aria-label="Notification Settings">
            <NotificationSettingsIcon width={20} height={20} />
          </button>
          <button className={styles.headerIcon} aria-label="More" onClick={openMenu}>
            <MoreIcon width={20} height={20} />
          </button>
          <button className={styles.headerIcon} aria-label="Close" onClick={onClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </div>
      </header>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />
      )}

      <MessageList
        channelId={threadChannelId}
        serverId={serverId}
        me={me}
        channelName={threadName}
        onReply={setReplyTarget}
        onForward={onForward}
        onCreateThread={() => {}}
        intro={<ThreadIntro threadChannelId={threadChannelId} name={threadName} />}
      />
      <MessageComposer
        channelId={threadChannelId}
        channelName={threadName}
        serverId={serverId}
        replyTarget={replyTarget}
        onClearReply={() => setReplyTarget(null)}
        onCreatePoll={() => onCreatePoll(threadChannelId)}
        onCreateThread={() => {}}
        isThread
      />

      <ConfirmDangerModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try {
            await mutationFetcher(CHANNEL_ENDPOINTS.delete(threadChannelId), { method: "DELETE" });
            await mutate(GUILD_ENDPOINTS.channels(serverId));
            setConfirmDelete(false);
            onClose();
          } catch {
            // Keep the modal open so the user can retry or cancel.
          }
        }}
        title="Delete Thread"
        body={
          <>
            Are you sure you want to delete <strong>&quot;{threadName}&quot;</strong>? This cannot
            be undone.
          </>
        }
        cancelLabel="Cancel"
        dangerLabel="Delete Thread"
        width={400}
      />
    </section>
  );
}
