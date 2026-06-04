/**
 * Cross-navigation "jump to message" hand-off.
 *
 * When the user clicks a message notification in the inbox, we navigate to the
 * channel and then want MessageList to scroll to + highlight that message,
 * keeping the channel unread (with the NEW divider) until they reach the
 * bottom. A `window` CustomEvent can't carry this reliably across a route push
 * — the destination MessageList hasn't mounted yet when the event fires, so it
 * misses it. This module-level store survives the navigation: the caller sets
 * the target before `router.push`, and the freshly-mounted MessageList reads
 * and consumes it on mount.
 *
 * Same-channel jumps (pin popover, search results) still use the live
 * `discord:jumped-to-message` window event — the target MessageList is already
 * mounted, so there's no timing gap to bridge.
 */

export interface PendingJump {
  channelId: number;
  messageId: number;
}

let pending: PendingJump | null = null;

/** Record a jump target to consume after the next navigation. */
export function setPendingJump(jump: PendingJump): void {
  pending = jump;
}

/**
 * Read and clear the pending jump for `channelId`. Returns the message id if a
 * jump was queued for this channel, else null. Consuming clears the store so a
 * later channel switch doesn't re-trigger it.
 */
export function consumePendingJump(channelId: number): number | null {
  if (pending && pending.channelId === channelId) {
    const messageId = pending.messageId;
    pending = null;
    return messageId;
  }
  return null;
}

/** Non-consuming check: is a jump queued for `channelId`? */
export function hasPendingJump(channelId: number): boolean {
  return pending?.channelId === channelId;
}
