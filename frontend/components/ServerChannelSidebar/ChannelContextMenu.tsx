"use client";

import React from "react";
import {
  useChannelNotifications,
  applyMuteOption,
  clearMute,
  setNotifLevel,
  MUTE_OPTIONS,
  formatMuteExpiry,
  type NotifLevel,
} from "@/lib/channelNotifications";
import ContextMenu, { type MenuItem } from "./ContextMenu";

interface Props {
  channelId: number;
  /** The channel's newest message id — what "Mark As Read" acks up to. */
  lastMessageId: number | null;
  x: number;
  y: number;
  canManageChannels: boolean;
  canInvite: boolean;
  /** Open the invite modal targeting this channel. */
  onInvite: () => void;
  onMarkRead: () => void;
  onEdit: () => void;
  /** Create a new text channel (in this channel's category). */
  onCreateChannel: () => void;
  /** Duplicate this channel (opens the create modal prefilled with its name/type). */
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const NOTIF_LEVELS: { label: string; value: NotifLevel }[] = [
  { label: "Use Category Default", value: "category" },
  { label: "All Messages", value: "all" },
  { label: "Only @mentions", value: "mentions" },
  { label: "Nothing", value: "nothing" },
];

const NOTIF_LABEL: Record<NotifLevel, string> = {
  category: "Use Category Default",
  all: "All Messages",
  mentions: "Only @mentions",
  nothing: "Nothing",
};

/**
 * Channel right-click menu. Reads the channel's live notification settings so
 * the mute row reflects current state: "Mute Channel ›" (duration submenu) when
 * unmuted, "Unmute Channel" when muted. Mute / unmute / notif-level all persist
 * via the `/notification_settings` endpoint (lib/channelNotifications).
 */
export default function ChannelContextMenu({
  channelId,
  lastMessageId,
  x,
  y,
  canManageChannels,
  canInvite,
  onInvite,
  onMarkRead,
  onEdit,
  onCreateChannel,
  onDuplicate,
  onDelete,
  onClose,
}: Props) {
  const notif = useChannelNotifications(channelId);

  const muteRow: MenuItem = notif.muted
    ? {
        label: "Unmute Channel",
        separator: true,
        onClick: () => {
          void clearMute(channelId);
          onClose();
        },
      }
    : {
        label: "Mute Channel",
        separator: true,
        submenu: MUTE_OPTIONS.map((opt) => ({
          label: opt.label,
          onClick: () => {
            void applyMuteOption(channelId, opt);
            onClose();
          },
        })),
      };

  const items: MenuItem[] = [
    {
      label: "Mark As Read",
      disabled: lastMessageId == null,
      onClick: onMarkRead,
    },
    {
      label: "Invite to Channel",
      separator: true,
      disabled: !canInvite,
      onClick: canInvite ? onInvite : undefined,
    },
    {
      label: "Copy Link",
      disabled: true,
    },
    muteRow,
    {
      label: "Notification Settings",
      // Show the live level (or the timed-mute expiry when muted).
      sublabel:
        notif.muted && notif.muteUntil
          ? `Muted until ${formatMuteExpiry(notif.muteUntil)}`
          : NOTIF_LABEL[notif.level],
      submenu: NOTIF_LEVELS.map((lvl) => ({
        label: lvl.label,
        radio: { selected: notif.level === lvl.value },
        onClick: () => {
          void setNotifLevel(channelId, lvl.value);
          onClose();
        },
      })),
    },
  ];

  if (canManageChannels) {
    items.push({ label: "Edit Channel", separator: true, onClick: onEdit });
    items.push({ label: "Duplicate Channel", onClick: onDuplicate });
    items.push({ label: "Create Text Channel", onClick: onCreateChannel });
    items.push({ label: "Delete Channel", danger: true, onClick: onDelete });
  }

  return <ContextMenu x={x} y={y} items={items} onClose={onClose} />;
}
