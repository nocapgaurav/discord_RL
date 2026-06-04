"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./MemberFilterPopover.module.css";

interface Props {
  /** Bounding rect of the column's filter (sliders) button — the popover
   *  anchors just below it, clamped to the viewport. */
  rect: DOMRect;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Anchored, portalled popover shell for the Members column filters. Same
 * dismiss behaviour as `AddRolePopover` (click-outside + Escape) but positioned
 * under the header's sliders button. Portalled to `document.body` so the table
 * card's `overflow` doesn't clip it.
 */
export default function MemberFilterPopover({ rect, width = 240, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Measured popover height — lets us keep the whole popover on-screen (clamp /
  // flip-up) when the trigger sits near the viewport bottom, instead of letting
  // it spill off the edge with its lower controls unreachable.
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    if (ref.current) setHeight(ref.current.offsetHeight);
  }, [children, rect.bottom, rect.top]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target;
      // e.target can be a Text node in some engines. Keep the original Node for
      // the contains() outside-click test, but resolve to an Element (via
      // parentElement) for closest(), which Text nodes don't implement — so a
      // click on outside text still closes the popover instead of being skipped.
      if (!(target instanceof Node)) return;
      const element = target instanceof Element ? target : target.parentElement;
      // Let the originating sliders button handle its own toggle (so clicking
      // the active column's filter button closes rather than reopens).
      if (element?.closest("[data-member-filter-btn]")) return;
      if (ref.current && !ref.current.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  // Prefer just below the trigger; if the measured popover would overflow the
  // bottom, lift it up so its full height stays visible (flipping above the
  // trigger when that fits better), never going above an 8px top margin.
  const below = rect.bottom + 6;
  const wouldOverflow = height > 0 && below + height > window.innerHeight - 8;
  const flippedAbove = rect.top - 6 - height;
  const top = !wouldOverflow
    ? below
    : Math.max(8, flippedAbove >= 8 ? flippedAbove : window.innerHeight - 8 - height);

  return createPortal(
    <div ref={ref} className={styles.popover} style={{ left, top, width }} role="dialog">
      {children}
    </div>,
    document.body,
  );
}
