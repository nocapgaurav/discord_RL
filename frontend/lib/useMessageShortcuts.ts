"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Message keyboard shortcuts — the "focused message" layer that powers the
 * Settings → Keybinds "Messages" list (Edit / Delete / Pin / Add Reaction /
 * Reply / Forward / Speak / Copy Text / Mark Unread / Focus text area).
 *
 * Mirrors Discord for the web: shortcuts only act on the *focused* message,
 * which is whichever row the mouse is hovering or the keyboard cursor (↑/↓)
 * has landed on. The single-letter bindings are suppressed while the composer
 * (any text input / textarea / contenteditable) has focus, so typing "e" in
 * the message box never silently edits the last message. The modifier
 * bindings (⌘/Ctrl-C, ⌥/Alt-Enter) and Escape are allowed regardless.
 *
 * MessageItem registers an imperative {@link MessageActions} object per row;
 * this hook resolves the focused row's actions and invokes the right one on
 * keydown. Ownership / permission gating lives inside the registered actions
 * themselves (an unavailable action is simply absent), so this hook stays a
 * thin dispatcher.
 */

/** The set of message-scoped actions a row exposes to the shortcut layer.
 *  Any action the current user can't perform on the row is omitted (e.g.
 *  `edit` is absent on others' messages, `pin` when lacking the permission)
 *  so the dispatcher can no-op cleanly without re-deriving permissions. */
export interface MessageActions {
  edit?: () => void;
  remove?: () => void; // Delete — `delete` is a reserved word.
  pin?: () => void;
  react?: () => void; // Opens the emoji picker for this row.
  reply?: () => void;
  forward?: () => void;
  speak?: () => void;
  copyText?: () => void;
  markUnread?: () => void;
}

type Registry = Map<number, MessageActions>;

/** True when focus is in a place where typing a letter is expected, so the
 *  single-letter shortcuts must yield to text entry. */
function isTextEntryFocused(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  return false;
}

/** True when a modal dialog is open (e.g. the delete-confirm). While one is up,
 *  message shortcuts must NOT act on the row behind it — the modal owns the
 *  keyboard (its own Escape closes it, its buttons take Enter). */
function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

export interface MessageShortcutsApi {
  /** The currently-focused message id (hover or keyboard cursor), or null.
   *  Drives shortcut dispatch + the hover action bar. */
  focusedId: number | null;
  /** The message id focused via the ↑/↓ keyboard cursor specifically. Drives
   *  the bright-blue focus box, which Discord shows ONLY for keyboard nav —
   *  plain mouse hover gets the background tint + toolbar but no blue box. */
  keyboardFocusedId: number | null;
  /** Focus a row via hover (hover-enter). Does NOT arm the blue box. */
  focus: (id: number) => void;
  /** Clear hover focus when it matches `id` (hover-leave); no-op otherwise so a
   *  newly-hovered row that already grabbed focus isn't wiped by the old
   *  row's leave event. A keyboard-focused row keeps its box on hover-out. */
  blur: (id: number) => void;
  /** Register/replace a row's action set. Returns an unregister cleanup. */
  register: (id: number, actions: MessageActions) => () => void;
}

/**
 * Owns the focused-message state, the per-row action registry, ↑/↓ keyboard
 * navigation, and the global key→action dispatch for one MessageList.
 *
 * @param orderedIds message ids in display order (oldest→newest) — drives
 *        ↑/↓ navigation and the ESC "focus text area" reset target.
 * @param onFocusComposer called on ESC to return the cursor to the composer.
 */
