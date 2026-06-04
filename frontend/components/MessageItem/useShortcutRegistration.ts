"use client";

import { useEffect, useRef } from "react";
import type { MessageActions } from "@/lib/useMessageShortcuts";

/**
 * Registers a message row's keyboard-shortcut actions with the list-level
 * shortcut layer, once per message id.
 *
 * The caller rebuilds `actions` every render from live closures (gated exactly
 * like the context menu: edit own-only, delete own-or-manage, pin needs the
 * perm, copy/speak need text). We keep the latest map in a ref and register a
 * thin proxy that always exposes every slot, each no-opping when the live ref
 * lacks that capability right now. Resolving presence at call time — not at
 * registration time — means the registration runs once and never goes stale
 * when a capability (canPin / canManageMessages / content) flips after mount.
 */
export function useShortcutRegistration(
  messageId: number,
  actions: MessageActions,
  registerShortcuts?: (id: number, actions: MessageActions) => () => void,
): void {
  const actionsRef = useRef<MessageActions>(actions);
  actionsRef.current = actions;

  useEffect(() => {
    if (!registerShortcuts) return;
    const proxy: MessageActions = {
      reply: () => actionsRef.current.reply?.(),
      forward: () => actionsRef.current.forward?.(),
      react: () => actionsRef.current.react?.(),
      markUnread: () => actionsRef.current.markUnread?.(),
      edit: () => actionsRef.current.edit?.(),
      remove: () => actionsRef.current.remove?.(),
      pin: () => actionsRef.current.pin?.(),
      copyText: () => actionsRef.current.copyText?.(),
      speak: () => actionsRef.current.speak?.(),
    };
    return registerShortcuts(messageId, proxy);
  }, [registerShortcuts, messageId]);
}
