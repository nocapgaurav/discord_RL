/**
 * Transient "just marked unread" guard.
 *
 * Discord's "Mark As Unread" rewinds the backend read marker
 * (`channel_reads.last_read_message_id`) — that rewind is the durable source of
 * truth and is what lights the rail / sidebar dot and anchors the red NEW
 * divider. So persistence across visits needs NO client state: the server is
 * already unread.
 *
 * This flag exists for exactly one race: the message list acks a channel both
 * after a short *dwell* (you stayed → you read it → clear, the normal path) AND
 * on *leave* as a safety net for quick switches. Without a guard, marking a
 * channel unread and immediately leaving would trip the on-leave ack and wipe
 * the rewind before you ever left — so a revisit shows nothing.
 *
 * The flag therefore suppresses ONLY the on-leave ack, never the dwell-timer
 * ack. Concretely: mark unread → leave quickly ⇒ stays unread (revisit shows the
 * marker); open & dwell ~1.5 s ⇒ the dwell timer marks it read and clears the
 * flag, exactly like a normal incoming notification. It is in-memory (per tab) —
 * it only needs to outlive a single quick channel switch, not a reload.
 *
 * Exposed to React via `useSyncExternalStore` so the rail / sidebar can override
 * their active-channel dot-hide and show the dot the instant you mark unread.
 */

import { useSyncExternalStore } from "react";

// Replaced (never mutated in place) on every change so `useSyncExternalStore`'s
// `Object.is` snapshot check AND any `useMemo` keyed on it both recompute.
let manuallyUnread: ReadonlySet<number> = new Set<number>();
// Parallel set of the GUILD ids that own a manually-unread channel. The server
// rail uses this to gate its per-guild channel fetch to ONLY the affected
// guild(s) — without it, marking any one channel unread would fire a
// channel-list fetch for every guild in the rail. DM-only marks (no guild)
// pass `guildId === 0`, which is never added (DMs aren't rail guilds).
let manuallyUnreadGuilds: ReadonlySet<number> = new Set<number>();
const listeners = new Set<() => void>();

function commit(
  nextChannels: ReadonlySet<number>,
  nextGuilds: ReadonlySet<number>,
): void {
  manuallyUnread = nextChannels;
  manuallyUnreadGuilds = nextGuilds;
  for (const l of listeners) l();
}

/**
 * Record that the user just marked `channelId` unread (suppresses on-leave ack).
 * `guildId` is the channel's parent server so the rail can scope its fetch; pass
 * `0` (or omit) for a DM, which owns no rail guild.
 */
export function markChannelManuallyUnread(channelId: number, guildId = 0): void {
  if (manuallyUnread.has(channelId)) return;
  const nextChannels = new Set(manuallyUnread);
  nextChannels.add(channelId);
  let nextGuilds: ReadonlySet<number> = manuallyUnreadGuilds;
  if (guildId > 0 && !manuallyUnreadGuilds.has(guildId)) {
    const g = new Set(manuallyUnreadGuilds);
    g.add(guildId);
    nextGuilds = g;
  }
  // Remember which guild this channel belongs to so clearing can prune it.
  channelGuild.set(channelId, guildId);
  commit(nextChannels, nextGuilds);
}

// channel → guild lookup, so clearing a channel can drop its guild from the set
// when no other manually-unread channel shares that guild. Plain Map (not part
// of the reactive snapshot — the two Sets above carry the reactive state).
const channelGuild = new Map<number, number>();

/** Drop the flag — called when the dwell-ack fires (you read it) or on send. */
export function clearManualUnread(channelId: number): void {
  if (!manuallyUnread.has(channelId)) return;
  const nextChannels = new Set(manuallyUnread);
  nextChannels.delete(channelId);
  const guildId = channelGuild.get(channelId) ?? 0;
  channelGuild.delete(channelId);
  let nextGuilds: ReadonlySet<number> = manuallyUnreadGuilds;
  // Drop the guild only if no remaining manually-unread channel shares it.
  if (guildId > 0 && manuallyUnreadGuilds.has(guildId)) {
    const stillUsed = [...nextChannels].some(
      (c) => channelGuild.get(c) === guildId,
    );
    if (!stillUsed) {
      const g = new Set(manuallyUnreadGuilds);
      g.delete(guildId);
      nextGuilds = g;
    }
  }
  commit(nextChannels, nextGuilds);
}

/** Non-reactive check. */
export function isManuallyUnread(channelId: number): boolean {
  return manuallyUnread.has(channelId);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ReadonlySet<number> {
  return manuallyUnread;
}
function getGuildSnapshot(): ReadonlySet<number> {
  return manuallyUnreadGuilds;
}

const serverSnapshot: ReadonlySet<number> = new Set<number>();

/** Reactive view of the set — fresh reference on change, safe as a `useMemo` dep. */
export function useManualUnreadSet(): ReadonlySet<number> {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
}

/**
 * Reactive set of GUILD ids that currently own a manually-unread channel. The
 * server rail gates its per-guild channel fetch on `.has(guild.server_id)` so a
 * mark-unread only refetches the affected guild, not every guild in the rail.
 */
export function useManualUnreadGuilds(): ReadonlySet<number> {
  return useSyncExternalStore(subscribe, getGuildSnapshot, () => serverSnapshot);
}

/** Reactive boolean for a single channel. */
export function useIsManuallyUnread(channelId: number): boolean {
  const set = useManualUnreadSet();
  return set.has(channelId);
}
