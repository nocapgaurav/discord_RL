import { useEffect, useRef } from "react";

/**
 * Calls `handler` when the Escape key is pressed (document-level `keydown`),
 * while `enabled` is true. Shared by every dismissible surface (modals, popovers,
 * menus) so the close-on-Escape behaviour never gets re-implemented per component.
 *
 * The latest `handler` is held in a ref, so the listener attaches once per
 * `enabled` toggle instead of on every render — no identity-churn re-binding.
 */
export function useEscapeKey(handler: () => void, enabled = true): void {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handlerRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
