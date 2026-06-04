"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import GuildIcon from "@/components/common/GuildIcon";
import Tooltip from "@/components/common/Tooltip";
import GuildContextMenu from "../GuildContextMenu";
import type { Channel, Guild } from "@/lib/discord";
import { isUnread as computeUnread, useReadState } from "@/lib/unread";
import { useManualUnreadSet, useManualUnreadGuilds } from "@/lib/manualUnread";
import { useGuildNotifications } from "@/lib/guildNotifications";
import { encodeDraggable } from "./arrangement";
import type { DraggableId } from "./types";
import railStyles from "../ServerRail.module.css";
import dndStyles from "./DndRail.module.css";

interface Props {
  guild: Guild;
  /** Where this guild sits — top-level or inside a folder. Drives the
   *  draggable id encoding so the rail's onDragEnd handler knows how to
   *  remove it from the current arrangement. */
  position: { kind: "top" } | { kind: "in-folder"; folderId: number };
  /** Show the rail's blue merge ring (we're a drop-on-merge target). */
  showMergeRing?: boolean;
  /** Show an insertion indicator on this side (we're a reorder target). */
  insertSide?: "before" | "after" | null;
}

/**
 * One draggable + droppable guild icon in the rail.
 *
 * Critical design notes (these are the reason the earlier `<Link>`-based
 * version refused to drag):
 *
 * 1. **No anchor.** `<Link>` renders an `<a>`, and `<a>` defaults to
 *    `draggable=true` in HTML5. The browser hijacks the gesture for native
 *    link-drag and cancels the pointer events before dnd-kit's activation
 *    threshold fires. We use a click handler + `router.push()` instead.
 * 2. **`touchAction: 'none'`** — dnd-kit explicitly requires this on
 *    pointer-draggable elements to stop the browser from interpreting the
 *    gesture as a scroll / zoom.
 * 3. **`userSelect: 'none'`** stops the browser from initiating a text
 *    selection on press-and-drag.
 * 4. **`onDragStart={e => e.preventDefault()}`** is a belt-and-suspenders
 *    against any descendant that still tries native HTML5 drag.
 * 5. The post-drag synthetic click is suppressed via a `useRef` flag that
 *    resets one frame after `isDragging` flips off — so a real drop doesn't
 *    accidentally navigate to the dropped-on channel.
 */
