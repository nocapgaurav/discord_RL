"use client";

/**
 * Per-(current-user, guild) notification settings — the server-rail right-click
 * menu's Mute Server / Notification Settings / Hide Muted Channels. Backed by
 * `/api/guilds/{id}/notification_settings`. Mirrors `lib/channelNotifications`
 * (same mute shape) plus a guild-only `hideMutedChannels` flag.
 */

import { useMemo } from "react";
import useSWR, { mutate } from "swr";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { fetcher, mutationFetcher } from "./fetcher";
import { MUTE_OPTIONS, type MuteOption } from "./channelNotifications";

/** Guild notif level has no `category` (a guild IS the top level). */
export type GuildNotifLevel = "all" | "mentions" | "nothing";

/** The five boolean toggles in the Notification Settings flyout. */
export type GuildNotifFlag =
  | "hideMutedChannels"
  | "suppressEveryone"
  | "suppressRoles"
  | "suppressHighlights"
  | "muteNewEvents"
  | "mobilePush";

export interface GuildNotifSettings {
  level: GuildNotifLevel;
  muteUntil: string | null;
  muteForever: boolean;
  muted: boolean;
  hideMutedChannels: boolean;
  suppressEveryone: boolean;
  suppressRoles: boolean;
  suppressHighlights: boolean;
  muteNewEvents: boolean;
  mobilePush: boolean;
}

interface GuildNotifWire {
  server_id: number;
  level: GuildNotifLevel;
  mute_until: string | null;
  mute_forever: boolean;
  muted: boolean;
  hide_muted_channels: boolean;
  suppress_everyone: boolean;
  suppress_roles: boolean;
  suppress_highlights: boolean;
  mute_new_events: boolean;
  mobile_push: boolean;
}

const DEFAULTS: GuildNotifSettings = {
  level: "all",
  muteUntil: null,
  muteForever: false,
  muted: false,
  hideMutedChannels: false,
  suppressEveryone: false,
  suppressRoles: false,
  suppressHighlights: false,
  muteNewEvents: false,
  mobilePush: true,
};

function adapt(wire: GuildNotifWire | undefined): GuildNotifSettings {
  if (!wire) return DEFAULTS;
  return {
    level: wire.level,
    muteUntil: wire.mute_until,
    muteForever: wire.mute_forever,
    muted: wire.muted,
    hideMutedChannels: wire.hide_muted_channels,
    suppressEveryone: wire.suppress_everyone,
    suppressRoles: wire.suppress_roles,
    suppressHighlights: wire.suppress_highlights,
    muteNewEvents: wire.mute_new_events,
    mobilePush: wire.mobile_push,
  };
}

/** Maps a camelCase flag to its wire (snake_case) key. */
const FLAG_WIRE_KEY: Record<GuildNotifFlag, string> = {
  hideMutedChannels: "hide_muted_channels",
  suppressEveryone: "suppress_everyone",
  suppressRoles: "suppress_roles",
  suppressHighlights: "suppress_highlights",
  muteNewEvents: "mute_new_events",
  mobilePush: "mobile_push",
};

/** Reactive subscription — returns DEFAULTS while the GET is in flight. */
export function useGuildNotifications(guildId: number): GuildNotifSettings {
  const { data } = useSWR<GuildNotifWire>(
    guildId > 0 ? GUILD_ENDPOINTS.notificationSettings(guildId) : null,
    fetcher,
  );
  return useMemo(() => adapt(data), [data]);
}

async function put(guildId: number, body: Record<string, unknown>): Promise<void> {
  const url = GUILD_ENDPOINTS.notificationSettings(guildId);
  const next = await mutationFetcher<GuildNotifWire>(url, { method: "PUT", body });
  await mutate(url, next, { revalidate: false });
  await mutate(url);
}

/** Re-export the channel mute durations — the guild submenu uses the same set. */
export { MUTE_OPTIONS };
export type { MuteOption };

export function applyGuildMute(guildId: number, opt: MuteOption): Promise<void> {
  return put(
    guildId,
    opt.ms === -1
      ? { mute_forever: true, mute_until: null }
      : {
          mute_forever: false,
          mute_until: new Date(Date.now() + opt.ms).toISOString(),
        },
  );
}

export function clearGuildMute(guildId: number): Promise<void> {
  return put(guildId, { mute_forever: false, mute_until: null });
}

export function setGuildNotifLevel(
  guildId: number,
  level: GuildNotifLevel,
): Promise<void> {
  return put(guildId, { level });
}

export function setHideMutedChannels(
  guildId: number,
  hide: boolean,
): Promise<void> {
  return put(guildId, { hide_muted_channels: hide });
}

/** Persist any one of the boolean Notification-Settings toggles. */
export function setGuildNotifFlag(
  guildId: number,
  flag: GuildNotifFlag,
  value: boolean,
): Promise<void> {
  return put(guildId, { [FLAG_WIRE_KEY[flag]]: value });
}

// ── Shared UI option lists (used by both the server-rail right-click menu and
//    the server-name dropdown's Notification Settings flyout) ────────────────

/** Radio options at the top of the Notification Settings flyout. */
export const GUILD_NOTIF_LEVELS: { label: string; value: GuildNotifLevel }[] = [
  { label: "All Messages", value: "all" },
  { label: "Only @mentions", value: "mentions" },
  { label: "Nothing", value: "nothing" },
];

/** Sublabel shown under the "Notification Settings" row (the current level). */
export const GUILD_NOTIF_LABEL: Record<GuildNotifLevel, string> = {
  all: "All Messages",
  mentions: "Only @mentions",
  nothing: "Nothing",
};

/** The five checkbox toggles under the radio in the Notification Settings flyout. */
export const NOTIF_FLAGS: { label: string; flag: GuildNotifFlag }[] = [
  { label: "Suppress @everyone and @here", flag: "suppressEveryone" },
  { label: "Suppress All Role @mentions", flag: "suppressRoles" },
  { label: "Suppress Highlights", flag: "suppressHighlights" },
  { label: "Mute New Events", flag: "muteNewEvents" },
  { label: "Mobile Push Notifications", flag: "mobilePush" },
];
