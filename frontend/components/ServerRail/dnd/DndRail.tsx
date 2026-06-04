"use client";

import React, { useMemo, useState } from "react";
import useSWR from "swr";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Guild } from "@/lib/discord";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import { applyDrop, decodeDraggable, moveToTopLevelEnd, type DropMode } from "./arrangement";
import DragGuildPreview from "./DragGuildPreview";
import DraggableFolder from "./DraggableFolder";
import DraggableGuild from "./DraggableGuild";
import FolderSettingsModal from "./FolderSettingsModal";
import { useFolderExpanded } from "./useFolderExpanded";
import { useGuildFolders } from "./useGuildFolders";
import type { DraggableId, FolderEntry, GuildEntry, GuildFolderEntry } from "./types";
import dndStyles from "./DndRail.module.css";

/** Droppable id for the rail's empty space — dropping here pulls the active
 *  item out to the top level (the gesture that extracts a guild from a folder). */
const RAIL_ROOT = "rail-root";

/** When dragging, the parent tracks which item the cursor is currently over
 *  and which "mode" (merge / before / after) the drop would apply if released
 *  now. Each draggable child reads this to render its visual feedback. */
interface DragState {
  active: DraggableId;
  over: DraggableId | null;
  mode: DropMode;
}

/**
 * Collision strategy: when the pointer is over a real rail item, behave exactly
 * like `closestCenter` (the forgiving merge / reorder feel). Only when the
 * pointer is in the rail's empty space — not within any item — do we fall back
 * to the `rail-root` zone, which the drop handler treats as "extract to top
 * level". This is what lets a guild be dragged out of a folder into the void.
 */
const railCollision: CollisionDetection = (args) => {
  const items = args.droppableContainers.filter((c) => String(c.id) !== RAIL_ROOT);
  // Pointer over a real item → behave like closestCenter (forgiving merge /
  // reorder targeting). This preserves the create-folder / reorder feel.
  const withinItem = pointerWithin({ ...args, droppableContainers: items });
  if (withinItem.length > 0) {
    return closestCenter({ ...args, droppableContainers: items });
  }
  // Pointer NOT over any item → the empty-space / off-rail extraction zone.
  // Returning rail-root for *anywhere* outside an item means dragging a guild
  // out of a folder (down, or sideways off the rail) lands first try.
  const root = args.droppableContainers.find((c) => String(c.id) === RAIL_ROOT);
  return root ? [{ id: RAIL_ROOT }] : [];
};

/** Invisible full-rail droppable that backs the empty-space extraction zone. */
function RailRootDropZone() {
  const { setNodeRef } = useDroppable({ id: RAIL_ROOT });
  return <div ref={setNodeRef} className={dndStyles.railRoot} aria-hidden />;
}

/** Reconstruct the live pointer Y (viewport coords) from the drag's initial
 *  activator event plus the cumulative delta dnd-kit reports each move. Returns
 *  null for keyboard-driven drags (no pointer), where the caller falls back to
 *  the default reorder mode. */
function currentPointerY(activatorEvent: Event | null, deltaY: number): number | null {
  if (activatorEvent && "clientY" in activatorEvent) {
    return (activatorEvent as PointerEvent).clientY + deltaY;
  }
  return null;
}

/**
 * Resolve the drop mode from where the *pointer* sits inside the over target —
 * NOT the dragged element's rect (which lags the pointer by a frame and made
 * centre-drops silently resolve to "after"). Top quarter → insert before,
 * bottom quarter → insert after, centre 50% → merge (create / join folder).
 *
 * `activeKind` coerces a folder source away from "merge": folders can only be
 * reordered, never nested.
 */
function resolveMode(
  overRect: { top: number; height: number } | null | undefined,
  activatorEvent: Event | null,
  deltaY: number,
  activeKind: DraggableId["kind"],
): DropMode {
  let mode: DropMode = "before";
  const pointerY = currentPointerY(activatorEvent, deltaY);
  if (overRect && pointerY !== null) {
    const rel = (pointerY - overRect.top) / overRect.height;
    if (rel < 0.25) mode = "before";
    else if (rel > 0.75) mode = "after";
    else mode = "merge";
  }
  if (activeKind === "top-folder" && mode === "merge") mode = "before";
  return mode;
}

