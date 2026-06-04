"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS } from "@/api/endpoints";
import { DiscordLogoIcon, AddServerIcon, DiscoverIcon, DownloadIcon } from "@/components/icons";
import CreateServerModal from "@/components/CreateServerModal";
import Tooltip from "@/components/common/Tooltip";
import UnreadDmRailItem, { type UnreadDmChannel } from "./UnreadDmRailItem";
import { DndRail } from "./dnd";
import styles from "./ServerRail.module.css";

export default function ServerRail() {
  const pathname = usePathname();
  const [createOpen, setCreateOpen] = useState(false);

  const homeActive = pathname === "/channels/@me";

  // Each unread DM gets its OWN avatar icon below the Home button (Discord's
  // rail behaviour), not a badge on the Home logo. Only unread channels show;
  // the icon disappears once the DM is read (the list refreshes via the shared
  // read-state revalidation on ack).
  const { data: dmChannels } = useSWR<UnreadDmChannel[]>(
    DM_CHANNEL_ENDPOINTS.list,
    fetcher,
  );
  const unreadDms = useMemo(
    () => (dmChannels ?? []).filter((c) => c.unread || c.mention_count > 0),
    [dmChannels],
  );

  return (
    <>
      <nav className={styles.rail} aria-label="Servers">
        {/* Home / Discord logo */}
        <Tooltip label="Direct Messages" position="right">
          <Link
            href="/channels/@me"
            className={`${styles.homeBtn} ${homeActive ? styles.homeActive : ""}`}
            aria-label="Direct Messages"
          >
            <div className={styles.pill} />
            <div className={styles.homeIcon}>
              <DiscordLogoIcon width={28} height={28} />
            </div>
          </Link>
        </Tooltip>

        {/* Unread DM avatars — one icon per unread conversation. */}
        {unreadDms.map((c) => (
          <UnreadDmRailItem key={c.channel_id} channel={c} />
        ))}

        <div className={styles.divider} />

        {/* Reorder + folder DnD layer. Replaces the previous inline
            `guilds?.map((g) => <GuildRailItem ... />)` block — see
            `components/ServerRail/dnd/DndRail.tsx`. */}
        <DndRail />

        {/* Add a Server */}
        <button
          type="button"
          className={styles.item}
          aria-label="Add a Server"
          onClick={() => setCreateOpen(true)}
        >
          <div className={styles.pill} />
          <div className={`${styles.circleIcon} ${styles.circleGreen}`}>
            <AddServerIcon width={24} height={24} />
          </div>
        </button>

        {/* Discover */}
        <div
          className={`${styles.item} ${styles.itemDisabled}`}
          aria-label="Discover"
          aria-disabled="true"
        >
          <div className={styles.pill} />
          <div className={`${styles.circleIcon} ${styles.circleBlue}`}>
            <DiscoverIcon width={24} height={24} />
          </div>
        </div>

        {/* Download Apps */}
        <div
          className={`${styles.item} ${styles.itemDisabled}`}
          aria-label="Download Apps"
          aria-disabled="true"
        >
          <div className={styles.pill} />
          <div className={`${styles.circleIcon} ${styles.circleBlue}`}>
            <DownloadIcon width={24} height={24} />
          </div>
        </div>
      </nav>

      <CreateServerModal isOpen={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}
