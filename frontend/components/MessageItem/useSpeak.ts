"use client";

import { useCallback } from "react";

/**
 * Returns a `speak()` callback that reads the given message text aloud via the
 * browser SpeechSynthesis API (no backend). No-op when there's no text or the
 * API is unavailable. Powers the "Speak Message" action (S shortcut + menu).
 */
export function useSpeak(content: string | null | undefined): () => void {
  return useCallback(() => {
    if (!content || typeof window === "undefined" || !window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(content);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [content]);
}
