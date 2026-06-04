/**
 * Server-backed unread / mention read-state.
 *
 * Single source of truth is the backend `channel_reads` table, exposed via
 * `GET /api/users/@me/read-state`. The frontend fetches it once (SWR, shared
 * cache key) and derives every unread dot, red mention pill, and the channel
 * "N new messages since…" banner from it.
 *
 * A channel is *unread* when its `last_message_id` is newer than the user's
 * `last_read_message_id` (or it was never read and has any message). The red
 * pill shows `mention_count`. Acking (scroll-to-bottom, send, "Mark as Read")
 * advances the marker and clears mentions; "Mark As Unread" rewinds it.
 */

import { useCallback, useMemo } from "react";
import useSWR, { useSWRConfig, mutate as globalMutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  INBOX_ENDPOINTS,
  READ_STATE_ENDPOINTS,
} from "@/api/endpoints";
import {
  clearManualUnread,
  markChannelManuallyUnread,
} from "@/lib/manualUnread";

/** One `channel_reads` row — the user's read marker for a single channel. */
export interface ReadState {
  channel_id: number;
  last_read_message_id: number | null;
  mention_count: number;
}

/** True when `lastMessageId` is newer than the read marker (channel is unread). */
export function isUnread(
  lastMessageId: number | null | undefined,
  lastReadMessageId: number | null | undefined,
): boolean {
  if (lastMessageId == null) return false;
  return lastReadMessageId == null || lastMessageId > lastReadMessageId;
}

/** Fetch the full read-state map, keyed by channel_id, plus ack mutators. */
export function useReadState() {
  const { data, isLoading } = useSWR<ReadState[]>(
    READ_STATE_ENDPOINTS.list,
    fetcher,
  );
  const { mutate } = useSWRConfig();

  const byChannel = useMemo(() => {
    const map = new Map<number, ReadState>();
    for (const r of data ?? []) map.set(r.channel_id, r);
    return map;
  }, [data]);

  // The DM list, Quick Switcher, and the inbox unreads/mentions feeds all derive
  // from the same `channel_reads` rows — so an ack here must refresh them too, or
  // their badges (incl. the TopBar inbox dot) lag behind the read-state list.
  // Quick Switcher and inbox-mentions keys are query-parameterised → match by prefix.
  const revalidate = useCallback(
    () =>
      Promise.all([
        mutate(READ_STATE_ENDPOINTS.list),
        mutate(DM_CHANNEL_ENDPOINTS.list),
        mutate(INBOX_ENDPOINTS.unreads),
        mutate(
          (key) =>
            typeof key === "string" &&
            (key.startsWith("/api/quick-switcher") ||
              key.startsWith("/api/users/@me/inbox/mentions")),
        ),
      ]),
    [mutate],
  );

  /** Mark a channel read up to `messageId` (scroll-to-bottom / send). */
  const ack = useCallback(
    async (channelId: number, messageId: number) => {
      // A genuine ack means the user caught up — drop any manual-unread hold so
      // the marker they set earlier no longer pins the dot / NEW divider. Done
      // before the skip-guard below so reaching the bottom always clears the
      // hold, even when the server marker happens to already be current.
      clearManualUnread(channelId);
      const current = byChannel.get(channelId);
      // Skip the network round-trip if we're already read up to here with no
      // pending mentions — avoids an ack on every scroll tick at the bottom.
      if (
        current &&
        current.mention_count === 0 &&
        current.last_read_message_id != null &&
        current.last_read_message_id >= messageId
      ) {
        return;
      }
      await mutationFetcher<ReadState>(
        READ_STATE_ENDPOINTS.ack(channelId, messageId),
        { method: "POST" },
      );
      await revalidate();
    },
    [byChannel, revalidate],
  );

  /**
   * Rewind a channel's marker so `beforeMessageId` onward shows unread.
   * `guildId` is the channel's parent server (omit / `0` for a DM) — it lets the
   * rail scope its channel refetch to just that guild (see lib/manualUnread).
   */
  const markUnread = useCallback(
    async (channelId: number, beforeMessageId: number, guildId = 0) => {
      // Flag the channel as manually-unread so its on-leave ack is suppressed and
      // its rail / sidebar dot + NEW divider show until the user genuinely
      // catches up (see lib/manualUnread).
      markChannelManuallyUnread(channelId, guildId);
      try {
        await mutationFetcher<ReadState>(
          READ_STATE_ENDPOINTS.markUnread(channelId, beforeMessageId),
          { method: "DELETE" },
        );
      } catch (error) {
        // Roll back the latch ONLY when the DELETE itself failed — the backend
        // marker never moved, so leaving the latch set would show a phantom
        // unread state. A later `revalidate()` failure must NOT roll back: by
        // then the marker HAS moved, and clearing the latch would reintroduce
        // the quick-leave race the latch prevents.
        clearManualUnread(channelId);
        throw error;
      }
      await revalidate();
    },
    [revalidate],
  );

  /** Ack every channel in a guild ("Mark Server Read"). */
  const ackGuild = useCallback(
    async (guildId: number) => {
      await mutationFetcher(READ_STATE_ENDPOINTS.ackGuild(guildId), {
        method: "POST",
      });
      await revalidate();
    },
    [revalidate],
  );

  return { byChannel, isLoading, ack, markUnread, ackGuild, revalidate };
}

