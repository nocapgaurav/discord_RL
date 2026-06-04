"use client";

import type { RefObject } from "react";

/**
 * TODO: intentional stub.
 *
 * Planned behavior: mirror the document-level density attributes (`data-density`,
 * `data-chat-display`) and the `--message-group-gap` custom property — currently
 * applied to `<html>` by `DensityProvider` — onto a specific element scope
 * referenced by `targetRef`. Useful for portal-rendered surfaces (modals,
 * popovers) that are mounted outside the main `<html>` cascade and therefore
 * miss the global density tokens.
 *
 * Inputs:
 *   - targetRef: RefObject of the element whose density attributes / CSS vars
 *     should be kept in sync with the global ones.
 *
 * Side-effects (when implemented):
 *   - Reads `data-density` / `data-chat-display` / `--message-group-gap` from
 *     `document.documentElement` and writes them onto `targetRef.current`.
 *   - Re-subscribes (MutationObserver) so portal-rendered surfaces update when
 *     the user changes the accessibility setting at runtime.
 *
 * Until implemented this hook is a no-op so callers can wire it now and the
 * behavior turns on once filled in.
 */
export function useDensitySync(targetRef: RefObject<HTMLElement | null>): void {
  void targetRef;
}
