"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRightIcon, ExternalLinkIcon } from "@/components/icons";
import styles from "./ContextMenu.module.css";

type IconComponent = React.ComponentType<{ width?: number; height?: number; className?: string }>;

export interface MenuItem {
  label: string;
  onClick?: () => void;
  /** Leading icon component (e.g. an icon from components/icons). */
  icon?: IconComponent;
  /** Custom leading node (e.g. a role colour dot) rendered in the icon slot.
   *  Wins over `icon` when both are present. */
  leadingNode?: React.ReactNode;
  /** Trailing icon component — Discord-style messages-menu icons sit on the right. */
  trailingIcon?: IconComponent;
  /** Custom trailing node (e.g. an emoji image) — wins over `trailingIcon`. */
  trailingNode?: React.ReactNode;
  /** Renders a radio-style indicator on the right (notification-settings popover). */
  radio?: { selected: boolean };
  /** Renders a NON-interactive checkbox indicator on the right (the row's own
   *  onClick does the toggle). Use this instead of nesting an `<input>` in
   *  `trailingNode` — interactive content inside the row's `<button>` is invalid. */
  checkbox?: { checked: boolean };
  /** Secondary smaller line rendered under the label (e.g. "Only @mentions"). */
  sublabel?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Renders a trailing ↗ icon (opens elsewhere). */
  external?: boolean;
  /** Inserts a separator line above this item. */
  separator?: boolean;
  /** When present, the item opens a flyout submenu instead of firing onClick. */
  submenu?: MenuItem[];
  /** Keep the menu open after this item is clicked (e.g. a checkbox toggle the
   *  user may want to flip repeatedly). Default closes the menu on click. */
  keepOpen?: boolean;
}

