"use client";

import { useMemo, useState } from "react";
import {
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import type { Role } from "@/lib/discord";

/** Which edge of a row the green insertion line renders on (or none). */
export type RoleDropLine = "before" | "after" | null;

/**
 * Shared drag-to-reorder orchestration for the two role lists — the Roles
 * landing table (`RolesListView`/`RoleListRow`) and the role-edit rail
 * (`RoleRail`). Centralising it keeps three rules identical across both:
 *
 * 1. **Hierarchy clamp** — locked roles (`!canManage`) sit at the top of the
 *    list (highest positions); a draggable role can never be dropped *above*
 *    the first manageable role, so a reorder can't push a locked role down.
 * 2. **Insertion line** — `getDropLine(roleId)` reports the green-line edge for
 *    the row currently under the pointer (Discord's drop indicator).
 * 3. **Pointer sensor** — 8px activation distance (a plain click still opens the
 *    role; only a real drag reorders).
 *
 * `roles` must be the sortable set in display order (top-first, EXCLUDING the
 * pinned `@everyone` role). `onReorder` receives the new id order, top-first.
 */
export function useRoleReorderDnd(
  roles: Role[],
  canManage: (role: Role) => boolean,
  onReorder: (orderedRoleIds: number[]) => void,
) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );
  const [overInfo, setOverInfo] = useState<{
    id: number;
    side: "before" | "after";
  } | null>(null);

  const ids = useMemo(() => roles.map((r) => r.role_id), [roles]);
  // Locked roles occupy the top of the list; the first manageable role is the
  // highest slot anything may be dropped into.
  const firstUnlocked = useMemo(
    () => roles.findIndex((r) => canManage(r)),
    [roles, canManage],
  );
  const clampTo = (to: number) =>
    firstUnlocked < 0 ? to : Math.max(to, firstUnlocked);

  const onDragStart = () => setOverInfo(null);

  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over) {
      setOverInfo(null);
      return;
    }
    const from = ids.indexOf(Number(active.id));
    const rawTo = ids.indexOf(Number(over.id));
    if (rawTo < 0) {
      setOverInfo(null);
      return;
    }
    const to = clampTo(rawTo);
    setOverInfo({ id: ids[to], side: from < to ? "after" : "before" });
  };

  const reset = () => setOverInfo(null);

  const onDragEnd = (e: DragEndEvent) => {
    reset();
    const { active, over } = e;
    if (!over) return;
    const from = ids.indexOf(Number(active.id));
    const rawTo = ids.indexOf(Number(over.id));
    if (from < 0 || rawTo < 0) return;
    const to = clampTo(rawTo);
    if (from === to) return;
    onReorder(arrayMove(ids, from, to));
  };

  const getDropLine = (roleId: number): RoleDropLine =>
    overInfo && overInfo.id === roleId ? overInfo.side : null;

  /** A role the current user can't manage is never draggable (Discord parity). */
  const isReorderDisabled = (role: Role) => !canManage(role);

  return {
    sensors,
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragCancel: reset,
    getDropLine,
    isReorderDisabled,
  };
}
