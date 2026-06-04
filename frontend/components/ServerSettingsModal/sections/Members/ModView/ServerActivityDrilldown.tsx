"use client";

import React, { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { MEMBER_ENDPOINTS } from "@/api/endpoints";
import { useCurrentUser } from "@/lib/useCurrentUser";
import type { MemberMessages, Message } from "@/lib/discord";
import MessageItem from "@/components/MessageItem";
import { FolderIcon, HashtagIcon } from "@/components/icons";
import MembersPagination from "../MembersPagination";
import styles from "./ServerActivityDrilldown.module.css";

const PAGE_SIZE = 25;
const noop = (): void => {};

export type ActivityFilter = "all" | "links" | "media";

interface Props {
  guildId: number;
  userId: number;
  filter: ActivityFilter;
  /** Navigate to a message in its channel. The Settings overlay closes on the
   *  route change (see ServerChannelSidebar's close-on-navigate effect). */
  onJump: (channelId: number, messageId: number) => void;
}

interface ChannelRun {
  key: string;
  channelId: number;
  messages: Message[];
}

/** Group the (date-ordered) messages into contiguous same-channel runs — so the
 *  same channel can reappear in multiple runs, matching the spec's
 *  "5 from x, 3 from y, then 20 from x again". */
function buildRuns(items: Message[]): ChannelRun[] {
  const runs: ChannelRun[] = [];
  for (const m of items) {
    const last = runs[runs.length - 1];
    if (last && last.channelId === m.channel_id) {
      last.messages.push(m);
    } else {
      runs.push({ key: `${m.channel_id}-${m.message_id}`, channelId: m.channel_id, messages: [m] });
    }
  }
  return runs;
}

/**
 * Server Settings → Members → Mod View → **Server Activity drill-down**.
 * Lists the member's messages (filtered `all` / `links` / `media`), grouped by
 * contiguous channel runs and paginated. Rows render with the full channel-feed
 * capabilities (replies / embeds / clickable) via `MessageItem variant="search"`
 * and surface a Jump button on hover.
 */
export default function ServerActivityDrilldown({ guildId, userId, filter, onJump }: Props) {
  const { userId: me } = useCurrentUser();
  const [page, setPage] = useState(0); // 0-based for MembersPagination

  // Reset to the first page whenever the target dataset changes, so switching
  // member/filter can't request an out-of-range page (false empty state).
  useEffect(() => {
    setPage(0);
  }, [guildId, userId, filter]);

  const { data, isLoading } = useSWR<MemberMessages>(
    MEMBER_ENDPOINTS.messages(guildId, userId, { filter, page: page + 1, limit: PAGE_SIZE }),
    fetcher,
  );

  const runs = useMemo(() => buildRuns(data?.items ?? []), [data]);
  const channels = data?.channels ?? {};

  return (
    <div className={styles.scroll}>
      {isLoading && !data ? (
        <div className={styles.state}>Loading…</div>
      ) : runs.length === 0 ? (
        <div className={styles.state}>No messages.</div>
      ) : (
        runs.map((run) => {
          const ch = channels[String(run.channelId)];
          return (
            <div key={run.key} className={styles.run}>
              <div className={styles.runHeader}>
                <HashtagIcon width={16} height={16} className={styles.runHash} />
                <span className={styles.runName}>{ch?.name ?? "unknown"}</span>
                {ch?.category_name && (
                  <span className={styles.runCategory}>
                    <FolderIcon width={12} height={12} />
                    {ch.category_name}
                  </span>
                )}
              </div>
              {run.messages.map((m) => (
                <MessageItem
                  key={m.message_id}
                  message={m}
                  channelId={m.channel_id}
                  serverId={guildId}
                  me={me ?? 0}
                  grouped={false}
                  canManageMessages={false}
                  canPin={false}
                  refresh={noop}
                  onReply={noop}
                  onForward={noop}
                  onCreateThread={noop}
                  variant="search"
                  onJump={() => onJump(m.channel_id, m.message_id)}
                />
              ))}
            </div>
          );
        })
      )}

      {data && data.pages > 1 && (
        <div className={styles.paginationWrap}>
          <MembersPagination page={page} totalPages={data.pages} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
