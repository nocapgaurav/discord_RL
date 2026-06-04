"use client";

import React from "react";
import styles from "./ResizeHandle.module.css";

interface Props {
  /** `onPointerDown` from `useResizableWidth().handleProps`. */
  onPointerDown: (e: React.PointerEvent) => void;
  /** True while dragging — keeps the handle highlighted mid-drag. */
  isResizing?: boolean;
}

/**
 * Thin drag handle docked on the right edge of a left-side panel. A 1px visible
 * divider with a wider invisible hit area, `ew-resize` cursor, highlighting on
 * hover / while dragging. Pair with `useResizableWidth`.
 */
export default function ResizeHandle({ onPointerDown, isResizing }: Props) {
  return (
    <div
      className={`${styles.handle} ${isResizing ? styles.active : ""}`}
      onPointerDown={onPointerDown}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
    />
  );
}