/**
 * Re-sync the sidebar/rail unread state after the caller has already marked a
 * channel read on the server (e.g. the Inbox popover's "Mark Read", which hits
 * `INBOX_ENDPOINTS.markRead`). Server-backed read-state is the source of truth,
 * so this only needs to revalidate the SWR caches that derive unread badges
 * from `channel_reads`. Fire-and-forget — safe to call outside a hook (e.g.
 * inside an array `.forEach`).
 */
export function revalidateReadStateUI(channelId?: number): void {
  void channelId; // marker advance happened server-side; just refresh caches
  void globalMutate(READ_STATE_ENDPOINTS.list);
  void globalMutate(DM_CHANNEL_ENDPOINTS.list);
  void globalMutate(INBOX_ENDPOINTS.unreads);
  void globalMutate(
    (key) =>
      typeof key === "string" &&
      (key.startsWith("/api/quick-switcher") ||
        key.startsWith("/api/users/@me/inbox/mentions")),
  );
}

/**
 * The set of channel ids the user currently has unread mentions in — used by
 * the keyboard navigation shortcuts (Alt+↑/↓ jump-to-unread). Backed by the
 * same `channel_reads` read-state as every other unread indicator. Membership
 * is `mention_count > 0`; the plain unread dot also needs each channel's
 * `last_message_id` (see `useMentionChannels` note), which the nav shortcuts
 * don't have, so this mirrors the mention set.
 */
export function useUnreadChannels(): Set<number> {
  const { byChannel } = useReadState();
  return useMemo(() => {
    const ids = new Set<number>();
    for (const [id, r] of byChannel) {
      if (r.mention_count > 0) ids.add(id);
    }
    return ids;
  }, [byChannel]);
}

/** The read-state row for a single channel (or null if never read). */
export function useChannelReadState(channelId: number): ReadState | null {
  const { byChannel } = useReadState();
  return byChannel.get(channelId) ?? null;
}

/**
 * Channel ids the user should see a mention pill on — i.e. `mention_count > 0`.
 *
 * NOTE: this only covers mentions, which are knowable without each channel's
 * `last_message_id`. For the plain unread dot (no mention), combine
 * `useReadState().byChannel` with the channel's own `last_message_id` via
 * `isUnread(...)` at the call site (the sidebar already has the channel rows).
 */
export function useMentionChannels(): Map<number, number> {
  const { byChannel } = useReadState();
  return useMemo(() => {
    const map = new Map<number, number>();
    for (const [id, r] of byChannel) {
      if (r.mention_count > 0) map.set(id, r.mention_count);
    }
    return map;
  }, [byChannel]);
}
