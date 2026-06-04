/**
 * Per-channel notification settings — the "bell" popover in the channel
 * header.
 *
 * Backed by the `/api/channels/{channel_id}/notification_settings` endpoint
 * (sparse rows in `channel_notification_settings`). Persisted server-side so
 * the choice survives reload, DB reset notwithstanding.
 *
 * Two independent pieces of state per channel:
 *  - `level`     : "category" | "all" | "mentions" | "nothing" (default "category")
 *  - `muteUntil` : ISO-8601 UTC string the timed mute expires at, OR null
 *  - `muteForever` : true when the user picked "Until I turn it back on"
 *  - `muted`     : server-derived (forever OR future-timed)
 */

import { useMemo } from "react";
import useSWR, { mutate } from "swr";

import { CHANNEL_ENDPOINTS } from "@/api/endpoints";
import { fetcher, mutationFetcher } from "./fetcher";

export type NotifLevel = "category" | "all" | "mentions" | "nothing";

export interface ChannelNotifSettings {
  level: NotifLevel;
  /** ISO-8601 UTC string the timed mute expires at; `null` when not timed. */
  muteUntil: string | null;
  /** "Until I turn it back on" — overrides muteUntil when true. */
  muteForever: boolean;
  /** Server-derived: forever OR (timed AND in the future). */
  muted: boolean;
}

/** Wire shape — mirrors `ChannelNotificationSettingResponse` in the backend. */
interface NotifSettingsWire {
  channel_id: number;
  level: NotifLevel;
  mute_until: string | null;
  mute_forever: boolean;
  muted: boolean;
}

const DEFAULTS: ChannelNotifSettings = {
  level: "category",
  muteUntil: null,
  muteForever: false,
  muted: false,
};

function adapt(wire: NotifSettingsWire | undefined): ChannelNotifSettings {
  if (!wire) return DEFAULTS;
  return {
    level: wire.level,
    muteUntil: wire.mute_until,
    muteForever: wire.mute_forever,
    muted: wire.muted,
  };
}

/** Reactive subscription. Returns DEFAULTS while the GET is in flight. */
export function useChannelNotifications(channelId: number): ChannelNotifSettings {
  const { data } = useSWR<NotifSettingsWire>(
    channelId > 0 ? CHANNEL_ENDPOINTS.notificationSettings(channelId) : null,
    fetcher,
  );
  return useMemo(() => adapt(data), [data]);
}

/** Imperative one-shot set — used by the menu's radio rows. */
/**
 * Revalidate every guild channel-list cache (keys are
 * `/api/guilds/{id}/channels`). That list carries each channel's derived
 * `muted` flag, which drives the muted row styling (dim name, no unread pill /
 * mention badge) — so muting / unmuting / changing the level must refresh it,
 * not just the per-channel notification-settings cache. Prefix match because we
 * don't have the serverId at this layer.
 */
function revalidateChannelLists(): Promise<unknown> {
  return mutate(
    (key) =>
      typeof key === "string" &&
      key.startsWith("/api/guilds/") &&
      key.endsWith("/channels"),
  );
}

export async function setNotifLevel(
  channelId: number,
  level: NotifLevel,
): Promise<void> {
  const url = CHANNEL_ENDPOINTS.notificationSettings(channelId);
  const next = await mutationFetcher<NotifSettingsWire>(url, {
    method: "PUT",
    body: { level },
  });
  // Seed the SWR cache with the response so the menu updates without waiting
  // for revalidation, then trigger revalidation for safety.
  await mutate(url, next, { revalidate: false });
  await mutate(url);
  await revalidateChannelLists();
}

// ── Mute-duration options shown in the "Mute Channel ›" submenu ─────────

export interface MuteOption {
  label: string;
  /** Milliseconds from now; `-1` = forever. */
  ms: number;
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

export const MUTE_OPTIONS: MuteOption[] = [
  { label: "For 15 Minutes", ms: 15 * MIN },
  { label: "For 1 Hour", ms: 1 * HOUR },
  { label: "For 3 Hours", ms: 3 * HOUR },
  { label: "For 8 Hours", ms: 8 * HOUR },
  { label: "For 24 Hours", ms: 24 * HOUR },
  { label: "Until I turn it back on", ms: -1 },
];

export async function applyMuteOption(
  channelId: number,
  option: MuteOption,
): Promise<void> {
  const url = CHANNEL_ENDPOINTS.notificationSettings(channelId);
  const body =
    option.ms === -1
      ? { mute_forever: true, mute_until: null }
      : {
          mute_forever: false,
          mute_until: new Date(Date.now() + option.ms).toISOString(),
        };
  const next = await mutationFetcher<NotifSettingsWire>(url, {
    method: "PUT",
    body,
  });
  await mutate(url, next, { revalidate: false });
  await mutate(url);
  await revalidateChannelLists();
}

/** Clear any active mute (timed or forever) on this channel. Used by the
 *  "Unmute Channel" row in the bell popover. */
export async function clearMute(channelId: number): Promise<void> {
  const url = CHANNEL_ENDPOINTS.notificationSettings(channelId);
  const next = await mutationFetcher<NotifSettingsWire>(url, {
    method: "PUT",
    body: { mute_forever: false, mute_until: null },
  });
  await mutate(url, next, { revalidate: false });
  await mutate(url);
  await revalidateChannelLists();
}

/** Format a mute expiry timestamp as Discord's "M/D, H:MM AM/PM" (locale-
 *  respecting). Returns "" for a missing input. */
export function formatMuteExpiry(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const date = d.toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
  return `${date}, ${time}`;
}
