"use client";

import React, { useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import {
  BrowseChannelRow,
  BrowseChannelsResponse,
  Message,
} from "@/lib/discord";
import { channelIcon } from "@/lib/channelIcon";
import { formatRelativeTimeLong } from "@/lib/time";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import Tooltip from "@/components/common/Tooltip";
import ChannelPreviewPanel from "@/components/ChannelPreviewPanel";
import ForwardModal from "@/components/ForwardModal";
import {
  ChannelsRolesIcon,
  SearchIcon,
  CheckIcon,
  ChannelLockBadgeIcon,
} from "@/components/icons";
import styles from "./ChannelBrowserView.module.css";

interface Props {
  serverId: number;
}

/** Discord's "Browse Channels" (channel-browser) page: channels grouped by
 *  category, each with an opt-in checkbox and a per-category Follow toggle; a
 *  hover "View" opens the channel's feed in a right-side preview panel. */
export default function ChannelBrowserView({ serverId }: Props) {
  const { mutate } = useSWRConfig();
  const { userId } = useCurrentUser();
  const browseKey = GUILD_ENDPOINTS.browseChannels(serverId);
  const { data, isLoading } = useSWR<BrowseChannelsResponse>(browseKey, fetcher);

  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<BrowseChannelRow | null>(null);
  const [forwardTarget, setForwardTarget] = useState<Message | null>(null);

  async function revalidate() {
    await Promise.all([mutate(browseKey), mutate(GUILD_ENDPOINTS.channels(serverId))]);
  }

  async function toggleOptIn(channelId: number, next: boolean) {
    await mutationFetcher(CHANNEL_ENDPOINTS.optIn(channelId), {
      method: "PUT",
      body: { opted_in: next },
    });
    await revalidate();
  }

  async function toggleFollow(categoryId: number, next: boolean) {
    await mutationFetcher(GUILD_ENDPOINTS.categoryFollow(serverId, categoryId), {
      method: "PUT",
      body: { following: next },
    });
    await revalidate();
  }

  const q = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const all = data?.groups ?? [];
    if (!q) return all;
    return all
      .map((g) => ({
        ...g,
        channels: g.channels.filter((c) =>
          (c.name ?? "").toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.channels.length > 0);
  }, [data, q]);

  function subtitle(c: BrowseChannelRow): string {
    const active = c.last_activity_at
      ? `Active ${formatRelativeTimeLong(c.last_activity_at)}`
      : "";
    if (c.active_post_count != null && c.active_post_count > 0) {
      const posts = `${c.active_post_count} Active Post${c.active_post_count === 1 ? "" : "s"}`;
      return active ? `${posts} • ${active}` : posts;
    }
    return active;
  }

  return (
    <div className={styles.root}>
      <section className={styles.main}>
        <header className={styles.header}>
          <ChannelsRolesIcon width={24} height={24} className={styles.headerIcon} />
          <span className={styles.headerTitle}>Browse Channels</span>
        </header>

        <div className={styles.body}>
          <div className={styles.searchWrap}>
            <input
              className={styles.search}
              type="text"
              placeholder="Search Channels"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search Channels"
            />
            <SearchIcon width={20} height={20} className={styles.searchIcon} />
          </div>

          {!isLoading && groups.length === 0 && (
            <div className={styles.empty}>No channels found.</div>
          )}

          {groups.map((g) => (
            <section key={g.category_id ?? "uncategorized"} className={styles.group}>
              <div className={styles.groupHeader}>
                <span className={styles.groupName}>{g.name}</span>
                {g.category_id != null && (
                  <div className={styles.followControl}>
                    <span className={styles.followLabel}>Follow Category</span>
                    <ToggleSwitch
                      checked={g.following}
                      onChange={(next) => void toggleFollow(g.category_id!, next)}
                      label={`Follow ${g.name}`}
                    />
                  </div>
                )}
              </div>

              <div className={styles.rows}>
                {g.channels.map((c) => {
                  const Icon = channelIcon(c.type);
                  const sub = subtitle(c);
                  // When the category is followed, individual channels are locked
                  // on: the row dims and the checkbox can't be toggled until the
                  // user unfollows the category (Discord behavior).
                  const locked = g.following;
                  const checked = c.opted_in || locked;
                  const checkbox = (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-disabled={locked}
                      aria-label={`${checked ? "Hide" : "Show"} ${c.name}`}
                      className={`${styles.checkbox} ${checked ? styles.checkboxOn : ""} ${locked ? styles.checkboxLocked : ""}`}
                      onClick={() => {
                        if (!locked) void toggleOptIn(c.channel_id, !c.opted_in);
                      }}
                    >
                      {checked && (
                        <CheckIcon width={16} height={16} className={styles.checkIcon} />
                      )}
                    </button>
                  );
                  return (
                    <div
                      key={c.channel_id}
                      className={`${styles.row} ${locked ? styles.rowLocked : ""}`}
                    >
                      <span className={styles.rowIconWrap}>
                        <Icon width={20} height={20} className={styles.rowIcon} />
                        {c.is_private && (
                          <ChannelLockBadgeIcon
                            width={9}
                            height={9}
                            className={styles.rowLock}
                          />
                        )}
                      </span>
                      <div className={styles.rowText}>
                        <span className={styles.rowName}>{c.name}</span>
                        {sub && <span className={styles.rowSub}>{sub}</span>}
                      </div>
                      <button
                        type="button"
                        className={styles.viewBtn}
                        onClick={() => setPreview(c)}
                      >
                        View
                      </button>
                      {locked ? (
                        <Tooltip
                          label="You must unfollow this category to add or remove specific channels."
                          position="top"
                        >
                          {checkbox}
                        </Tooltip>
                      ) : (
                        checkbox
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </section>

      {preview && userId != null && (
        <ChannelPreviewPanel
          channelId={preview.channel_id}
          channelName={preview.name ?? ""}
          channelType={preview.type}
          serverId={serverId}
          me={userId}
          isPrivate={preview.is_private}
          onClose={() => setPreview(null)}
          onForward={setForwardTarget}
        />
      )}

      {forwardTarget && (
        <ForwardModal
          message={forwardTarget}
          onClose={() => setForwardTarget(null)}
        />
      )}
    </div>
  );
}
