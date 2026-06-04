"use client";

import { useEffect, type RefObject } from "react";

/**
 * Refocuses the composer textarea when a `discord:focus-composer` window event
 * fires. The message list dispatches that event for the "Focus text area"
 * shortcut (ESC while a message is keyboard-focused), so the cursor returns to
 * the composer without the list holding a ref into this sibling component.
 *
 * Single responsibility — only the focus listener lives here.
 */
export function useComposerFocus(textRef: RefObject<HTMLTextAreaElement | null>): void {
  useEffect(() => {
    const onFocusComposer = () => textRef.current?.focus();
    window.addEventListener("discord:focus-composer", onFocusComposer);
    return () => window.removeEventListener("discord:focus-composer", onFocusComposer);
  }, [textRef]);
}