interface Props {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
  /** Optional content rendered above the items (e.g. the message-menu quick reactions row). */
  topSlot?: React.ReactNode;
  /** Override min-width (the message menu is 220px wide). */
  minWidth?: number;
  /** When true, `y` is the desired BOTTOM edge of the menu (used by the
   *  composer "+" popup which sits above the button). The layoutEffect
   *  measures the menu's height and converts to a top offset. */
  anchorBottom?: boolean;
  /** When true, open the menu to the RIGHT of `x` by default, and flip to the
   *  LEFT of `x` only when there isn't enough room on the right (Discord's
   *  member-list right-click behaviour). The default (false) keeps the
   *  left-edge-at-`x`, clamp-into-viewport behaviour every other menu uses. */
  flipToLeft?: boolean;
  /** When true, `x` is the desired RIGHT edge of the menu, so it opens to the
   *  LEFT of the anchor (used by the Members row 3-dot button). The
   *  layoutEffect measures the menu's width and converts to a left offset. */
  anchorRight?: boolean;
  /** Optional hover handlers — let a parent keep an opened-on-hover flyout alive
   *  while the cursor is over the menu (the server-name dropdown's Notification
   *  Settings flyout uses this). Default no-ops elsewhere. */
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

/**
 * Lightweight fixed-position popup menu used for the server-name dropdown, the
 * channel / category right-click menus, the thread options menu, and the
 * message right-click / "more" menu. Supports one level of flyout submenus.
 * Closes on outside click or Escape.
 */
export default function ContextMenu({ x, y, items, onClose, topSlot, minWidth, anchorBottom, flipToLeft, anchorRight, onMouseEnter, onMouseLeave }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [openSub, setOpenSub] = useState<number | null>(null);

  // After mount, clamp the menu inside the viewport so it never overflows the
  // right/bottom edge (e.g. the thread 3-dot button sits at the far right).
  // When anchorBottom is set, `y` is the desired BOTTOM edge — convert to top
  // by subtracting the measured height so the menu floats above its anchor.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const margin = 8;
    // anchorRight: `x` is the desired RIGHT edge → convert to a left offset.
    // flipToLeft: `x` is the LEFT edge (opens to the right of the cursor), but
    // flip to a right-edge anchor when that would overflow the viewport.
    let wantedX = anchorRight ? x - width : x;
    if (flipToLeft && x + width + margin > window.innerWidth) {
      wantedX = x - width;
    }
    const wantedY = anchorBottom ? y - height : y;
    const nextX = Math.max(margin, Math.min(wantedX, window.innerWidth - width - margin));
    const nextY = Math.max(margin, Math.min(wantedY, window.innerHeight - height - margin));
    setPos((prev) => (prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }));
  }, [x, y, items.length, anchorBottom, anchorRight, flipToLeft]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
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

  // Flyouts open to the left when the menu is in the right half of the screen
  // (the thread menu lives at the far-right panel edge).
  const flyoutLeft = pos.x > window.innerWidth / 2;

  // The trailing slot resolution: radio (when present) > explicit node >
  // custom icon > submenu chevron > external arrow.
  function renderTrailing(item: MenuItem, hasSub: boolean): React.ReactNode {
    if (item.radio) {
      return (
        <span
          className={`${styles.radioDot} ${item.radio.selected ? styles.radioDotSelected : ""}`}
          aria-hidden="true"
        />
      );
    }
    if (item.checkbox) {
      return (
        <span
          className={`${styles.checkboxBox} ${item.checkbox.checked ? styles.checkboxBoxChecked : ""}`}
          aria-hidden="true"
        />
      );
    }
    if (item.trailingNode) return <span className={styles.trailingIcon}>{item.trailingNode}</span>;
    if (item.trailingIcon) return <item.trailingIcon width={20} height={20} className={styles.trailingIcon} />;
    if (hasSub) return <ChevronRightIcon width={20} height={20} className={styles.trailingIcon} />;
    if (item.external) return <ExternalLinkIcon width={16} height={16} className={styles.trailingIcon} />;
    return null;
  }

  function renderLeading(item: MenuItem): React.ReactNode {
    if (item.leadingNode) return <span className={styles.itemIcon}>{item.leadingNode}</span>;
    if (item.icon) return <item.icon width={18} height={18} className={styles.itemIcon} />;
    return null;
  }

  function renderLabel(item: MenuItem) {
    if (!item.sublabel) return <span className={styles.itemLabel}>{item.label}</span>;
    return (
      <span className={styles.itemLabelStack}>
        <strong className={styles.itemLabel}>{item.label}</strong>
        <span className={styles.itemSublabel}>{item.sublabel}</span>
      </span>
    );
  }

  function renderSub(sub: MenuItem) {
    return (
      <button
        key={sub.label}
        type="button"
        role="menuitem"
        disabled={sub.disabled}
        className={`${styles.item} ${sub.sublabel ? styles.itemTall : ""} ${sub.danger ? styles.danger : ""} ${sub.disabled ? styles.disabled : ""}`}
        onClick={() => {
          if (sub.disabled) return;
          sub.onClick?.();
          if (!sub.keepOpen) onClose();
        }}
      >
        {renderLeading(sub)}
        {renderLabel(sub)}
        {renderTrailing(sub, false)}
      </button>
    );
  }

  function renderItem(item: MenuItem, i: number) {
    const hasSub = Boolean(item.submenu && item.submenu.length > 0);
    return (
      <div
        key={item.label}
        className={styles.itemWrap}
        onMouseEnter={() => setOpenSub(hasSub ? i : null)}
        onMouseLeave={() => hasSub && setOpenSub((cur) => (cur === i ? null : cur))}
      >
        {item.separator && <div className={styles.separator} aria-hidden="true" />}
        <button
          type="button"
          role="menuitem"
          disabled={item.disabled}
          className={`${styles.item} ${item.sublabel ? styles.itemTall : ""} ${item.danger ? styles.danger : ""} ${item.disabled ? styles.disabled : ""}`}
          onClick={() => {
            if (item.disabled || hasSub) return;
            item.onClick?.();
            if (!item.keepOpen) onClose();
          }}
        >
          {renderLeading(item)}
          {renderLabel(item)}
          {renderTrailing(item, hasSub)}
        </button>
        {hasSub && openSub === i && (
          <div className={`${styles.flyout} ${flyoutLeft ? styles.flyoutLeft : ""}`} role="menu">
            {item.submenu!.map(renderSub)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={styles.menu}
      style={{ top: pos.y, left: pos.x, ...(minWidth ? { minWidth } : null) }}
      role="menu"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {topSlot && <div className={styles.topSlot}>{topSlot}</div>}
      {items.map(renderItem)}
    </div>
  );
}
