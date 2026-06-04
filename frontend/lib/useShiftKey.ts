/**
 * Tracks held modifier keys via a single shared window listener (so renders
 * with dozens of subscribers don't each install their own keydown/keyup pair).
 * Exposes two `useSyncExternalStore`-backed hooks off the same listener bus:
 *
 * - `useShiftKey()` — Shift alone. Used by the message hover toolbar to swap
 *   from the default quick-reactions bar to the extended action set (Copy Link
 *   / Mark Unread / Pin / Create Thread / …) — mirrors Discord's "Shift to
 *   reveal" behavior.
 * - `useShiftMetaKey()` — the Shift + Meta chord. Used by Server Settings →
 *   Members to swap the date columns from relative ("13d ago") to absolute
 *   timestamps. The browser maps every platform's Meta key to `event.metaKey`,
 *   so this one check covers ⊞ Win (Windows), ⌘ Cmd (macOS), and Super (Linux).
 */

import { useSyncExternalStore } from "react";

let shiftHeld = false;
let metaHeld = false;
const subscribers = new Set<() => void>();
let installed = false;

function emit(): void {
  for (const fn of subscribers) fn();
}

// Re-read both modifiers from the event on every keydown/keyup; emit only when
// something actually changed so `useShiftKey` subscribers don't re-render when
// only Meta toggles (and vice versa).
function sync(e: KeyboardEvent): void {
  if (e.shiftKey === shiftHeld && e.metaKey === metaHeld) return;
  shiftHeld = e.shiftKey;
  metaHeld = e.metaKey;
  emit();
}

function onBlur(): void {
  // Cmd+Tab / window blur (or the OS swallowing the ⊞ Win keyup) can drop the
  // keyup — reset so a "reveal" view doesn't get stuck on forever.
  if (!shiftHeld && !metaHeld) return;
  shiftHeld = false;
  metaHeld = false;
  emit();
}

function install(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", sync);
  window.addEventListener("keyup", sync);
  window.addEventListener("blur", onBlur);
}

function subscribe(callback: () => void): () => void {
  install();
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

const getShiftSnapshot = (): boolean => shiftHeld;
const getShiftMetaSnapshot = (): boolean => shiftHeld && metaHeld;
// SSR snapshot — no key is ever held on the server.
const getServerSnapshot = (): boolean => false;

export function useShiftKey(): boolean {
  return useSyncExternalStore(subscribe, getShiftSnapshot, getServerSnapshot);
}

export function useShiftMetaKey(): boolean {
  return useSyncExternalStore(subscribe, getShiftMetaSnapshot, getServerSnapshot);
}
