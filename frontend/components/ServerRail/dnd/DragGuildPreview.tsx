"use client";

import React from "react";
import GuildIcon from "@/components/common/GuildIcon";
import type { Guild } from "@/lib/discord";
import FolderMiniGrid from "./FolderMiniGrid";
import type { FolderEntry } from "./types";
import styles from "./DndRail.module.css";

type Source =
  | { kind: "guild"; guild: Guild }
  | { kind: "folder"; folder: FolderEntry; guildsById: Map<number, Guild> };

interface Props {
  source: Source;
}

/**
 * Floating preview rendered inside `<DragOverlay>` while a drag is active.
 * A 48 px guild icon with a soft shadow and a slight tilt, or the folder's
 * mini-grid for a folder drag.
 */
export default function DragGuildPreview({ source }: Props) {
  return (
    <div className={styles.dragPreview}>
      {source.kind === "guild" ? (
        <GuildIcon
          name={source.guild.name}
          iconUrl={source.guild.icon_url}
          size={48}
        />
      ) : (
        <FolderMiniGrid
          guildIds={source.folder.guild_ids}
          guildsById={source.guildsById}
          color={source.folder.color}
        />
      )}
    </div>
  );
}
