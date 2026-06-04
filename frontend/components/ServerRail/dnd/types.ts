/**
 * 1:1 mirror of `GuildEntry` / `FolderEntry` / `GuildFoldersResponse` from
 * `backend/app/api/guild_folders.py`. Keep field names + nullability in sync.
 */

export interface GuildEntry {
  kind: "guild";
  guild_id: number;
}

export interface FolderEntry {
  kind: "folder";
  folder_id: number;
  name: string | null;
  color: string | null;
  guild_ids: number[];
}

export type GuildFolderEntry = GuildEntry | FolderEntry;

export interface GuildFoldersResponse {
  entries: GuildFolderEntry[];
}

/** Synthetic ID assigned to each draggable item rendered in the rail. The
 *  shape encodes "where am I" so the drop handler can map back to the
 *  entries array without an extra lookup. */
export type DraggableId =
  | { kind: "top-guild"; guildId: number }
  | { kind: "top-folder"; folderId: number }
  | { kind: "in-folder"; folderId: number; guildId: number };

/** Serialised string form of `DraggableId` — what `@dnd-kit` actually stores
 *  in `active.id` / `over.id`. Round-tripped via `encodeDraggable` / `decodeDraggable`. */
export type DraggableKey = string;