export function useMessageShortcuts(
  orderedIds: number[],
  onFocusComposer?: () => void,
): MessageShortcutsApi {
  const [focusedId, setFocusedId] = useState<number | null>(null);
  // Separate from `focusedId`: the blue box is keyboard-only, so hovering a
  // different row clears it but doesn't re-arm it.
  const [keyboardFocusedId, setKeyboardFocusedId] = useState<number | null>(null);
  const registryRef = useRef<Registry>(new Map());
  // Hold the latest ordered ids + focused id in refs so the single global
  // keydown listener (installed once) always reads current values without
  // re-binding on every message arrival.
  const orderedRef = useRef(orderedIds);
  const focusedRef = useRef<number | null>(focusedId);
  const onFocusComposerRef = useRef(onFocusComposer);
  orderedRef.current = orderedIds;
  focusedRef.current = focusedId;
  onFocusComposerRef.current = onFocusComposer;

  // Hover focuses for shortcuts/toolbar but clears the keyboard blue box —
  // moving the mouse off the keyboard-cursor row drops its highlight, matching
  // Discord (the box only follows ↑/↓, not the pointer).
  const focus = useCallback((id: number) => {
    setFocusedId(id);
    setKeyboardFocusedId((curr) => (curr === id ? curr : null));
  }, []);
  const blur = useCallback((id: number) => {
    setFocusedId((curr) => (curr === id ? null : curr));
  }, []);

  const register = useCallback((id: number, actions: MessageActions) => {
    registryRef.current.set(id, actions);
    return () => {
      registryRef.current.delete(id);
      // If the row that unmounted was focused, drop focus so a stale id can't
      // linger after a delete / channel switch.
      setFocusedId((curr) => (curr === id ? null : curr));
      setKeyboardFocusedId((curr) => (curr === id ? null : curr));
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // A modal owns the keyboard while it's open — don't act on the row behind
      // it (the modal has its own Escape/Enter handlers).
      if (isModalOpen()) return;
      const ids = orderedRef.current;
      const focused = focusedRef.current;
      const textEntry = isTextEntryFocused();

      // ↑/↓ move the keyboard cursor through the list — but only when the
      // composer is NOT focused (otherwise arrows move the text caret) and the
      // event isn't a modifier combo. With nothing focused yet, ↑ grabs the
      // last (newest) row and ↓ the first, matching Discord's entry behaviour.
      if (!textEntry && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          if (ids.length === 0) return;
          const dir = e.key === "ArrowDown" ? 1 : -1;
          let next: number;
          if (focused == null) {
            next = e.key === "ArrowUp" ? ids[ids.length - 1] : ids[0];
          } else {
            const idx = ids.indexOf(focused);
            if (idx < 0) {
              next = e.key === "ArrowUp" ? ids[ids.length - 1] : ids[0];
            } else {
              const clamped = Math.min(Math.max(idx + dir, 0), ids.length - 1);
              next = ids[clamped];
            }
          }
          e.preventDefault();
          setFocusedId(next);
          setKeyboardFocusedId(next); // arms the blue keyboard-focus box
          document.getElementById(`msg-${next}`)?.scrollIntoView({ block: "nearest" });
          return;
        }
      }

      // ESC → focus the text area. Works whether or not a message is focused
      // (it's the universal "get back to typing" escape hatch). Skip when a
      // text entry is already focused so we don't fight modal/menu Escape
      // handlers — those have their own useEscapeKey listeners.
      if (e.key === "Escape" && !textEntry) {
        if (focused != null) setFocusedId(null);
        setKeyboardFocusedId(null);
        onFocusComposerRef.current?.();
        return;
      }

      if (focused == null) return;
      const actions = registryRef.current.get(focused);
      if (!actions) return;

      // Copy Text — ⌘C / Ctrl+C. Only hijack the shortcut when the user has
      // NOT selected text themselves (a manual selection should copy normally)
      // and isn't typing in the composer.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        const hasSelection = (window.getSelection()?.toString() ?? "").length > 0;
        if (!hasSelection && !textEntry && actions.copyText) {
          e.preventDefault();
          actions.copyText();
        }
        return;
      }

      // Mark Unread — ⌥/Alt + Enter.
      if (e.altKey && e.key === "Enter") {
        if (actions.markUnread) {
          e.preventDefault();
          actions.markUnread();
        }
        return;
      }

      // Single-letter bindings — suppressed while typing, and only when no
      // modifier is held (so ⌘E / browser combos pass through).
      if (textEntry || e.metaKey || e.ctrlKey || e.altKey) return;

      let handler: (() => void) | undefined;
      switch (e.key.toLowerCase()) {
        case "e": handler = actions.edit; break;
        case "p": handler = actions.pin; break;
        case "r": handler = actions.reply; break;
        case "f": handler = actions.forward; break;
        case "s": handler = actions.speak; break;
        case "+": handler = actions.react; break;
        default: break;
      }
      // Delete Message — Backspace (Discord uses the ⌫ glyph).
      if (e.key === "Backspace") handler = actions.remove;
      // "+" can arrive as "=" + Shift on many layouts; accept either as Add Reaction.
      if (e.key === "+" || (e.key === "=" && e.shiftKey)) handler = actions.react;

      if (handler) {
        e.preventDefault();
        handler();
      }
    }

    // Any pointer press dismisses the blue keyboard-focus box — Discord drops
    // the keyboard cursor the moment you click anywhere. Hover focus is left
    // untouched (mouseenter/leave own it); clicking on a row re-tints it via
    // hover but without re-arming the box.
    function onPointerDown() {
      setKeyboardFocusedId((curr) => (curr === null ? curr : null));
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return { focusedId, keyboardFocusedId, focus, blur, register };
}
