"use client";

import { useEffect } from "react";

/**
 * Suppresses the browser's native right-click context menu app-wide — Discord
 * never lets the OS/browser menu (Look Up, Copy Link, Inspect, Speech, …) open
 * over its chrome. Our own custom menus (channel / DM / server-area / message)
 * each call `preventDefault()` and render their popup on `onContextMenu`; this
 * global listener is a backstop for every *other* surface where we don't have a
 * custom menu, so a right-click there does nothing instead of showing the
 * native menu.
 *
 * Text-entry fields are exempt — the composer, search box, and any
 * `contenteditable` keep the native menu so copy / paste / spellcheck stay
 * available (matches the one place Discord allows it).
 */
export function SuppressNativeContextMenu() {
  useEffect(() => {
    function onContextMenu(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, [contenteditable=""], [contenteditable="true"]',
        )
      ) {
        return; // let the native menu open over editable text
      }
      e.preventDefault();
    }
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return null;
}