export default function DndRail() {
  const { entries, commit } = useGuildFolders();
  const { isExpanded, toggle, collapseAll } = useFolderExpanded();

  // Folder right-click menu + Folder Settings dialog.
  const [folderMenu, setFolderMenu] = useState<{ x: number; y: number; folderId: number } | null>(
    null,
  );
  const [settingsFolderId, setSettingsFolderId] = useState<number | null>(null);

  function openFolderMenu(e: React.MouseEvent, folderId: number) {
    e.preventDefault();
    e.stopPropagation();
    setFolderMenu({ x: e.clientX, y: e.clientY, folderId });
  }

  /** Patch a folder's name / colour in place and persist via the arrangement PATCH. */
  async function updateFolder(folderId: number, patch: { name: string | null; color: string | null }) {
    let changed = false;
    const next: GuildFolderEntry[] = entries.map((entry) => {
      if (entry.kind === "folder" && entry.folder_id === folderId) {
        changed = true;
        return { ...entry, name: patch.name, color: patch.color };
      }
      return entry;
    });
    if (changed) await commit(next);
  }

  const settingsFolder =
    settingsFolderId === null
      ? null
      : entries.find(
          (e): e is FolderEntry => e.kind === "folder" && e.folder_id === settingsFolderId,
        ) ?? null;

  // Resolve {server_id → Guild} so folder mini-grids + drag overlay can
  // render the same icon visuals the rail uses. Re-uses the existing
  // `/api/users/@me/guilds` cache — no extra network traffic.
  const { data: guildsList } = useSWR<Guild[]>(GUILD_ENDPOINTS.list, fetcher);
  const guildsById = useMemo(() => {
    const m = new Map<number, Guild>();
    for (const g of guildsList ?? []) m.set(g.server_id, g);
    return m;
  }, [guildsList]);

  const [drag, setDrag] = useState<DragState | null>(null);

  const sensors = useSensors(
    // 4 px activation distance — a small move starts a drag, while a clean
    // click (no movement) still navigates to the guild's channel. Lower than
    // the old 8 px so dragging feels responsive on a trackpad / fine mouse.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  );

  function handleDragStart(e: DragStartEvent) {
    const id = decodeDraggable(String(e.active.id));
    if (!id) return;
    setDrag({ active: id, over: null, mode: "before" });
  }

  function handleDragOver(e: DragOverEvent) {
    if (!drag) return;
    const overId = e.over ? decodeDraggable(String(e.over.id)) : null;
    if (!overId) {
      setDrag({ ...drag, over: null, mode: "before" });
      return;
    }
    const mode = resolveMode(e.over?.rect, e.activatorEvent, e.delta.y, drag.active.kind);
    setDrag({ ...drag, over: overId, mode });
  }

  async function handleDragEnd(e: DragEndEvent) {
    if (!drag) return;
    const overRaw = e.over ? String(e.over.id) : null;
    const active = drag.active;
    setDrag(null);
    if (!overRaw) return;
    // Dropped in the rail's empty space → pull the item out to the top level.
    // This is the gesture that extracts a guild from an expanded folder.
    if (overRaw === RAIL_ROOT) {
      const next = moveToTopLevelEnd(entries, active);
      if (next === entries) return;
      await commit(next);
      return;
    }
    const overId = decodeDraggable(overRaw);
    if (!overId) return;
    // Recompute the mode from the final pointer position rather than trusting
    // `drag.mode` — the latter is React state set asynchronously by the last
    // onDragOver and can be one update stale at drop time.
    const mode = resolveMode(e.over?.rect, e.activatorEvent, e.delta.y, active.kind);
    const next = applyDrop(entries, active, overId, mode);
    if (next === entries) return; // no-op (e.g. dropped on self)
    await commit(next);
  }

  function handleDragCancel() {
    setDrag(null);
  }

  // For each rendered item, decide whether it's the current drop target and
  // what visual feedback to render.
  function feedbackFor(id: DraggableId): {
    showMergeRing: boolean;
    insertSide: "before" | "after" | null;
  } {
    const none = { showMergeRing: false, insertSide: null };
    if (!drag || !drag.over) return none;
    const over = drag.over;
    let isTarget = false;
    if (id.kind === "top-guild" && over.kind === "top-guild") {
      isTarget = over.guildId === id.guildId;
    } else if (id.kind === "top-folder" && over.kind === "top-folder") {
      isTarget = over.folderId === id.folderId;
    } else if (id.kind === "in-folder" && over.kind === "in-folder") {
      isTarget = over.folderId === id.folderId && over.guildId === id.guildId;
    }
    if (!isTarget) return none;
    if (drag.mode === "merge") return { showMergeRing: true, insertSide: null };
    return { showMergeRing: false, insertSide: drag.mode };
  }

  // Drag overlay source — what to show inside <DragOverlay>.
  const overlaySource = useMemo(() => {
    if (!drag) return null;
    const active = drag.active;
    if (active.kind === "top-guild" || active.kind === "in-folder") {
      const g = guildsById.get(active.guildId);
      if (g) return { kind: "guild" as const, guild: g };
      return null;
    }
    // active.kind === "top-folder"
    const targetFolderId = active.folderId;
    const folder = entries.find(
      (e): e is FolderEntry =>
        e.kind === "folder" && e.folder_id === targetFolderId,
    );
    if (!folder) return null;
    return { kind: "folder" as const, folder, guildsById };
  }, [drag, entries, guildsById]);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={railCollision}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <RailRootDropZone />
      {entries.map((entry) => {
          if (entry.kind === "guild") {
            const guild = guildsById.get(entry.guild_id);
            if (!guild) return null;
            const fb = feedbackFor({ kind: "top-guild", guildId: entry.guild_id });
            return (
              <DraggableGuild
                key={`g-${entry.guild_id}`}
                guild={guild}
                position={{ kind: "top" }}
                showMergeRing={fb.showMergeRing}
                insertSide={fb.insertSide}
              />
            );
          }
          const fEntry = entry as FolderEntry;
          const fb = feedbackFor({
            kind: "top-folder",
            folderId: fEntry.folder_id,
          });
          return (
            <DraggableFolder
              key={`f-${fEntry.folder_id}`}
              folder={fEntry}
              guildsById={guildsById}
              expanded={isExpanded(fEntry.folder_id)}
              onToggle={toggle}
              onContextMenu={(e) => openFolderMenu(e, fEntry.folder_id)}
              showMergeRing={fb.showMergeRing}
              insertSide={fb.insertSide}
            />
          );
        })}

      <DragOverlay dropAnimation={null}>
        {overlaySource ? <DragGuildPreview source={overlaySource} /> : null}
      </DragOverlay>

      {folderMenu && (
        <ContextMenu
          x={folderMenu.x}
          y={folderMenu.y}
          onClose={() => setFolderMenu(null)}
          items={
            [
              { label: "Mark Folder As Read", disabled: true },
              {
                label: "Folder Settings",
                separator: true,
                onClick: () => setSettingsFolderId(folderMenu.folderId),
              },
              { label: "Close All Folders", onClick: () => collapseAll() },
            ] satisfies MenuItem[]
          }
        />
      )}

      {settingsFolder && (
        <FolderSettingsModal
          folder={settingsFolder}
          onClose={() => setSettingsFolderId(null)}
          onSave={(patch) => void updateFolder(settingsFolder.folder_id, patch)}
        />
      )}
    </DndContext>
  );
}

/** Unused but exported to keep the public surface explicit for tests. */
export type { GuildEntry, FolderEntry };
