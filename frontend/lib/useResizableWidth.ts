"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Options {
  /** localStorage key the chosen width is persisted under. */
  storageKey: string;
  /** Default width (px) when nothing is stored. */
  defaultWidth: number;
  /** Minimum width (px) the user can drag down to. */
  minWidth: number;
  /** Maximum width (px) the user can drag up to. */
  maxWidth: number;
}

interface Resizable {
  /** Current width in px — apply as `style={{ width }}` on the panel. */
  width: number;
  /** True while a drag is in progress (for handle styling). */
  isResizing: boolean;
  /** Spread onto the drag handle element (`onPointerDown`). */
  handleProps: {
    onPointerDown: (e: React.PointerEvent) => void;
  };
}

/**
 * Drag-to-resize width for a left-docked panel (the channel / DM sidebars).
 * The handle sits on the panel's RIGHT edge, so dragging right widens it.
 * Width is clamped to [minWidth, maxWidth] and persisted to localStorage so it
 * survives reloads — mirrors Discord's resizable channel list.
 */
export function useResizableWidth({
  storageKey,
  defaultWidth,
  minWidth,
  maxWidth,
}: Options): Resizable {
  const [width, setWidth] = useState(defaultWidth);
  const [isResizing, setIsResizing] = useState(false);
  // Drag origin captured on pointer-down so we resize relative to the start.
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  // Hydrate from localStorage after mount (avoids SSR/client mismatch).
  useEffect(() => {
    const stored = window.localStorage.getItem(storageKey);
    if (stored !== null) {
      const parsed = Number(stored);
      if (Number.isFinite(parsed)) {
        setWidth(Math.min(maxWidth, Math.max(minWidth, parsed)));
      }
    }
  }, [storageKey, minWidth, maxWidth]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      dragRef.current = { startX: e.clientX, startWidth: width };
      setIsResizing(true);
    },
    [width],
  );

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const next = Math.min(
        maxWidth,
        Math.max(minWidth, drag.startWidth + (e.clientX - drag.startX)),
      );
      setWidth(next);
    };
    const onUp = () => {
      setIsResizing(false);
      dragRef.current = null;
      // Persist on release rather than per-move to avoid thrashing storage.
      setWidth((w) => {
        window.localStorage.setItem(storageKey, String(w));
        return w;
      });
    };
    // While dragging, suppress text selection / show the resize cursor globally.
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
    };
  }, [isResizing, minWidth, maxWidth, storageKey]);

  return { width, isResizing, handleProps: { onPointerDown } };
}
