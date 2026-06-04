"use client";

import React, { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Channel } from "@/lib/discord";
import { VOICE_TYPES, FORUM_TYPES } from "@/lib/discord";
import { HashtagIcon, VolumeIcon } from "@/components/icons";
import Select, { type SelectOption } from "@/components/common/Select";

/** Which kind of channel the dropdown lists. */
export type ChannelFilter = "text" | "voice" | "both";

interface Props {
  /** Guild whose channels to list. */
  serverId: number;
  /** Currently-selected option value (a channel id as string, or `noneValue`). */
  value: string;
  /** Receives the new value when the user picks a row. */
  onChange: (next: string) => void;
  /** Which channels to list. */
  filter: ChannelFilter;
  /** Label for the leading "(none)" sentinel row. Pass `null` to omit it. */
  noneLabel?: string | null;
  /** Sentinel value for the "(none)" row. Defaults to `"none"`. */
  noneValue?: string;
  /** Accessible label for the trigger button. */
  ariaLabel: string;
  /** When provided, auto-selects the first channel matching this name
   *  (case-insensitive) on initial load. Falls back to the sentinel otherwise. */
  defaultChannelName?: string;
  /** Fires alongside `onChange` when the auto-default kicks in (channels just
   *  loaded and a match for `defaultChannelName` was found). Callers can use
   *  this to update their dirty-tracking baseline so the form doesn't read as
   *  unsaved purely because of the auto-default. */
  onAutoDefault?: (next: string) => void;
  /** Render disabled. */
  disabled?: boolean;
}

const NONE_DEFAULT_VALUE = "none";

/**
 * Server-channels dropdown. Loads channels for `serverId` via SWR, filters by
 * `filter` (text / voice / both), and renders Discord-style rows: `#` or
 * speaker icon, channel name, channel name uppercased as the trailing pill.
 *
 * The first option is a "(none)" sentinel (e.g. `No System Messages`) unless
 * `noneLabel` is `null`.
 *
 * If `defaultChannelName` is provided, the first time channels load the
 * matching channel is auto-selected; later refetches do not re-stomp the
 * value, so a user pick is preserved.
 */
export default function ChannelSelect({
  serverId,
  value,
  onChange,
  filter,
  noneLabel = "None",
  noneValue = NONE_DEFAULT_VALUE,
  ariaLabel,
  defaultChannelName,
  onAutoDefault,
  disabled,
}: Props) {
  const { data: channels } = useSWR<Channel[]>(GUILD_ENDPOINTS.channels(serverId), fetcher);
  const [initialised, setInitialised] = useState(false);

  const filtered = useMemo(() => {
    return (channels ?? [])
      .filter((c) => {
        if (c.parent_channel_id != null) return false; // threads live inside channels
        if (c.type === "category") return false;
        if (FORUM_TYPES.has(c.type)) return false;
        const isVoice = VOICE_TYPES.has(c.type);
        if (filter === "voice") return isVoice;
        if (filter === "text") return !isVoice;
        return true; // "both"
      })
      .sort((a, b) => a.position - b.position);
  }, [channels, filter]);

  useEffect(() => {
    if (initialised || !channels || !defaultChannelName) return;
    const match = filtered.find(
      (c) => c.name?.toLowerCase() === defaultChannelName.toLowerCase(),
    );
    if (match) {
      const next = String(match.channel_id);
      onChange(next);
      onAutoDefault?.(next);
    }
    setInitialised(true);
  }, [initialised, channels, filtered, defaultChannelName, onChange, onAutoDefault]);

  const options: SelectOption[] = useMemo(() => {
    const list: SelectOption[] = [];
    if (noneLabel != null) {
      list.push({ value: noneValue, label: noneLabel });
    }
    for (const c of filtered) {
      const isVoice = VOICE_TYPES.has(c.type);
      list.push({
        value: String(c.channel_id),
        label: c.name ?? "channel",
        icon: isVoice ? (
          <VolumeIcon width={16} height={16} />
        ) : (
          <HashtagIcon width={16} height={16} />
        ),
        caption: c.name ?? undefined,
      });
    }
    return list;
  }, [filtered, noneLabel, noneValue]);

  return (
    <Select
      value={value}
      options={options}
      onChange={onChange}
      ariaLabel={ariaLabel}
      disabled={disabled}
    />
  );
}
