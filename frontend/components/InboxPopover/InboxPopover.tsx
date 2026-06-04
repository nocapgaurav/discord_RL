"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { INBOX_ENDPOINTS, RELATIONSHIP_ENDPOINTS } from "@/api/endpoints";
import { InboxSource, Message } from "@/lib/discord";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { revalidateReadStateUI } from "@/lib/unread";
import {
  InboxIcon,
  DoubleCheckIcon,
  SlidersIcon,
  PendingPersonIcon,
} from "@/components/icons";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Tooltip from "@/components/common/Tooltip";
import InboxSourceGroup from "./InboxSourceGroup";
import styles from "./InboxPopover.module.css";

interface Props {
  anchorEl: HTMLElement | null;
  onClose: () => void;
}

type InboxTab = "forYou" | "unreads" | "mentions";

const GAP_BELOW_ANCHOR = 8;

/** Minimal relationship row shape used to count incoming friend requests. */
interface RelationshipRow {
  status: string;
  action_user_id: number;
}

/** Navigate to a source's channel, then highlight the message once it mounts. */
function makeJumpHandler(router: ReturnType<typeof useRouter>, onClose: () => void) {
  return (source: InboxSource, message: Message) => {
    const slug = source.server_id != null ? String(source.server_id) : "@me";
    onClose();
    router.push(`/channels/${slug}/${message.channel_id}`);
    window.setTimeout(() => {
      const el = document.getElementById(`msg-${message.message_id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      window.dispatchEvent(
        new CustomEvent("discord:jumped-to-message", {
          detail: { messageId: message.message_id },
        }),
      );
    }, 350);
  };
}

export default function InboxPopover({ anchorEl, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { mutate } = useSWRConfig();
  const { userId: me } = useCurrentUser();

  const [tab, setTab] = useState<InboxTab>("unreads");
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [includeEveryone, setIncludeEveryone] = useState(true);
  const [includeRoles, setIncludeRoles] = useState(true);
  const [includeAllServers, setIncludeAllServers] = useState(true);
  const [confirmMarkAll, setConfirmMarkAll] = useState(false);

  // The guild currently being viewed (for the "Include all servers" toggle).
  const segments = (pathname ?? "").split("/").filter(Boolean);
  const currentServerId =
    segments[0] === "channels" && /^\d+$/.test(segments[1] ?? "")
      ? Number(segments[1])
      : null;

  const unreadsKey = INBOX_ENDPOINTS.unreads;
  const mentionsKey = INBOX_ENDPOINTS.mentions(
    includeEveryone,
    includeRoles,
    includeAllServers ? undefined : (currentServerId ?? 0),
  );
  const activeKey = tab === "unreads" ? unreadsKey : tab === "mentions" ? mentionsKey : null;

  const { data: sources, isLoading } = useSWR<InboxSource[]>(activeKey, fetcher);
  const { data: relationships } = useSWR<RelationshipRow[]>(
    RELATIONSHIP_ENDPOINTS.list,
    fetcher,
  );

  const pendingCount =
    relationships && me !== undefined
      ? relationships.filter((r) => r.status === "pending" && r.action_user_id !== me).length
      : 0;

  // Position the popover under the anchor (TopBar inbox button), right-aligned.
  useLayoutEffect(() => {
    if (!anchorEl) return;
    const recompute = () => {
      const rect = anchorEl.getBoundingClientRect();
      setPos({
        top: rect.bottom + GAP_BELOW_ANCHOR,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    };
    recompute();
    window.addEventListener("resize", recompute);
    window.addEventListener("scroll", recompute, true);
    return () => {
      window.removeEventListener("resize", recompute);
      window.removeEventListener("scroll", recompute, true);
    };
  }, [anchorEl]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      // Don't let a click on the (portal-rendered) confirm modal collapse the inbox.
      if (confirmMarkAll) return;
      if (anchorEl && (anchorEl === e.target || anchorEl.contains(e.target as Node))) return;
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      // While the confirm modal is open, Escape dismisses the modal (handled by
      // ConfirmDialog itself), not the whole popover.
      if (e.key === "Escape" && !confirmMarkAll) onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, anchorEl, confirmMarkAll]);

  const jump = makeJumpHandler(router, onClose);

  async function markAllRead() {
    const ids = (sources ?? []).map((s) => s.channel_id);
    await mutationFetcher(INBOX_ENDPOINTS.markAllRead, { method: "POST" });
    ids.forEach(revalidateReadStateUI); // keep the sidebar unread dots in sync
    await mutate(unreadsKey);
  }

  async function markSourceRead(channelId: number) {
    await mutationFetcher(INBOX_ENDPOINTS.markRead(channelId), { method: "POST" });
    revalidateReadStateUI(channelId);
    await mutate(unreadsKey);
  }

  async function dismissSource(source: InboxSource) {
    await Promise.all(
      source.messages.map((m) =>
        mutationFetcher(INBOX_ENDPOINTS.dismissMention(m.message_id), { method: "POST" }),
      ),
    );
    // Revalidate EVERY mentions key (any filter combination), not just the
    // popover's current one — the TopBar inbox dot reads `mentions(true, true)`,
    // which may differ from the active filter, so a prefix match keeps the dot
    // in sync when the last un-dismissed mention is cleared.
    await mutate(
      (key) =>
        typeof key === "string" &&
        key.startsWith("/api/users/@me/inbox/mentions"),
    );
  }

  function viewFriendRequests() {
    onClose();
    router.push("/channels/@me?tab=pending");
  }

  const positionStyle: React.CSSProperties = pos
    ? { top: pos.top, right: pos.right }
    : { top: 44, right: 16 };

  const list = sources ?? [];
  const isEmpty = !isLoading && list.length === 0 && tab !== "forYou";

  return (
    <div
      ref={ref}
      className={styles.popover}
      role="dialog"
      aria-label="Inbox"
      style={positionStyle}
    >
      <span className={styles.arrow} aria-hidden="true" />

      <header className={styles.header}>
        <InboxIcon className={styles.headerIcon} width={24} height={24} />
        <span className={styles.headerTitle}>Inbox</span>
        <div className={styles.headerActions}>
          {tab === "unreads" && (
            <Tooltip label="Mark all as read" position="bottom">
              <button
                type="button"
                className={styles.headerBtn}
                aria-label="Mark all as read"
                onClick={() => setConfirmMarkAll(true)}
              >
                <DoubleCheckIcon width={18} height={18} />
              </button>
            </Tooltip>
          )}
          {tab === "mentions" && (
            <Tooltip label="Filter" position="bottom">
              <button
                type="button"
                className={`${styles.headerBtn} ${filterOpen ? styles.headerBtnActive : ""}`}
                aria-label="Filter mentions"
                onClick={() => setFilterOpen((o) => !o)}
              >
                <SlidersIcon width={18} height={18} />
              </button>
            </Tooltip>
          )}
          <Tooltip label="View Friend Requests" position="bottom">
            <button
              type="button"
              className={styles.friendReqBtn}
              aria-label="View Friend Requests"
              onClick={viewFriendRequests}
            >
              <PendingPersonIcon width={18} height={18} />
              <span className={styles.friendReqCount}>{pendingCount}</span>
            </button>
          </Tooltip>
        </div>
      </header>

      <nav className={styles.tabs}>
        <button
          type="button"
          className={`${styles.tab} ${styles.tabDisabled}`}
          aria-disabled="true"
          tabIndex={-1}
        >
          For You
        </button>
        <button
          type="button"
          className={`${styles.tab} ${tab === "unreads" ? styles.tabActive : ""}`}
          onClick={() => setTab("unreads")}
        >
          Unreads
        </button>
        <button
          type="button"
          className={`${styles.tab} ${tab === "mentions" ? styles.tabActive : ""}`}
          onClick={() => setTab("mentions")}
        >
          Mentions
        </button>
      </nav>

      {tab === "mentions" && filterOpen && (
        <div className={styles.filterPanel}>
          <label className={styles.filterRow}>
            <span>Include @everyone mentions</span>
            <input
              type="checkbox"
              className={styles.filterCheckbox}
              checked={includeEveryone}
              onChange={(e) => setIncludeEveryone(e.target.checked)}
            />
          </label>
          <label className={styles.filterRow}>
            <span>Include @role mentions</span>
            <input
              type="checkbox"
              className={styles.filterCheckbox}
              checked={includeRoles}
              onChange={(e) => setIncludeRoles(e.target.checked)}
            />
          </label>
          <label className={styles.filterRow}>
            <span>Include all servers</span>
            <input
              type="checkbox"
              className={styles.filterCheckbox}
              checked={includeAllServers}
              onChange={(e) => setIncludeAllServers(e.target.checked)}
            />
          </label>
        </div>
      )}

      <div className={styles.body}>
        {isLoading && <p className={styles.stateText}>Loading…</p>}
        {isEmpty && (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>
              {tab === "unreads" ? "You're all caught up!" : "No new mentions"}
            </p>
            <p className={styles.emptyText}>
              {tab === "unreads"
                ? "Looks like you've seen everything — nice work."
                : "When someone mentions you, it'll show up here."}
            </p>
          </div>
        )}
        {tab !== "forYou" &&
          list.map((s) => (
            <InboxSourceGroup
              key={s.channel_id}
              source={s}
              tab={tab}
              feedKey={activeKey ?? ""}
              onJump={(m) => jump(s, m)}
              onMarkRead={(cid) => void markSourceRead(cid)}
              onDismissSource={(src) => void dismissSource(src)}
            />
          ))}
      </div>

      {confirmMarkAll && (
        <ConfirmDialog
          open
          title="Mark all as read?"
          body="This will mark all your unmuted channels as read. Are you sure you want to continue?"
          cancelLabel="Cancel"
          confirmLabel="Mark As Read"
          intent="primary"
          onConfirm={() => {
            setConfirmMarkAll(false);
            void markAllRead();
          }}
          onCancel={() => setConfirmMarkAll(false)}
        />
      )}
    </div>
  );
}
