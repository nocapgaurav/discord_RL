"use client";

import React, { useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import ToggleSwitch from "@/components/common/ToggleSwitch/ToggleSwitch";
import Select, { type SelectOption } from "@/components/common/Select";
import ChannelSelect from "@/components/common/ChannelSelect";
import Radio from "@/components/common/Radio";
import SaveChangesBar from "@/components/common/SaveChangesBar";
import type { Guild } from "./ServerSettingsModal";
import shared from "./ServerSettingsModal.module.css";
import styles from "./EngagementSection.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

type NotifPref = "all" | "mentions";

const NO_CHANNEL = "none";

/** Discord system-channel-flags bitfield positions (each set bit DISABLES). */
const FLAG_WELCOME       = 1 << 0;
const FLAG_BOOST         = 1 << 1;
const FLAG_SETUP_TIPS    = 1 << 2;
const FLAG_STICKER_REPLY = 1 << 3;

function flagsFromBooleans(welcome: boolean, sticker: boolean, boost: boolean, setupTips: boolean): number {
  return (
    (welcome   ? 0 : FLAG_WELCOME) |
    (sticker   ? 0 : FLAG_STICKER_REPLY) |
    (boost     ? 0 : FLAG_BOOST) |
    (setupTips ? 0 : FLAG_SETUP_TIPS)
  );
}

const INACTIVE_TIMEOUT_OPTIONS: SelectOption[] = [
  { value: "60",    label: "1 minute" },
  { value: "300",   label: "5 minutes" },
  { value: "900",   label: "15 minutes" },
  { value: "1800",  label: "30 minutes" },
  { value: "3600",  label: "1 hour" },
];

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

function ToggleRow({ label, checked, onChange, disabled }: ToggleRowProps) {
  return (
    <div className={styles.toggleRow}>
      <span className={styles.toggleRowLabel}>{label}</span>
      <ToggleSwitch checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}

export default function EngagementSection({ guild, serverId }: Props) {
  const { mutate } = useSWRConfig();

  // Persisted (DB-backed) state — initialised from `guild`.
  const initialFlags = guild.system_channel_flags ?? 0;
  const [welcomeMessage, setWelcomeMessage] = useState(!(initialFlags & FLAG_WELCOME));
  const [stickerPrompt, setStickerPrompt]   = useState(!(initialFlags & FLAG_STICKER_REPLY));
  const [boostMessage, setBoostMessage]     = useState(!(initialFlags & FLAG_BOOST));
  const [setupTips, setSetupTips]           = useState(!(initialFlags & FLAG_SETUP_TIPS));
  const savedChannelValue =
    guild.system_channel_id != null ? String(guild.system_channel_id) : NO_CHANNEL;
  const [systemMessagesChannel, setSystemMessagesChannel] = useState<string>(savedChannelValue);
  // Baseline for dirty-tracking: starts at what the guild has saved; bumps to
  // the auto-defaulted channel once channels load (so auto-default doesn't
  // read as an unsaved change).
  const [systemChannelBaseline, setSystemChannelBaseline] = useState<string>(savedChannelValue);
  const [notifPref, setNotifPref] = useState<NotifPref>(
    guild.default_message_notifications === "mentions" ? "mentions" : "all",
  );

  // Disabled / not-yet-wired — local-only so the toggles still animate.
  const [activityFeed, setActivityFeed] = useState(true);
  const [inactiveChannel, setInactiveChannel] = useState<string>(NO_CHANNEL);
  const [inactiveTimeout, setInactiveTimeout] = useState<string>("300");
  const [serverWidget, setServerWidget] = useState(false);

  const [saving, setSaving] = useState(false);

  const currentFlags = flagsFromBooleans(welcomeMessage, stickerPrompt, boostMessage, setupTips);
  const systemChannelIdSelected: number | null =
    systemMessagesChannel === NO_CHANNEL ? null : Number(systemMessagesChannel);
  const initialNotifNorm: NotifPref =
    guild.default_message_notifications === "mentions" ? "mentions" : "all";

  const dirty =
    currentFlags !== initialFlags ||
    systemMessagesChannel !== systemChannelBaseline ||
    notifPref !== initialNotifNorm;

  const reset = () => {
    setWelcomeMessage(!(initialFlags & FLAG_WELCOME));
    setStickerPrompt(!(initialFlags & FLAG_STICKER_REPLY));
    setBoostMessage(!(initialFlags & FLAG_BOOST));
    setSetupTips(!(initialFlags & FLAG_SETUP_TIPS));
    // Restore to the baseline (which may be the auto-defaulted #general value
    // rather than the saved-null), so reset matches the visible "initial" UI.
    setSystemMessagesChannel(systemChannelBaseline);
    setNotifPref(initialNotifNorm);
  };

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await mutationFetcher(GUILD_ENDPOINTS.update(serverId), {
        method: "PATCH",
        body: {
          system_channel_flags: currentFlags,
          system_channel_id: systemChannelIdSelected,
          default_message_notifications: notifPref,
        },
      });
      await Promise.all([
        mutate(GUILD_ENDPOINTS.detail(serverId)),
        mutate(GUILD_ENDPOINTS.list),
      ]);
      // Saved state now matches current state — re-anchor the channel baseline
      // so a future auto-default (e.g. after a re-fetch) doesn't reopen the bar.
      setSystemChannelBaseline(systemMessagesChannel);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className={shared.main}>
      <div className={shared.mainColumn}>
        {/* Heading */}
        <div>
          <h2 className={shared.sectionHeading}>Engagement</h2>
          <p className={shared.sectionDesc}>
            Manage settings that help keep your server active.
          </p>
        </div>

        {/* ── System Messages ───────────────────────────────────── */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>System Messages</h3>
          <p className={styles.sectionHelper}>
            Configure system event messages sent to your server.
          </p>
          <div className={styles.sectionBody}>
            <ToggleRow
              label="Send a random welcome message when someone joins this server."
              checked={welcomeMessage}
              onChange={setWelcomeMessage}
            />
            <ToggleRow
              label="Prompt members to reply to welcome messages with a sticker."
              checked={stickerPrompt}
              onChange={setStickerPrompt}
            />
            <ToggleRow
              label="Send a message when someone boosts this server."
              checked={boostMessage}
              onChange={setBoostMessage}
            />
            <ToggleRow
              label="Send helpful tips for server setup."
              checked={setupTips}
              onChange={setSetupTips}
            />
            <div className={styles.pickerRow}>
              <div className={styles.pickerRowLabels}>
                <span className={styles.pickerRowLabel}>System Messages Channel</span>
                <span className={styles.pickerRowHelper}>
                  This is the channel we send system event messages to.
                </span>
              </div>
              <div className={styles.pickerControl}>
                <ChannelSelect
                  serverId={serverId}
                  filter="text"
                  value={systemMessagesChannel}
                  onChange={setSystemMessagesChannel}
                  onAutoDefault={setSystemChannelBaseline}
                  noneLabel="No System Messages"
                  noneValue={NO_CHANNEL}
                  defaultChannelName={guild.system_channel_id == null ? "general" : undefined}
                  ariaLabel="System Messages Channel"
                />
              </div>
            </div>
          </div>
        </section>

        <div className={shared.divider} />

        {/* ── Activity Feed Settings (disabled) ─────────────────── */}
        <section className={`${styles.section} ${shared.sectionDisabled}`}>
          <h3 className={styles.sectionTitle}>Activity Feed Settings</h3>
          <p className={styles.sectionHelper}>
            Shows a feed of activity from games and connected apps in this server.
          </p>
          <div className={styles.sectionBody}>
            <ToggleRow
              label="Display Activity Feed in this server"
              checked={activityFeed}
              onChange={setActivityFeed}
              disabled
            />
          </div>
        </section>

        <div className={shared.divider} />

        {/* ── Default Notification Settings ─────────────────────── */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Default Notification Settings</h3>
          <p className={styles.sectionHelper}>
            This will determine whether members who have not explicitly set their notification
            settings receive a notification for every message sent in this server or not.
          </p>
          <div className={styles.radioGroup} role="radiogroup" aria-label="Default Notification Settings">
            {(
              [
                { id: "all", label: "All Messages" },
                { id: "mentions", label: "Only @mentions" },
              ] as { id: NotifPref; label: string }[]
            ).map((opt) => {
              const active = notifPref === opt.id;
              return (
                <label key={opt.id} className={styles.radioOption}>
                  <input
                    type="radio"
                    name="default-notifications"
                    value={opt.id}
                    checked={active}
                    onChange={() => setNotifPref(opt.id)}
                    hidden
                  />
                  <Radio checked={active} />
                  <span className={styles.radioLabel}>{opt.label}</span>
                </label>
              );
            })}
          </div>
          <p className={styles.notifHelper}>
            We highly recommend setting this to only @mentions for a Community Server.
          </p>
        </section>

        <div className={shared.divider} />

        {/* ── Inactive Channel & Inactive Timeout (disabled) ────── */}
        <section className={`${styles.section} ${shared.sectionDisabled}`}>
          <div className={styles.twoColGrid}>
            <div className={styles.twoColCell}>
              <span className={styles.twoColLabel}>Inactive Channel</span>
              <ChannelSelect
                serverId={serverId}
                filter="voice"
                value={inactiveChannel}
                onChange={setInactiveChannel}
                noneLabel="No Inactive Channel"
                noneValue={NO_CHANNEL}
                ariaLabel="Inactive Channel"
                disabled
              />
            </div>
            <div className={styles.twoColCell}>
              <span className={styles.twoColLabel}>Inactive Timeout</span>
              <Select
                value={inactiveTimeout}
                options={INACTIVE_TIMEOUT_OPTIONS}
                onChange={setInactiveTimeout}
                ariaLabel="Inactive Timeout"
                disabled
              />
            </div>
          </div>
          <p className={styles.twoColHelper}>
            Automatically move members to this channel and mute them when they have been idle for
            longer than the inactive timeout. This does not affect browsers.
          </p>
        </section>

        <div className={shared.divider} />

        {/* ── Server Widget (disabled) ──────────────────────────── */}
        <section className={`${styles.section} ${shared.sectionDisabled}`}>
          <h3 className={styles.sectionTitle}>Server Widget</h3>
          <p className={styles.sectionHelper}>
            Embed an HTML widget on your website to display your online members, voice channels,
            and invite link.
          </p>
          <div className={styles.sectionBody}>
            <ToggleRow
              label="Enable Server Widget"
              checked={serverWidget}
              onChange={setServerWidget}
              disabled
            />
            <p className={styles.widgetNote}>
              By enabling the widget, your server profile will be visible to others outside of your
              server members. You can control Profile privacy in Server Settings &gt; Profile.
            </p>
          </div>
        </section>
      </div>

      {dirty && <SaveChangesBar onReset={reset} onSave={save} saving={saving} />}
    </main>
  );
}
