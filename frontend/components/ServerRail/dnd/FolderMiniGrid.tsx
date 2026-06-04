"use client";

import React from "react";
import GuildIcon from "@/components/common/GuildIcon";
import type { Guild } from "@/lib/discord";
import styles from "./DndRail.module.css";

interface Props {
  guildIds: number[];
  guildsById: Map<number, Guild>;
  color: string | null;
  className?: string;
}

/**
 * Collapsed folder tile — 48 × 48 with a 2×2 grid of up to four child guild
 * mini-icons. A 4-guild folder shows all four; >4 → first three plus a +N
 * overflow tile. Tint is the folder's chosen colour (faint over a base
 * modifier so it stays legible in dark mode).
 */
export default function FolderMiniGrid({
  guildIds,
  guildsById,
  color,
  className,
}: Props) {
  const visibleCount = Math.min(guildIds.length, 4);
  const overflow = guildIds.length - 3;
  const showOverflow = guildIds.length > 4;

  const tint = color ? `${color}66` : null; // 40% alpha hex suffix — matches Discord's tinted folder tile
  const tintStyle = tint
    ? ({ ["--folder-tint" as string]: tint } as React.CSSProperties)
    : undefined;

  // First 3 (or 4 if no overflow) slots are real guild icons.
  const limit = showOverflow ? 3 : visibleCount;
  const slots: React.ReactNode[] = [];
  for (let i = 0; i < limit; i++) {
    const g = guildsById.get(guildIds[i]);
    slots.push(
      <div key={`g-${guildIds[i]}`} className={styles.folderSlot}>
        {g ? (
          <GuildIcon name={g.name} iconUrl={g.icon_url} size={20} />
        ) : null}
      </div>,
    );
  }
  if (showOverflow) {
    slots.push(
      <div
        key="overflow"
        className={`${styles.folderSlot} ${styles.folderOverflow}`}
      >
        {`+${overflow}`}
      </div>,
    );
  }
  // Pad with empty slots so the grid is always 2×2.
  while (slots.length < 4) {
    slots.push(
      <div key={`pad-${slots.length}`} className={styles.folderSlot} aria-hidden />,
    );
  }

  return (
    <div
      className={`${styles.folderTile} ${tint ? styles.folderTileTinted : ""} ${className ?? ""}`}
      style={tintStyle}
    >
      {slots}
    </div>
  );
}
