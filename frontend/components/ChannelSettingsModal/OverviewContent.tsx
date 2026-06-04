"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import { Channel } from "@/lib/discord";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import SettingsSaveBar from "./SettingsSaveBar";
import { useChannelSettings } from "./ChannelSettingsContext";
import styles from "./OverviewContent.module.css";

interface Props {
  channel: Channel;
}

interface Draft {
  name: string;
  topic: string;
  rate_limit_per_user: number;
  is_nsfw: boolean;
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

const TOPIC_MAX = 1024;

function buildDraft(channel: Channel): Draft {
  return {
    name: channel.name ?? "",
    topic: channel.topic ?? "",
    rate_limit_per_user: channel.rate_limit_per_user ?? 0,
    is_nsfw: Boolean(channel.is_nsfw),
    default_auto_archive_minutes: channel.default_auto_archive_minutes ?? 4320,
  };
}

export default function OverviewContent({ channel }: Props) {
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
    draft.topic !== baseline.topic ||
    draft.rate_limit_per_user !== baseline.rate_limit_per_user ||
    draft.is_nsfw !== baseline.is_nsfw ||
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
          topic: draft.topic,
          rate_limit_per_user: draft.rate_limit_per_user,
          is_nsfw: draft.is_nsfw,
          default_auto_archive_minutes: draft.default_auto_archive_minutes,
        },
      });
      await Promise.all([
        mutate(CHANNEL_ENDPOINTS.detail(channel.channel_id)),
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
        <label className={styles.label} htmlFor="cs-name">
          Channel Name
        </label>
        <div className={styles.inputWrap}>
          <input
            id="cs-name"
            type="text"
            className={styles.input}
            value={draft.name}
            maxLength={100}
            onChange={(e) =>
              setDraft((d) => ({ ...d, name: e.target.value }))
            }
          />
        </div>
      </div>

      <div className={styles.divider} />

      <div className={styles.field}>
        <label className={styles.label} htmlFor="cs-topic">
          Channel Topic
        </label>
        <div className={styles.topicWrap}>
          <div className={styles.topicToolbar} aria-hidden="true">
            <span className={styles.topicToolbarBtn}>
              <strong>B</strong>
            </span>
            <span className={styles.topicToolbarBtn}>
              <em>I</em>
            </span>
            <span className={styles.topicToolbarBtn}>
              <span className={styles.toolbarUnderline}>U</span>
            </span>
            <span className={styles.topicToolbarBtn}>
              <span className={styles.toolbarStrike}>S</span>
            </span>
          </div>
          <textarea
            id="cs-topic"
            className={styles.topic}
            placeholder="Let everyone know how to use this channel!"
            value={draft.topic}
            maxLength={TOPIC_MAX}
            onChange={(e) =>
              setDraft((d) => ({ ...d, topic: e.target.value }))
            }
          />
          <div className={styles.topicCount}>
            {TOPIC_MAX - draft.topic.length}
          </div>
        </div>
      </div>

      <div className={styles.divider} />

      <div className={styles.field}>
        <label className={styles.label} htmlFor="cs-slowmode">
          Slowmode
        </label>
        <div className={styles.selectWrap}>
          <select
            id="cs-slowmode"
            className={styles.select}
            value={draft.rate_limit_per_user}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                rate_limit_per_user: Number(e.target.value),
              }))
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
          Members will be restricted to sending one message and creating one
          thread per this interval, unless they have the Bypass Slowmode
          permission.
        </p>
      </div>

      <div className={styles.divider} />

      <div className={`${styles.field} ${styles.fieldRow}`}>
        <div className={styles.fieldRowText}>
          <span className={styles.toggleLabel}>Age-Restricted Channel</span>
          <p className={styles.help}>
            Users will need to confirm they are of over the legal age to view
            in the content in this channel.
            <br />
            Age-restricted channels are exempt from the explicit content
            filter.
          </p>
        </div>
        <ToggleSwitch
          checked={draft.is_nsfw}
          onChange={(checked: boolean) =>
            setDraft((d) => ({ ...d, is_nsfw: checked }))
          }
          label="Age-Restricted Channel"
        />
      </div>

      <div className={styles.divider} />

      <div className={styles.field}>
        <label className={styles.label} htmlFor="cs-hide">
          Hide After Inactivity
        </label>
        <div className={styles.selectWrap}>
          <select
            id="cs-hide"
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
          New threads will not show in the channel list after being inactive
          for the specified duration.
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
