"use client";

import React, { useEffect, useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  CHANNEL_ENDPOINTS,
  FORUM_ENDPOINTS,
  GUILD_ENDPOINTS,
} from "@/api/endpoints";
import { Channel, CHANNEL_FLAG_REQUIRE_TAG, ForumTag } from "@/lib/discord";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import Select, { type SelectOption } from "@/components/common/Select";
import ForumTagChip from "@/components/common/ForumTagChip";
import EmojiPicker from "@/components/EmojiPicker";
import Twemoji from "@/components/Twemoji";
import { PlusIcon } from "@/components/icons";
import ForumTagModal from "./ForumTagModal";
import SettingsSaveBar from "./SettingsSaveBar";
import { useChannelSettings } from "./ChannelSettingsContext";
import overview from "./OverviewContent.module.css";
import styles from "./ForumOverviewContent.module.css";

interface Props {
  channel: Channel;
  /** When true, open the Create Tag dialog as soon as this content mounts. */
  openTagCreatorOnMount?: boolean;
}

interface Draft {
  name: string;
  topic: string;
  requireTag: boolean;
  default_reaction_emoji: string;
  rate_limit_per_user: number;
  default_thread_rate_limit_per_user: number;
  default_forum_layout: number;
  default_sort_order: number;
  default_tag_setting: number;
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

const LAYOUT_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: "List view" },
  { value: 2, label: "Gallery view" },
];

const SORT_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Recent Activity" },
  { value: 1, label: "Creation Time" },
];

const TAG_MATCH_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Match Some" },
  { value: 1, label: "Match All" },
];

const HIDE_OPTIONS: { value: number; label: string }[] = [
  { value: 60, label: "1 Hour" },
  { value: 1440, label: "24 Hours" },
  { value: 4320, label: "3 Days" },
  { value: 10080, label: "1 Week" },
];

/** Convert a numeric option list to the string-keyed `SelectOption[]` the
 *  shared Select expects. */
function toSelectOptions(
  opts: { value: number; label: string }[],
): SelectOption[] {
  return opts.map((o) => ({ value: String(o.value), label: o.label }));
}

const SLOWMODE_SELECT = toSelectOptions(SLOWMODE_OPTIONS);
const LAYOUT_SELECT = toSelectOptions(LAYOUT_OPTIONS);
const SORT_SELECT = toSelectOptions(SORT_OPTIONS);
const TAG_MATCH_SELECT = toSelectOptions(TAG_MATCH_OPTIONS);
const HIDE_SELECT = toSelectOptions(HIDE_OPTIONS);

const TOPIC_MAX = 4096;

function buildDraft(channel: Channel): Draft {
  return {
    name: channel.name ?? "",
    topic: channel.topic ?? "",
    requireTag: Boolean((channel.flags ?? 0) & CHANNEL_FLAG_REQUIRE_TAG),
    default_reaction_emoji: channel.default_reaction_emoji ?? "",
    rate_limit_per_user: channel.rate_limit_per_user ?? 0,
    default_thread_rate_limit_per_user:
      channel.default_thread_rate_limit_per_user ?? 0,
    default_forum_layout: channel.default_forum_layout || 1,
    default_sort_order: channel.default_sort_order ?? 0,
    default_tag_setting: channel.default_tag_setting ?? 0,
    is_nsfw: Boolean(channel.is_nsfw),
    default_auto_archive_minutes: channel.default_auto_archive_minutes ?? 4320,
  };
}

/**
 * Forum-channel variant of the Channel Settings → Overview tab. Mirrors
 * Discord's forum settings: Post Guidelines, Tags, Default Reaction, split
 * Posts/Messages slowmode, Default layout, Sort Order, Tag Matching, plus the
 * shared Age-Restricted + Hide-After-Inactivity controls. Text channels keep
 * the plain `OverviewContent`.
 */
