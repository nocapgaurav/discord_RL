"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { FolderCaretIcon } from "@/components/icons";
import Tooltip from "@/components/common/Tooltip";
import type { Guild } from "@/lib/discord";
import DraggableGuild from "./DraggableGuild";
import FolderMiniGrid from "./FolderMiniGrid";
import { encodeDraggable } from "./arrangement";
import type { FolderEntry } from "./types";
import dndStyles from "./DndRail.module.css";

interface Props {
  folder: FolderEntry;
  guildsById: Map<number, Guild>;
  expanded: boolean;
  onToggle: (folderId: number) => void;
  /** Active drag's merge target (true when the user is currently hovering
   *  this folder with merge intent). */
  showMergeRing?: boolean;
  /** Active drag's reorder side, when this folder is the reorder target. */
  insertSide?: "before" | "after" | null;
  /** Right-click handler — opens the folder context menu (settings / close all). */
  onContextMenu?: (e: React.MouseEvent) => void;
}

/**
 * Draggable + droppable folder row. Collapsed = 48 px mini-grid tile;
 * expanded = inline column with each child as its own `DraggableGuild`.
 *
 * Carries the same dnd-kit safety props as `DraggableGuild`:
 * `touch-action: none`, `user-select: none`, and `onDragStart`-preventDefault
 * so the browser never tries native HTML5 drag on any descendant.
 */
export default function DraggableFolder({
  folder,
  guildsById,
  expanded,
  onToggle,
  showMergeRing,
  insertSide,
  onContextMenu,
}: Props) {
  const sortableId = useMemo(
    () => encodeDraggable({ kind: "top-folder", folderId: folder.folder_id }),
    [folder.folder_id],
  );

  // Hover label: the folder's custom name if set, otherwise the comma-joined
  // list of the contained server names (Discord's default folder tooltip).
  const tooltipLabel = useMemo(() => {
    if (folder.name) return folder.name;
    const names = folder.guild_ids
      .map((gid) => guildsById.get(gid)?.name)
      .filter((n): n is string => Boolean(n));
    return names.join(", ");
  }, [folder.name, folder.guild_ids, guildsById]);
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

  // Suppress click-toggle right after a drag (one-frame reset, same pattern
  // as DraggableGuild).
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

  // See DraggableGuild: the <DragOverlay> renders the moving copy, so the
  // original stays put (dimmed) — never apply the drag transform here.
  const style: React.CSSProperties = {
    touchAction: "none",
    userSelect: "none",
    cursor: isDragging ? "grabbing" : "grab",
  };

  const handleToggle = (e: React.MouseEvent) => {
    if (justDraggedRef.current || isDragging) {
      e.preventDefault();
      return;
    }
    onToggle(folder.folder_id);
  };

  if (expanded) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`${dndStyles.slot} ${isDragging ? dndStyles.slotDragging : ""}`}
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={onContextMenu}
        aria-roledescription="server folder"
        aria-label={tooltipLabel || "Folder"}
        aria-expanded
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
          className={dndStyles.folderExpanded}
          style={
            folder.color
              ? ({ ["--folder-tint" as string]: `${folder.color}66` } as React.CSSProperties)
              : undefined
          }
        >
          <Tooltip label={tooltipLabel || "Folder"} position="right" disabled={isDragging}>
            <button
              type="button"
              className={dndStyles.folderHeader}
              onClick={handleToggle}
              {...attributes}
              {...listeners}
              aria-label={folder.name ? `Collapse ${folder.name}` : "Collapse folder"}
            >
              <FolderCaretIcon width={18} height={18} />
            </button>
          </Tooltip>
          {folder.guild_ids.map((gid) => {
            const guild = guildsById.get(gid);
            if (!guild) return null;
            return (
              <DraggableGuild
                key={gid}
                guild={guild}
                position={{ kind: "in-folder", folderId: folder.folder_id }}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Tooltip label={tooltipLabel || "Folder"} position="right" disabled={isDragging}>
    <div
      ref={setNodeRef}
      style={style}
      className={`${dndStyles.slot} ${isDragging ? dndStyles.slotDragging : ""} ${
        showMergeRing ? dndStyles.mergeRing : ""
      }`}
      {...attributes}
      {...listeners}
      onClick={handleToggle}
      onContextMenu={onContextMenu}
      onDragStart={(e) => e.preventDefault()}
      aria-roledescription="server folder"
      aria-label={tooltipLabel || "Folder"}
      aria-expanded={false}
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
      <FolderMiniGrid
        guildIds={folder.guild_ids}
        guildsById={guildsById}
        color={folder.color}
      />
    </div>
    </Tooltip>
  );
}
