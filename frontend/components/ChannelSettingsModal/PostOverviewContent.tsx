"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, FORUM_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import { Channel } from "@/lib/discord";
import SettingsSaveBar from "./SettingsSaveBar";
import { useChannelSettings } from "./ChannelSettingsContext";
import styles from "./OverviewContent.module.css";

interface Props {
  /** The forum-post thread channel being edited. */
  channel: Channel;
}

interface Draft {
  name: string;
  rate_limit_per_user: number;
  default_auto_archive_minutes: number;
}

const SLOWMODE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Off" },
  { value: 5, label: "5 seconds" },
  { value: 10, label: "10 seconds" },
  { value: 15, label: "15 seconds" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 120, label: "2 minutes" },
  { value: 300, label: "5 minutes" },
  { value: 600, label: "10 minutes" },
  { value: 900, label: "15 minutes" },
  { value: 1800, label: "30 minutes" },
  { value: 3600, label: "1 hour" },
  { value: 7200, label: "2 hours" },
  { value: 21600, label: "6 hours" },
];

const HIDE_OPTIONS: { value: number; label: string }[] = [
  { value: 60, label: "1 Hour" },
  { value: 1440, label: "24 Hours" },
  { value: 4320, label: "3 Days" },
  { value: 10080, label: "1 Week" },
];

function buildDraft(channel: Channel): Draft {
  return {
    name: channel.name ?? "",
    rate_limit_per_user: channel.rate_limit_per_user ?? 0,
    default_auto_archive_minutes: channel.default_auto_archive_minutes ?? 4320,
  };
}

/**
 * Forum-post "Overview" pane — a slim variant of {@link OverviewContent} for a
 * post (thread) under a forum: an editable Post Title plus the post's Slowmode
 * and Hide-After-Inactivity selects. No topic / NSFW (those don't apply to a
 * post). Persists via `PATCH /channels/{id}`.
 */
export default function PostOverviewContent({ channel }: Props) {
  const [draft, setDraft] = useState<Draft>(() => buildDraft(channel));
  const [saving, setSaving] = useState(false);
  const { mutate } = useSWRConfig();
  const { setDirty } = useChannelSettings();

  useEffect(() => {
    setDraft(buildDraft(channel));
  }, [channel]);

  const baseline = useMemo(() => buildDraft(channel), [channel]);
  const isDirty =
    draft.name !== baseline.name ||
    draft.rate_limit_per_user !== baseline.rate_limit_per_user ||
    draft.default_auto_archive_minutes !== baseline.default_auto_archive_minutes;

  // Publish dirty state up so the modal knows whether to shake on close.
  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty, setDirty]);

  const handleSave = async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    try {
      await mutationFetcher(CHANNEL_ENDPOINTS.update(channel.channel_id), {
        method: "PATCH",
        body: {
          name: draft.name.trim() || undefined,
          rate_limit_per_user: draft.rate_limit_per_user,
          default_auto_archive_minutes: draft.default_auto_archive_minutes,
        },
      });
      // Refresh the post's own row + the parent forum feed (title shows there).
      await Promise.all([
        mutate(CHANNEL_ENDPOINTS.detail(channel.channel_id)),
        channel.parent_channel_id != null
          ? mutate(FORUM_ENDPOINTS.posts(channel.parent_channel_id))
          : Promise.resolve(),
        channel.server_id != null
          ? mutate(GUILD_ENDPOINTS.channels(channel.server_id))
          : Promise.resolve(),
      ]);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => setDraft(baseline);

  return (
    <div className={styles.root}>
      <h1 className={styles.heading}>Overview</h1>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="ps-name">
          Post Title
        </label>
        <div className={styles.inputWrap}>
          <input
            id="ps-name"
            type="text"
            className={styles.input}
            value={draft.name}
            maxLength={100}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          />
        </div>
      </div>

      <div className={styles.divider} />

      <div className={styles.field}>
        <label className={styles.label} htmlFor="ps-slowmode">
          Slowmode
        </label>
        <div className={styles.selectWrap}>
          <select
            id="ps-slowmode"
            className={styles.select}
            value={draft.rate_limit_per_user}
            onChange={(e) =>
              setDraft((d) => ({ ...d, rate_limit_per_user: Number(e.target.value) }))
            }
          >
            {SLOWMODE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <p className={styles.help}>
          Members will be restricted to sending one message per this interval,
          unless they have the Bypass Slowmode permission.
        </p>
      </div>

      <div className={styles.divider} />

      <div className={styles.field}>
        <label className={styles.label} htmlFor="ps-hide">
          Hide After Inactivity
        </label>
        <div className={styles.selectWrap}>
          <select
            id="ps-hide"
            className={styles.select}
            value={draft.default_auto_archive_minutes}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                default_auto_archive_minutes: Number(e.target.value),
              }))
            }
          >
            {HIDE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <p className={styles.help}>
          Posts will not show in the channel list after being inactive for the
          specified duration.
        </p>
      </div>

      <SettingsSaveBar
        visible={isDirty}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
      />
    </div>
  );
}
