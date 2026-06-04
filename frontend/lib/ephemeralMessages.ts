"use client";

import { useEffect, useState } from "react";

/** A Clyde-style "Only you can see this" notification, rendered inline with
 *  the real messages but never persisted server-side. Lives in memory for
 *  the lifetime of the session (cleared on page reload). */
export interface EphemeralMessage {
  /** Stable id so React can key the row and `dismiss(id)` works. */
  id: string;
  /** Channel the notification belongs to. Subscribers filter by this. */
  channelId: number;
  /** Pre-rendered body. Plain text — `**bold**` spans are pre-split below. */
  body: string;
  /** Wall-clock time when the notification was pushed (used for the header). */
  createdAt: number;
}

type Listener = () => void;

// Module-level store: one shared map across the app. The MessageList for
// the relevant channel and the composer for that same channel both touch it.
const store = new Map<number, EphemeralMessage[]>();
const listeners = new Set<Listener>();

function notify() {
  for (const l of listeners) l();
}

let nextSeq = 0;

/** Push an ephemeral notification onto a channel. Returns the assigned id. */
export function pushEphemeral(
  channelId: number,
  body: string,
): string {
  const id = `eph-${++nextSeq}`;
  const row: EphemeralMessage = {
    id,
    channelId,
    body,
    createdAt: Date.now(),
  };
  const list = store.get(channelId) ?? [];
  store.set(channelId, [...list, row]);
  notify();
  return id;
}

/** Remove one notification by id. No-op if the row was already cleared. */
export function dismissEphemeral(channelId: number, id: string): void {
  const list = store.get(channelId);
  if (!list) return;
  const next = list.filter((r) => r.id !== id);
  if (next.length === list.length) return;
  store.set(channelId, next);
  notify();
}

/** Subscribe to ephemerals for one channel. Returns the current array on
 *  every change (new array instance triggers React re-render).
 *
 *  On unmount (or when `channelId` changes — i.e. the user navigates to
 *  another channel/DM), the cleanup wipes this channel's ephemerals. They
 *  exist only while the channel view is on-screen; navigating away clears
 *  them so they don't reappear on return. */
export function useEphemeralMessages(channelId: number): EphemeralMessage[] {
  const [snapshot, setSnapshot] = useState<EphemeralMessage[]>(
    () => store.get(channelId) ?? [],
  );

  useEffect(() => {
    const refresh = () => setSnapshot(store.get(channelId) ?? []);
    listeners.add(refresh);
    refresh();
    return () => {
      listeners.delete(refresh);
      if (store.has(channelId)) {
        store.delete(channelId);
        notify();
      }
    };
  }, [channelId]);

  return snapshot;
}