export default function DraggableGuild({
  guild,
  position,
  showMergeRing,
  insertSide,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const sortableId = useMemo(() => {
    const id: DraggableId =
      position.kind === "top"
        ? { kind: "top-guild", guildId: guild.server_id }
        : { kind: "in-folder", folderId: position.folderId, guildId: guild.server_id };
    return encodeDraggable(id);
  }, [position, guild.server_id]);

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({ id: sortableId });
  const { setNodeRef: setDropRef } = useDroppable({ id: sortableId });
  const setNodeRef = (node: HTMLElement | null) => {
    setDragRef(node);
    setDropRef(node);
  };

  // Right-click context-menu position (null = closed).
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  // Suppress click navigation right after a drag — see component docstring.
  const justDraggedRef = useRef(false);
  useEffect(() => {
    if (isDragging) {
      justDraggedRef.current = true;
    } else if (justDraggedRef.current) {
      const id = requestAnimationFrame(() => {
        justDraggedRef.current = false;
      });
      return () => cancelAnimationFrame(id);
    }
  }, [isDragging]);

  // Aggregate the guild's per-channel read-state into a single rail badge: the
  // sum of mention counts (red pill) + whether any channel is unread (white
  // dot). We only need the channel list when the user has *some* read-state, so
  // gate the fetch on a non-empty map to avoid loading channels for every guild.
  const { byChannel: readStateByChannel } = useReadState();
  // Channels the user manually "Mark[ed] Unread" — these light the rail dot even
  // for the *active* server (the normal `!active` hide is overridden below) and
  // until the user navigates away (the set is cleared on the channel switch).
  const manualUnreadSet = useManualUnreadSet();
  // Guilds that own a manually-unread channel — used to scope the fetch below to
  // ONLY the affected guild, instead of refetching every guild's channel list on
  // any mark-unread.
  const manualUnreadGuilds = useManualUnreadGuilds();
  // A muted server shows "Muted" under its name in the rail tooltip.
  const { muted: guildMuted } = useGuildNotifications(guild.server_id);
  // Fetch the channel list when there's read-state OR THIS guild has a freshly
  // marked-unread channel (gated to this guild — a mark-unread elsewhere must not
  // trigger a channel-list fetch for every guild in the rail).
  const shouldFetchChannels =
    readStateByChannel.size > 0 || manualUnreadGuilds.has(guild.server_id);
  const { data: channels } = useSWR<Channel[]>(
    shouldFetchChannels ? GUILD_ENDPOINTS.channels(guild.server_id) : null,
    fetcher,
  );
  const { mentionCount, hasUnread, hasManualUnread } = useMemo(() => {
    if (!channels)
      return { mentionCount: 0, hasUnread: false, hasManualUnread: false };
    let mentions = 0;
    let unread = false;
    let manual = false;
    for (const c of channels) {
      const rs = readStateByChannel.get(c.channel_id);
      mentions += rs?.mention_count ?? 0;
      if (computeUnread(c.last_message_id, rs?.last_read_message_id ?? null)) {
        unread = true;
      }
      if (manualUnreadSet.has(c.channel_id)) manual = true;
    }
    return { mentionCount: mentions, hasUnread: unread, hasManualUnread: manual };
  }, [channels, readStateByChannel, manualUnreadSet]);

  const basePath = `/channels/${guild.server_id}`;
  const active =
    pathname === basePath || (pathname?.startsWith(`${basePath}/`) ?? false);
  // A muted server hides only the white unread PILL on the rail edge — the red
  // mention-count badge still shows (Discord keeps the count, drops the pill).
  const isUnread = !guildMuted && (hasUnread || mentionCount > 0);

  // The floating <DragOverlay> renders the moving copy; the original element
  // must stay put (just dimmed via `slotDragging`). Applying the drag transform
  // here too would make a second copy follow the pointer and get clipped by the
  // rail's overflow when dragged sideways — the "icon vanishes / UI shifts" bug.
  // touch-action / user-select live on `.slot` in DndRail.module.css; only the
  // cursor is dynamic (depends on the live drag state).
  const style: React.CSSProperties = {
    cursor: isDragging ? "grabbing" : "grab",
  };

  const handleClick = () => {
    if (justDraggedRef.current || isDragging) return;
    router.push(basePath);
  };

  return (
    <>
    <Tooltip
      label={guild.name}
      sublabel={guildMuted ? "Muted" : undefined}
      position="right"
      disabled={isDragging}
    >
    <div
      ref={setNodeRef}
      style={style}
      className={`${dndStyles.slot} ${isDragging ? dndStyles.slotDragging : ""} ${
        showMergeRing ? dndStyles.mergeRing : ""
      }`}
      {...attributes}
      {...listeners}
      onClick={handleClick}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      onDragStart={(e) => e.preventDefault()}
      aria-roledescription="server"
      aria-label={guild.name}
    >
      {insertSide ? (
        <div
          role="presentation"
          className={`${dndStyles.dropIndicator} ${
            insertSide === "before"
              ? dndStyles.dropIndicatorBefore
              : dndStyles.dropIndicatorAfter
          }`}
        />
      ) : null}
      <div
        className={`${railStyles.item} ${active ? railStyles.itemSelected : ""} ${
          isUnread && (!active || hasManualUnread) ? railStyles.itemUnread : ""
        }`}
      >
        <div className={railStyles.pill} />
        <div className={railStyles.dmRailIcon}>
          <div className={railStyles.serverIcon}>
            <GuildIcon name={guild.name} iconUrl={guild.icon_url} />
          </div>
          {mentionCount > 0 && (
            <span
              className={railStyles.mentionBadge}
              aria-label={`${mentionCount} unread`}
            >
              {mentionCount > 99 ? "999+" : mentionCount}
            </span>
          )}
        </div>
      </div>
    </div>
    </Tooltip>
    {menu && (
      <GuildContextMenu
        guild={guild}
        x={menu.x}
        y={menu.y}
        onClose={() => setMenu(null)}
      />
    )}
    </>
  );
}
