/** Pure helpers for computing drag-and-drop reorders of channels / categories. */

import { Category, Channel } from "@/lib/discord";

/** Sort a channel slice by position then id (stable, deterministic). */
function byPosition<T extends { position: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position);
}

/**
 * Move `draggedId` into `targetCategoryId`, inserted before `beforeChannelId`
 * (or appended when null). Returns a NEW channel list with `category_id` and
 * `position` renumbered (0-based) within every affected category group.
 */
export function moveChannel(
  channels: Channel[],
  draggedId: number,
  targetCategoryId: number | null,
  beforeChannelId: number | null,
): Channel[] {
  const dragged = channels.find((c) => c.channel_id === draggedId);
  if (!dragged) return channels;

  // Ordered list of the target group, excluding the dragged channel.
  const targetGroup = byPosition(
    channels.filter(
      (c) => c.category_id === targetCategoryId && c.channel_id !== draggedId,
    ),
  );

  const insertAt =
    beforeChannelId === null
      ? targetGroup.length
      : Math.max(
          0,
          targetGroup.findIndex((c) => c.channel_id === beforeChannelId),
        );

  const movedDragged: Channel = { ...dragged, category_id: targetCategoryId };
  targetGroup.splice(
    beforeChannelId === null ? targetGroup.length : insertAt,
    0,
    movedDragged,
  );

  // Build a map of channel_id -> updated channel for the affected groups.
  const updated = new Map<number, Channel>();
  targetGroup.forEach((c, i) => updated.set(c.channel_id, { ...c, position: i }));

  return channels.map((c) => updated.get(c.channel_id) ?? c);
}

/**
 * Move `draggedId` before `beforeCategoryId` (or to the end when null).
 * Returns a NEW category list with `position` renumbered 0-based.
 */
export function moveCategory(
  categories: Category[],
  draggedId: number,
  beforeCategoryId: number | null,
): Category[] {
  const ordered = byPosition(categories);
  const dragged = ordered.find((c) => c.category_id === draggedId);
  if (!dragged) return categories;

  const without = ordered.filter((c) => c.category_id !== draggedId);
  const insertAt =
    beforeCategoryId === null
      ? without.length
      : Math.max(0, without.findIndex((c) => c.category_id === beforeCategoryId));
  without.splice(beforeCategoryId === null ? without.length : insertAt, 0, dragged);

  return without.map((c, i) => ({ ...c, position: i }));
}

/** Channels whose position or category changed, in reorder-request shape. */
export function channelReorderDiff(
  before: Channel[],
  after: Channel[],
): { channel_id: number; position: number; category_id: number | null }[] {
  const prev = new Map(before.map((c) => [c.channel_id, c]));
  return after
    .filter((c) => {
      const p = prev.get(c.channel_id);
      return !p || p.position !== c.position || p.category_id !== c.category_id;
    })
    .map((c) => ({
      channel_id: c.channel_id,
      position: c.position,
      category_id: c.category_id,
    }));
}

/** Categories whose position changed, in reorder-request shape. */
export function categoryReorderDiff(
  before: Category[],
  after: Category[],
): { category_id: number; position: number }[] {
  const prev = new Map(before.map((c) => [c.category_id, c]));
  return after
    .filter((c) => prev.get(c.category_id)?.position !== c.position)
    .map((c) => ({ category_id: c.category_id, position: c.position }));
}
