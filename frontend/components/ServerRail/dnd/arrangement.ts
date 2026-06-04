/**
 * Pure-function helpers for the server-rail DnD arrangement.
 *
 * All logic that mutates the `GuildFolderEntry[]` lives here so the React
 * layer stays thin and the rules are 100% testable in isolation.
 */

import type {
  DraggableId,
  DraggableKey,
  FolderEntry,
  GuildEntry,
  GuildFolderEntry,
} from "./types";

/** Where the active item should land relative to the `over` target. */
export type DropMode = "merge" | "before" | "after";

// ─────────────────────────────────────────────────────────────────────────────
// Encode / decode draggable IDs to strings (the format `@dnd-kit` stores)
// ─────────────────────────────────────────────────────────────────────────────

export function encodeDraggable(id: DraggableId): DraggableKey {
  switch (id.kind) {
    case "top-guild":
      return `top-guild:${id.guildId}`;
    case "top-folder":
      return `top-folder:${id.folderId}`;
    case "in-folder":
      return `in-folder:${id.folderId}:${id.guildId}`;
  }
}

export function decodeDraggable(key: DraggableKey): DraggableId | null {
  const parts = key.split(":");
  if (parts[0] === "top-guild" && parts.length === 2) {
    const n = Number(parts[1]);
    if (Number.isFinite(n)) return { kind: "top-guild", guildId: n };
  }
  if (parts[0] === "top-folder" && parts.length === 2) {
    const n = Number(parts[1]);
    if (Number.isFinite(n)) return { kind: "top-folder", folderId: n };
  }
  if (parts[0] === "in-folder" && parts.length === 3) {
    const f = Number(parts[1]);
    const g = Number(parts[2]);
    if (Number.isFinite(f) && Number.isFinite(g))
      return { kind: "in-folder", folderId: f, guildId: g };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Misc helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Monotonic next folder id, scoped to this arrangement. */
export function nextFolderId(entries: GuildFolderEntry[]): number {
  let max = 0;
  for (const e of entries) {
    if (e.kind === "folder" && e.folder_id > max) max = e.folder_id;
  }
  return max + 1;
}

function spliceImmutable<T>(arr: T[], start: number, removeCount: number, ...insert: T[]): T[] {
  const next = arr.slice();
  next.splice(start, removeCount, ...insert);
  return next;
}

// ─────────────────────────────────────────────────────────────────────────────
// Stage 1 — remove the active item from wherever it lives, return what we
// pulled out plus the cleaned entries (empty folders are dropped here).
// ─────────────────────────────────────────────────────────────────────────────

type Removed =
  | { kind: "guild"; guildId: number; entries: GuildFolderEntry[] }
  | { kind: "folder"; folder: FolderEntry; entries: GuildFolderEntry[] }
  | { kind: "noop"; entries: GuildFolderEntry[] };

function removeActive(entries: GuildFolderEntry[], active: DraggableId): Removed {
  if (active.kind === "top-guild") {
    const idx = entries.findIndex(
      (e) => e.kind === "guild" && e.guild_id === active.guildId,
    );
    if (idx < 0) return { kind: "noop", entries };
    return {
      kind: "guild",
      guildId: active.guildId,
      entries: spliceImmutable(entries, idx, 1),
    };
  }

  if (active.kind === "top-folder") {
    const idx = entries.findIndex(
      (e) => e.kind === "folder" && e.folder_id === active.folderId,
    );
    if (idx < 0) return { kind: "noop", entries };
    return {
      kind: "folder",
      folder: entries[idx] as FolderEntry,
      entries: spliceImmutable(entries, idx, 1),
    };
  }

  // in-folder: pop the guild out of its folder; if folder becomes empty, drop the folder.
  const folderIdx = entries.findIndex(
    (e) => e.kind === "folder" && e.folder_id === active.folderId,
  );
  if (folderIdx < 0) return { kind: "noop", entries };
  const folder = entries[folderIdx] as FolderEntry;
  if (!folder.guild_ids.includes(active.guildId)) {
    return { kind: "noop", entries };
  }
  const remainingIds = folder.guild_ids.filter((g) => g !== active.guildId);
  let next: GuildFolderEntry[];
  if (remainingIds.length === 0) {
    next = spliceImmutable(entries, folderIdx, 1);
  } else {
    const updated: FolderEntry = { ...folder, guild_ids: remainingIds };
    next = spliceImmutable(entries, folderIdx, 1, updated);
  }
  return { kind: "guild", guildId: active.guildId, entries: next };
}

// ─────────────────────────────────────────────────────────────────────────────
// Stage 2 — insert the removed content at the over location.
// ─────────────────────────────────────────────────────────────────────────────

function insertGuild(
  entries: GuildFolderEntry[],
  guildId: number,
  over: DraggableId,
  mode: DropMode,
  // Original arrangement (pre-removal) — used to compute the next folder_id
  // so a merge after popping a guild out of a folder doesn't reuse the just-
  // freed id.
  baseline: GuildFolderEntry[],
): GuildFolderEntry[] {
  const guildContent: GuildEntry = { kind: "guild", guild_id: guildId };

  if (over.kind === "top-guild") {
    const idx = entries.findIndex(
      (e) => e.kind === "guild" && e.guild_id === over.guildId,
    );
    if (idx < 0) {
      // Over guild no longer exists at top level — append.
      return [...entries, guildContent];
    }
    if (mode === "merge") {
      if (over.guildId === guildId) return entries; // dropped on self → noop
      const folder: FolderEntry = {
        kind: "folder",
        folder_id: nextFolderId(baseline),
        name: null,
        color: null,
        guild_ids: [over.guildId, guildId],
      };
      return spliceImmutable(entries, idx, 1, folder);
    }
    const insertAt = mode === "before" ? idx : idx + 1;
    return spliceImmutable(entries, insertAt, 0, guildContent);
  }

  if (over.kind === "top-folder") {
    const idx = entries.findIndex(
      (e) => e.kind === "folder" && e.folder_id === over.folderId,
    );
    if (idx < 0) {
      return [...entries, guildContent];
    }
    const folder = entries[idx] as FolderEntry;
    if (mode === "merge") {
      if (folder.guild_ids.includes(guildId)) return entries; // already inside → noop
      const updated: FolderEntry = {
        ...folder,
        guild_ids: [...folder.guild_ids, guildId],
      };
      return spliceImmutable(entries, idx, 1, updated);
    }
    const insertAt = mode === "before" ? idx : idx + 1;
    return spliceImmutable(entries, insertAt, 0, guildContent);
  }

  // in-folder: target is a guild inside a folder. We add the source into that folder
  // adjacent to the target (merge → append at end, before/after → splice inside guild_ids).
  const folderIdx = entries.findIndex(
    (e) => e.kind === "folder" && e.folder_id === over.folderId,
  );
  if (folderIdx < 0) {
    return [...entries, guildContent];
  }
  const folder = entries[folderIdx] as FolderEntry;
  // If the source is already the over guild (dropping on self in same folder), no-op.
  if (over.guildId === guildId && folder.guild_ids.includes(guildId)) return entries;
  const overGuildIdx = folder.guild_ids.indexOf(over.guildId);
  let newIds: number[];
  if (mode === "merge" || overGuildIdx < 0) {
    if (folder.guild_ids.includes(guildId)) return entries;
    newIds = [...folder.guild_ids, guildId];
  } else {
    const insertAt = mode === "before" ? overGuildIdx : overGuildIdx + 1;
    newIds = folder.guild_ids.slice();
    newIds.splice(insertAt, 0, guildId);
  }
  const updated: FolderEntry = { ...folder, guild_ids: newIds };
  return spliceImmutable(entries, folderIdx, 1, updated);
}

function insertFolder(
  entries: GuildFolderEntry[],
  folder: FolderEntry,
  over: DraggableId,
  mode: DropMode,
): GuildFolderEntry[] {
  // Folders can only reorder — merge mode on a folder source is treated as
  // insertion adjacent to the over target.
  let idx: number;
  if (over.kind === "top-guild") {
    idx = entries.findIndex(
      (e) => e.kind === "guild" && e.guild_id === over.guildId,
    );
  } else if (over.kind === "top-folder") {
    idx = entries.findIndex(
      (e) => e.kind === "folder" && e.folder_id === over.folderId,
    );
  } else {
    // Folder dropped onto an in-folder target — drop adjacent to that folder.
    idx = entries.findIndex(
      (e) => e.kind === "folder" && e.folder_id === over.folderId,
    );
  }
  if (idx < 0) return [...entries, folder];
  const insertAt = mode === "before" ? idx : idx + 1;
  return spliceImmutable(entries, insertAt, 0, folder);
}

// Note: a folder is NOT dissolved when it drops to a single guild. Per product
// decision, a one-guild folder stays a folder (it does not auto-unfold). Only a
// folder that loses its *last* guild is removed — handled in `removeActive`.

// ─────────────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────────────

function computeDrop(
  entries: GuildFolderEntry[],
  active: DraggableId,
  over: DraggableId,
  mode: DropMode,
): GuildFolderEntry[] {
  // Same guild dropped on itself → no-op.
  if (
    active.kind === over.kind &&
    "guildId" in active &&
    "guildId" in over &&
    active.guildId === over.guildId
  ) {
    return entries;
  }
  // Same folder dropped on itself → no-op. Without this, removeActive would
  // pull the folder out and insertFolder would re-append it at the end.
  if (
    active.kind === "top-folder" &&
    over.kind === "top-folder" &&
    active.folderId === over.folderId
  ) {
    return entries;
  }

  const removed = removeActive(entries, active);
  if (removed.kind === "noop") return entries;

  if (removed.kind === "guild") {
    return insertGuild(removed.entries, removed.guildId, over, mode, entries);
  }
  // folder
  return insertFolder(removed.entries, removed.folder, over, mode);
}

/**
 * Compute the new arrangement after a drag-and-drop operation.
 * Pure function — caller commits the result via SWR mutate + PATCH.
 *
 * @param entries   the current arrangement
 * @param active    what the user is dragging
 * @param over      what the user is hovering on at drop time
 * @param mode      "merge" = drop on target's centre; "before" / "after" = drop on
 *                  the leading / trailing edge of the target
 */
export function applyDrop(
  entries: GuildFolderEntry[],
  active: DraggableId,
  over: DraggableId,
  mode: DropMode,
): GuildFolderEntry[] {
  // `computeDrop` already preserves referential identity on a no-op, so the
  // caller's `next === entries` short-circuit still skips redundant commits.
  return computeDrop(entries, active, over, mode);
}

/**
 * Pull the active item out to the **end of the top level** — the result of
 * dropping into the rail's empty space. The primary use is extracting a guild
 * from a folder (drag it out, drop in the void → it becomes a standalone
 * top-level icon at the bottom). Also handles a top-level guild/folder being
 * dragged to the empty area (moves it to the end).
 */
export function moveToTopLevelEnd(
  entries: GuildFolderEntry[],
  active: DraggableId,
): GuildFolderEntry[] {
  // Dragging a top-level item that's already last → no-op (avoids a redundant PATCH).
  const lastEntry = entries[entries.length - 1];
  if (
    active.kind === "top-guild" &&
    lastEntry?.kind === "guild" &&
    lastEntry.guild_id === active.guildId
  ) {
    return entries;
  }
  if (
    active.kind === "top-folder" &&
    lastEntry?.kind === "folder" &&
    lastEntry.folder_id === active.folderId
  ) {
    return entries;
  }

  const removed = removeActive(entries, active);
  if (removed.kind === "noop") return entries;
  if (removed.kind === "guild") {
    const guildContent: GuildEntry = { kind: "guild", guild_id: removed.guildId };
    return [...removed.entries, guildContent];
  }
  return [...removed.entries, removed.folder];
}
