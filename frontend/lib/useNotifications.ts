"use client";

import { useCallback, useMemo } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "./fetcher";
import { INBOX_ENDPOINTS, NOTIFICATION_ENDPOINTS } from "@/api/endpoints";

/** Notification `type` — mirrors the backend `notifications_type_check` enum. */
export type NotificationType =
  | "mention"
  | "reply"
  | "reaction"
  | "friend_request"
  | "server_invite"
  | "event_reminder"
  | "boost"
  | "gift_received"
  | "nitro_renewal"
  | "system";

/** Resolved navigation + display context (batched server-side). */
export interface NotificationTarget {
  /** Frontend path to navigate to on click. `null` → non-navigable row. */
  route: string | null;
  /** Related user / server display name. */
  actor_name: string | null;
  /** Related user avatar URL. */
  actor_avatar_url: string | null;
  /** Server icon URL (server-scoped notifications). */
  icon_url: string | null;
}

/** One inbox row — matches the backend `NotificationResponse`. */
export interface Notification {
  notification_id: number;
  user_id: number;
  type: NotificationType | string;
  related_type: string | null;
  related_id: number | null;
  preview_text: string | null;
  /** 0 = unread, 1 = read (the backend stores an int flag). */
  is_read: number;
  created_at: string;
  target: NotificationTarget | null;
}

interface UnreadCountResponse {
  unread_count: number;
}

/**
 * The notification inbox hook — the list (enriched), the unread count for the
 * bell badge, and the mark-read / mark-all mutators. SWR dedupes the two GETs
 * across the bell badge and the open popover.
 */
export function useNotifications(limit = 25) {
  const { data, isLoading } = useSWR<Notification[]>(
    NOTIFICATION_ENDPOINTS.list(limit),
    fetcher,
  );
  const { data: countData } = useSWR<UnreadCountResponse>(
    NOTIFICATION_ENDPOINTS.unreadCount,
    fetcher,
  );
  const { mutate } = useSWRConfig();

  const notifications = useMemo(() => data ?? [], [data]);
  // Prefer the dedicated count endpoint; fall back to deriving from the list
  // (covers the brief window before the count request resolves).
  const unreadCount =
    countData?.unread_count ?? notifications.filter((n) => n.is_read === 0).length;

  // Invalidate EVERY notification-list key (any `limit`) plus the count, so a
  // mark-read from the popover (limit=50) also refreshes a bell that reads the
  // default-limit list. Keys are `/api/users/@me/notifications?limit=…`.
  const revalidate = useCallback(
    () =>
      Promise.all([
        mutate(
          (key) =>
            typeof key === "string" &&
            key.startsWith("/api/users/@me/notifications?limit="),
        ),
        mutate(NOTIFICATION_ENDPOINTS.unreadCount),
      ]),
    [mutate],
  );

  const markRead = useCallback(
    async (notificationId: number) => {
      await mutationFetcher(NOTIFICATION_ENDPOINTS.markRead(notificationId), {
        method: "POST",
      });
      await revalidate();
    },
    [revalidate],
  );

  const markAllRead = useCallback(async () => {
    await mutationFetcher(NOTIFICATION_ENDPOINTS.markAllRead, { method: "POST" });
    await revalidate();
  }, [revalidate]);

  return { notifications, unreadCount, isLoading, markRead, markAllRead };
}

/** One inbox source row — a channel with unread activity (matches the backend
 *  `InboxSource`; only the fields the bell dot needs are typed here). */
interface InboxSourceRow {
  channel_id: number;
  unread_count: number;
  mention_count: number;
}

/**
 * Whether the inbox bell should show its red dot.
 *
 * The dot tracks **Inbox-worthy activity** — unread *mentions* of the user
 * (direct `@you`, role mentions, `@everyone` / `@here`), minus the ones the user
 * has dismissed. Plain unread messages in a channel do NOT light the dot (that's
 * Discord's behaviour: a busy server with no pings stays badge-free). It reads
 * the same `INBOX_ENDPOINTS.mentions` feed the popover's Mentions tab renders
 * (broadest scope — everyone + roles, all servers), so dismissing a mention or
 * acking the channel clears the dot the moment nothing un-dismissed remains.
 */
export function useInboxUnread(): { hasUnread: boolean } {
  const { data } = useSWR<InboxSourceRow[]>(
    INBOX_ENDPOINTS.mentions(true, true),
    fetcher,
  );
  const hasUnread = (data ?? []).some((s) => s.mention_count > 0);
  return { hasUnread };
}