export default function ForumOverviewContent({
  channel,
  openTagCreatorOnMount = false,
}: Props) {
  const [draft, setDraft] = useState<Draft>(() => buildDraft(channel));
  const [saving, setSaving] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const { mutate } = useSWRConfig();
  const { setDirty } = useChannelSettings();

  const { data: tags } = useSWR<ForumTag[]>(
    FORUM_ENDPOINTS.tags(channel.channel_id),
    fetcher,
  );

  useEffect(() => {
    setDraft(buildDraft(channel));
  }, [channel]);

  const baseline = useMemo(() => buildDraft(channel), [channel]);
  const isDirty =
    draft.name !== baseline.name ||
    draft.topic !== baseline.topic ||
    draft.requireTag !== baseline.requireTag ||
    draft.default_reaction_emoji !== baseline.default_reaction_emoji ||
    draft.rate_limit_per_user !== baseline.rate_limit_per_user ||
    draft.default_thread_rate_limit_per_user !==
      baseline.default_thread_rate_limit_per_user ||
    draft.default_forum_layout !== baseline.default_forum_layout ||
    draft.default_sort_order !== baseline.default_sort_order ||
    draft.default_tag_setting !== baseline.default_tag_setting ||
    draft.is_nsfw !== baseline.is_nsfw ||
    draft.default_auto_archive_minutes !== baseline.default_auto_archive_minutes;

  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty, setDirty]);

  const handleSave = async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    try {
      const baseFlags = channel.flags ?? 0;
      const flags = draft.requireTag
        ? baseFlags | CHANNEL_FLAG_REQUIRE_TAG
        : baseFlags & ~CHANNEL_FLAG_REQUIRE_TAG;
      await mutationFetcher(CHANNEL_ENDPOINTS.update(channel.channel_id), {
        method: "PATCH",
        body: {
          name: draft.name.trim() || undefined,
          topic: draft.topic,
          flags,
          default_reaction_emoji: draft.default_reaction_emoji,
          rate_limit_per_user: draft.rate_limit_per_user,
          default_thread_rate_limit_per_user:
            draft.default_thread_rate_limit_per_user,
          default_forum_layout: draft.default_forum_layout,
          default_sort_order: draft.default_sort_order,
          default_tag_setting: draft.default_tag_setting,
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
    } catch (err) {
      // Keep the draft dirty so the user can retry; surface for diagnostics
      // rather than letting the rejection bubble as unhandled.
      console.error("Failed to save channel settings", err);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => setDraft(baseline);

  // ── Tag create/edit modal — "create" | a tag to edit | null (closed). ────
  // Opens straight into create mode when launched from the "Create tags"
  // Get Started step.
  const [tagModal, setTagModal] = useState<"create" | ForumTag | null>(
    openTagCreatorOnMount ? "create" : null,
  );
  const revalidateTags = () => mutate(FORUM_ENDPOINTS.tags(channel.channel_id));

  return (
    <div className={overview.root}>
      <h1 className={overview.heading}>Overview</h1>

      {/* Channel Name */}
      <div className={overview.field}>
        <label className={overview.label} htmlFor="cs-name">
          Channel Name
        </label>
        <div className={overview.inputWrap}>
          <input
            id="cs-name"
            type="text"
            className={overview.input}
            value={draft.name}
            maxLength={100}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          />
        </div>
      </div>

      <div className={overview.divider} />

      {/* Post Guidelines (forum topic) */}
      <div className={overview.field}>
        <label className={overview.label} htmlFor="cs-guidelines">
          Post Guidelines
        </label>
        <div className={overview.topicWrap}>
          <div className={overview.topicToolbar} aria-hidden="true">
            <span className={overview.topicToolbarBtn}>
              <strong>B</strong>
            </span>
            <span className={overview.topicToolbarBtn}>
              <em>I</em>
            </span>
            <span className={overview.topicToolbarBtn}>
              <span className={overview.toolbarUnderline}>U</span>
            </span>
            <span className={overview.topicToolbarBtn}>
              <span className={overview.toolbarStrike}>S</span>
            </span>
          </div>
          <textarea
            id="cs-guidelines"
            className={`${overview.topic} ${styles.guidelines}`}
            placeholder="Let everyone know how to use this channel!"
            value={draft.topic}
            maxLength={TOPIC_MAX}
            onChange={(e) => setDraft((d) => ({ ...d, topic: e.target.value }))}
          />
          <div className={overview.topicCount}>
            {TOPIC_MAX - draft.topic.length}
          </div>
        </div>
      </div>

      <div className={overview.divider} />

      {/* Tags */}
      <div className={overview.field}>
        <span className={overview.label}>Tags</span>
        <p className={styles.sectionHelp}>
          Help people organise their posts into subcategories by creating a tag.
        </p>
        <div className={styles.tagList}>
          {(tags ?? []).map((tag) => (
            <ForumTagChip
              key={tag.tag_id}
              tag={tag}
              variant="applied"
              onClick={() => setTagModal(tag)}
            />
          ))}
          <button
            type="button"
            className={styles.tagAddButton}
            aria-label="Create Tag"
            onClick={() => setTagModal("create")}
          >
            <PlusIcon width={20} height={20} />
          </button>
        </div>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            className={styles.checkbox}
            checked={draft.requireTag}
            onChange={(e) =>
              setDraft((d) => ({ ...d, requireTag: e.target.checked }))
            }
          />
          <span>Require people to select tags when posting</span>
        </label>
      </div>

      <div className={overview.divider} />

      {/* Default Reaction */}
      <div className={overview.field}>
        <span className={overview.label}>Default Reaction</span>
        <p className={styles.sectionHelp}>
          Pick a default emoji that your members will use to react to a post
          from this channel.
        </p>
        <div className={styles.reactionRow}>
          <div className={styles.reactionPickerWrap}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setEmojiOpen((v) => !v)}
            >
              Select emoji
            </button>
            {emojiOpen && (
              <EmojiPicker
                onSelect={(char) => {
                  setDraft((d) => ({ ...d, default_reaction_emoji: char }));
                  setEmojiOpen(false);
                }}
                onClose={() => setEmojiOpen(false)}
                style={{ position: "absolute", top: 44, left: 0 }}
              />
            )}
          </div>
          <div className={styles.reactionPreview}>
            <div className={styles.previewLines}>
              <span className={styles.previewLine} />
              <span className={styles.previewLineShort} />
              <span className={styles.previewLine} />
            </div>
            <div className={styles.previewThumb} aria-hidden="true" />
            <div className={styles.previewReaction}>
              {draft.default_reaction_emoji ? (
                <Twemoji char={draft.default_reaction_emoji} size={16} />
              ) : (
                <Twemoji char="🙂" size={16} />
              )}
              <span>17</span>
            </div>
          </div>
        </div>
      </div>

      <div className={overview.divider} />

      {/* Slowmode — Posts + Messages */}
      <div className={overview.field}>
        <h2 className={styles.subheading}>Slowmode</h2>

        <label className={overview.label} htmlFor="cs-slow-posts">
          Posts
        </label>
        <Select
          ariaLabel="Posts slowmode"
          options={SLOWMODE_SELECT}
          value={String(draft.rate_limit_per_user)}
          onChange={(v) =>
            setDraft((d) => ({ ...d, rate_limit_per_user: Number(v) }))
          }
        />
        <p className={overview.help}>
          Members will be restricted to creating one post per this interval,
          unless they have the Bypass Slowmode permission.
        </p>

        <label className={`${overview.label} ${styles.labelSpaced}`} htmlFor="cs-slow-messages">
          Messages
        </label>
        <Select
          ariaLabel="Messages slowmode"
          options={SLOWMODE_SELECT}
          value={String(draft.default_thread_rate_limit_per_user)}
          onChange={(v) =>
            setDraft((d) => ({
              ...d,
              default_thread_rate_limit_per_user: Number(v),
            }))
          }
        />
        <p className={overview.help}>
          Members will be limited to one message per this interval for any new
          posts, unless they have the Bypass Slowmode permission.
        </p>
      </div>

      <div className={overview.divider} />

      {/* Default layout */}
      <div className={overview.field}>
        <label className={overview.label} htmlFor="cs-layout">
          Default layout
        </label>
        <p className={styles.sectionHelp}>
          Set the default layout view to a media-focused gallery or a
          text-focused list. Members will still be able to toggle between these
          options.
        </p>
        <Select
          ariaLabel="Default layout"
          options={LAYOUT_SELECT}
          value={String(draft.default_forum_layout)}
          onChange={(v) =>
            setDraft((d) => ({ ...d, default_forum_layout: Number(v) }))
          }
        />
      </div>

      <div className={overview.divider} />

      {/* Sort Order */}
      <div className={overview.field}>
        <label className={overview.label} htmlFor="cs-sort">
          Sort Order
        </label>
        <p className={styles.sectionHelp}>
          Set the default sort order for new posts. Members will still be able
          to toggle between these options.
        </p>
        <Select
          ariaLabel="Sort Order"
          options={SORT_SELECT}
          value={String(draft.default_sort_order)}
          onChange={(v) =>
            setDraft((d) => ({ ...d, default_sort_order: Number(v) }))
          }
        />
      </div>

      <div className={overview.divider} />

      {/* Tag Matching */}
      <div className={overview.field}>
        <label className={overview.label} htmlFor="cs-tag-match">
          Tag Matching
        </label>
        <p className={styles.sectionHelp}>
          Set the default tag matching behaviour. Members will still be able to
          toggle between these options.
        </p>
        <Select
          ariaLabel="Tag Matching"
          options={TAG_MATCH_SELECT}
          value={String(draft.default_tag_setting)}
          onChange={(v) =>
            setDraft((d) => ({ ...d, default_tag_setting: Number(v) }))
          }
        />
      </div>

      <div className={overview.divider} />

      {/* Age-Restricted */}
      <div className={`${overview.field} ${overview.fieldRow}`}>
        <div className={overview.fieldRowText}>
          <span className={overview.toggleLabel}>Age-Restricted Channel</span>
          <p className={overview.help}>
            Users will need to confirm that they are of over the legal age to
            view the content in this channel.
            <br />
            Age-restricted channels are exempt from the explicit content filter.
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

      <div className={overview.divider} />

      {/* Hide After Inactivity */}
      <div className={overview.field}>
        <label className={overview.label} htmlFor="cs-hide">
          Hide After Inactivity
        </label>
        <Select
          ariaLabel="Hide After Inactivity"
          options={HIDE_SELECT}
          value={String(draft.default_auto_archive_minutes)}
          onChange={(v) =>
            setDraft((d) => ({
              ...d,
              default_auto_archive_minutes: Number(v),
            }))
          }
        />
        <p className={overview.help}>
          New posts will not show in the channel list after being inactive for
          the specified duration.
        </p>
      </div>

      {tagModal !== null && (
        <ForumTagModal
          forumId={channel.channel_id}
          tag={tagModal === "create" ? null : tagModal}
          onClose={() => setTagModal(null)}
          onSaved={revalidateTags}
        />
      )}

      <SettingsSaveBar
        visible={isDirty}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
      />
    </div>
  );
}
