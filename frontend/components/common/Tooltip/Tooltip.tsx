"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./Tooltip.module.css";

type Side = "top" | "bottom" | "right" | "left";

interface TooltipProps {
  label: string;
  /** Optional dimmed second line under the label (e.g. "Muted" on a muted
   *  server's rail tooltip). */
  sublabel?: string;
  position?: Side;
  /** When true, the requested `position` is honored verbatim — the auto-flip
   *  that would otherwise swap top↔bottom (or left↔right) near a viewport edge
   *  is skipped. Used by banner-action tooltips that must always point up even
   *  when the trigger sits high in the viewport. */
  noFlip?: boolean;
  /** When true the tooltip never opens (and force-closes if currently open).
   *  Used when the trigger is already showing some other UI (e.g. a context
   *  menu) so the tooltip doesn't stack on top of it. */
  disabled?: boolean;
  /** Visual variant. `success` paints the tooltip green — used by transient
   *  "Copied !" confirmations after a click-to-copy interaction. */
  variant?: "default" | "success";
  /** Hover dwell (ms) before the tooltip opens. 0 = open immediately (default).
   *  Used by message timestamps, which only reveal the full date after a short
   *  pause so a quick mouse sweep doesn't flash the tooltip. */
  openDelay?: number;
  children: React.ReactElement;
}

interface Coords {
  left: number;
  top: number;
  /** Pixels to nudge the arrow so it still points at the trigger center after
   *  the tooltip body has been clamped within the viewport. Horizontal for
   *  top/bottom tooltips, vertical for right/left tooltips. */
  arrowShift: number;
}

/**
 * Portal-based tooltip — renders into `document.body` so it escapes any
 * `overflow: hidden` / `overflow: auto` ancestor (which would otherwise clip
 * a CSS-only `data-tooltip` pseudo-element).
 *
 * Auto-flips between top/bottom if the requested side would clip the
 * viewport, and horizontally clamps the body inside the viewport (the arrow
 * shifts to stay aligned with the trigger center when this happens).
 */
