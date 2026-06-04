"use client";

import React, { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { serverAcronym } from "@/lib/serverIcon";
import { FriendsIcon, InboxIcon, HelpIcon, NitroIcon } from "@/components/icons";
import Tooltip from "@/components/common/Tooltip";
import InboxPopover from "@/components/InboxPopover";
import { useInboxUnread } from "@/lib/useNotifications";
import styles from "./TopBar.module.css";

interface Guild {
  server_id: number;
  name: string;
}

/** Parse the active context (home / server / other) from the pathname. */
function useTopBarContext(): {
  kind: "friends" | "server" | "nitro" | "none";
  serverId: number | null;
} {
  const pathname = usePathname();
  const segments = (pathname ?? "").split("/").filter(Boolean);
  if (segments[0] === "store") return { kind: "nitro", serverId: null };
  if (segments[0] !== "channels") return { kind: "none", serverId: null };
  if (segments[1] === "@me") return { kind: "friends", serverId: null };
  const serverId = Number(segments[1]);
  if (Number.isFinite(serverId)) return { kind: "server", serverId };
  return { kind: "none", serverId: null };
}

/**
 * Slim full-width top bar: centered context badge + name (Friends on the home
 * page, the server name on server pages, blank elsewhere) with Inbox + Help
 * pinned to the right. Mirrors Discord's web top bar.
 */
export default function TopBar() {
  const { kind, serverId } = useTopBarContext();
  const { data: guild } = useSWR<Guild>(
    kind === "server" && serverId !== null ? GUILD_ENDPOINTS.detail(serverId) : null,
    fetcher,
  );
  const { hasUnread } = useInboxUnread();
  const [inboxOpen, setInboxOpen] = useState(false);
  const inboxBtnRef = useRef<HTMLButtonElement>(null);

  let badge: React.ReactNode = null;
  let label = "";
  if (kind === "friends") {
    badge = (
      <span className={styles.badge}>
        <FriendsIcon width={14} height={14} />
      </span>
    );
    label = "Friends";
  } else if (kind === "nitro") {
    badge = (
      <span className={styles.badge}>
        <NitroIcon width={14} height={14} />
      </span>
    );
    label = "Nitro";
  } else if (kind === "server") {
    label = guild?.name ?? "";
    if (label) {
      badge = <span className={styles.badge}>{serverAcronym(label).slice(0, 3)}</span>;
    }
  }

  return (
    <header className={styles.bar}>
      <div className={styles.side} />
      <div className={styles.center}>
        {badge}
        {label ? <span className={styles.title}>{label}</span> : null}
      </div>
      <div className={`${styles.side} ${styles.right}`}>
        <Tooltip label="Inbox" position="bottom">
          <button
            type="button"
            ref={inboxBtnRef}
            className={`${styles.action} ${inboxOpen ? styles.actionActive : ""}`}
            aria-label="Inbox"
            aria-expanded={inboxOpen}
            onClick={() => setInboxOpen((o) => !o)}
          >
            <InboxIcon width={24} height={24} />
            {hasUnread && (
              <span className={styles.unreadDot} aria-label="Unread notifications" />
            )}
          </button>
        </Tooltip>
        {inboxOpen && (
          <InboxPopover
            anchorEl={inboxBtnRef.current}
            onClose={() => setInboxOpen(false)}
          />
        )}
        <Tooltip label="Help" position="bottom">
          <button className={styles.action} aria-label="Help">
            <HelpIcon width={24} height={24} />
          </button>
        </Tooltip>
      </div>
    </header>
  );
}
