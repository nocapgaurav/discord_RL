"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "rl_discord.rail.expandedFolders";

function readInitial(): Set<number> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((n): n is number => Number.isFinite(n)));
  } catch {
    return new Set();
  }
}

function persist(set: Set<number>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    /* quota / disabled → silently no-op */
  }
}

/**
 * Per-folder expanded/collapsed state, persisted to localStorage so the
 * arrangement survives reloads. Initial value is read on mount (SSR-safe:
 * empty set on the server, hydrate-from-storage on the client).
 */
export function useFolderExpanded() {
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());

  // Hydrate from localStorage on first client render.
  useEffect(() => {
    setExpanded(readInitial());
  }, []);

  const isExpanded = useCallback(
    (folderId: number) => expanded.has(folderId),
    [expanded],
  );

  const toggle = useCallback((folderId: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      persist(next);
      return next;
    });
  }, []);

  /** Collapse every expanded folder — backs the "Close All Folders" menu item. */
  const collapseAll = useCallback(() => {
    setExpanded((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<number>();
      persist(next);
      return next;
    });
  }, []);

  return { isExpanded, toggle, collapseAll };
}