export default function Tooltip({
  label,
  sublabel,
  position = "top",
  noFlip = false,
  disabled = false,
  variant = "default",
  openDelay = 0,
  children,
}: TooltipProps) {
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);

  // Open after the dwell delay (or immediately when openDelay is 0); cancel any
  // pending timer first so re-entering the trigger restarts the countdown.
  const scheduleOpen = () => {
    if (disabled) return;
    if (openTimer.current) clearTimeout(openTimer.current);
    if (openDelay <= 0) {
      setOpen(true);
      return;
    }
    openTimer.current = setTimeout(() => setOpen(true), openDelay);
  };
  const cancelOpen = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    setOpen(false);
  };
  useEffect(() => () => {
    if (openTimer.current) clearTimeout(openTimer.current);
  }, []);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [actualPosition, setActualPosition] = useState<Side>(position);

  // Force-close when the consumer disables the tooltip while it might be
  // open (e.g. user opened a context menu via the trigger — the tooltip
  // should disappear under the menu, not stack on top of it).
  useEffect(() => {
    if (disabled) {
      if (openTimer.current) clearTimeout(openTimer.current);
      setOpen(false);
    }
  }, [disabled]);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const tip = tooltipRef.current;
    if (!trigger || !tip) return;

    const tr = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const gap = 8;
    const margin = 8;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    if (position === "right" || position === "left") {
      // Side placement — tooltip is vertically centered on the trigger; flip
      // to the opposite side if the requested one would clip horizontally.
      let pos: Side = position;
      if (!noFlip) {
        if (pos === "right" && tr.right + gap + tipRect.width > viewportW - margin) {
          if (tr.left - gap - tipRect.width >= margin) pos = "left";
        } else if (pos === "left" && tr.left - gap - tipRect.width < margin) {
          if (tr.right + gap + tipRect.width <= viewportW - margin) pos = "right";
        }
      }
      const rawLeft = pos === "right" ? tr.right + gap : tr.left - gap - tipRect.width;
      // Horizontal clamp: if the tooltip is wider than the space on the chosen
      // side, keep its body fully on-screen rather than letting it overflow.
      const maxLeft = viewportW - margin - tipRect.width;
      const left = maxLeft < margin ? margin : Math.max(margin, Math.min(rawLeft, maxLeft));

      // Vertical clamp: center on trigger, keep body inside the viewport.
      const triggerMid = tr.top + tr.height / 2;
      const halfHeight = tipRect.height / 2;
      const minMid = halfHeight + margin;
      const maxMid = viewportH - halfHeight - margin;
      const clampedMid =
        maxMid < minMid ? viewportH / 2 : Math.max(minMid, Math.min(maxMid, triggerMid));
      const arrowShift = triggerMid - clampedMid;

      setActualPosition(pos);
      setCoords({ left, top: clampedMid, arrowShift });
      return;
    }

    // Auto-flip vertical placement if the requested side would clip (skipped
    // when `noFlip` — the consumer wants the requested side honored verbatim).
    let pos: Side = position;
    if (!noFlip) {
      if (pos === "top" && tr.top - tipRect.height - gap < margin) {
        if (tr.bottom + tipRect.height + gap <= viewportH - margin) pos = "bottom";
      } else if (pos === "bottom" && tr.bottom + tipRect.height + gap > viewportH - margin) {
        if (tr.top - tipRect.height - gap >= margin) pos = "top";
      }
    }
    const top = pos === "top" ? tr.top - tipRect.height - gap : tr.bottom + gap;

    // Horizontal clamp: center on trigger, but keep the body inside the
    // viewport. Remember how far we had to shift so the arrow can chase
    // the trigger center.
    const triggerCenter = tr.left + tr.width / 2;
    const halfWidth = tipRect.width / 2;
    const minCenter = halfWidth + margin;
    const maxCenter = viewportW - halfWidth - margin;
    const clampedCenter =
      maxCenter < minCenter ? viewportW / 2 : Math.max(minCenter, Math.min(maxCenter, triggerCenter));
    const arrowShift = triggerCenter - clampedCenter;

    setActualPosition(pos);
    setCoords({ left: clampedCenter, top, arrowShift });
  }, [open, position, noFlip, label, sublabel]);

  // Force-close on window blur / tab hide so a tooltip that was open when the
  // user alt-tabbed away doesn't stay stuck when they return (mouseleave does
  // not reliably fire on blur if the cursor was over the trigger).
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("blur", close);
    document.addEventListener("visibilitychange", close);
    return () => {
      window.removeEventListener("blur", close);
      document.removeEventListener("visibilitychange", close);
    };
  }, [open]);

  type TriggerProps = {
    ref?: React.Ref<HTMLElement>;
    onMouseEnter?: (e: React.MouseEvent) => void;
    onMouseLeave?: (e: React.MouseEvent) => void;
    onFocus?: (e: React.FocusEvent) => void;
    onBlur?: (e: React.FocusEvent) => void;
  };

  const child = React.Children.only(children) as React.ReactElement<TriggerProps>;
  const childProps: TriggerProps = child.props;

  const trigger = React.cloneElement(child, {
    ref: (node: HTMLElement) => {
      triggerRef.current = node;
      const existing = childProps.ref;
      if (typeof existing === "function") existing(node);
      else if (existing && typeof existing === "object")
        (existing as React.MutableRefObject<HTMLElement | null>).current = node;
    },
    onMouseEnter: (e: React.MouseEvent) => {
      scheduleOpen();
      childProps.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      cancelOpen();
      childProps.onMouseLeave?.(e);
    },
    onFocus: (e: React.FocusEvent) => {
      scheduleOpen();
      childProps.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent) => {
      cancelOpen();
      childProps.onBlur?.(e);
    },
  });

  const portal =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            className={`${styles.tooltip} ${
              actualPosition === "top"
                ? styles.posTop
                : actualPosition === "bottom"
                  ? styles.posBottom
                  : actualPosition === "right"
                    ? styles.posRight
                    : styles.posLeft
            } ${variant === "success" ? styles.tooltipSuccess : ""}`}
            style={
              coords
                ? {
                    left: coords.left,
                    top: coords.top,
                    visibility: "visible",
                  }
                : { visibility: "hidden" }
            }
          >
            {label}
            {sublabel ? <span className={styles.sublabel}>{sublabel}</span> : null}
            <span
              className={styles.arrow}
              aria-hidden="true"
              style={
                coords && coords.arrowShift !== 0
                  ? {
                      transform:
                        actualPosition === "right" || actualPosition === "left"
                          ? `translateY(calc(-50% + ${coords.arrowShift}px)) rotate(45deg)`
                          : `translateX(calc(-50% + ${coords.arrowShift}px)) rotate(45deg)`,
                    }
                  : undefined
              }
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {trigger}
      {portal}
    </>
  );
}
