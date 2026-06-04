/**
 * Shared "jump to a message" behaviour.
 *
 * The channel-feed row renders `id="msg-<message_id>"`, so any surface can scroll
 * to it: reply-chain jumps (MessageItem), the pinned-messages popover, and the
 * Mod View → Server Activity drill-down's Jump button. The flash class + colour
 * live in `globals.css` (`.message-jump-flash` / `--message-jump-flash`) so every
 * caller highlights the row identically.
 *
 * Dispatches a `discord:jumped-to-message` window event so MessageList can raise
 * the "Viewing Older Messages" pill once the scroll settles.
 */

const FLASH_CLASS = "message-jump-flash";
const FLASH_MS = 1600;

// Per-row flash timer, so re-jumping the same row within FLASH_MS cancels the
// stale timeout instead of letting it strip the class mid-second-flash.
const flashTimers = new WeakMap<HTMLElement, number>();

/**
 * Scroll the message row into view (centred) and pulse the highlight.
 * Returns `true` if the row was found in the DOM, `false` otherwise — callers
 * loading a channel "around" a target can use this to retry once messages render.
 */
export function jumpToMessage(messageId: number): boolean {
  const el = document.getElementById(`msg-${messageId}`);
  if (!el) {
    // Still notify listeners so consumers can react (e.g. retry after load).
    window.dispatchEvent(
      new CustomEvent("discord:jumped-to-message", { detail: { messageId, found: false } }),
    );
    return false;
  }
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  // Restart the animation if the row is re-jumped while still highlighted.
  el.classList.remove(FLASH_CLASS);
  void el.offsetWidth;
  const previousTimer = flashTimers.get(el);
  if (previousTimer !== undefined) {
    window.clearTimeout(previousTimer);
  }
  el.classList.add(FLASH_CLASS);
  const timer = window.setTimeout(() => {
    el.classList.remove(FLASH_CLASS);
    flashTimers.delete(el);
  }, FLASH_MS);
  flashTimers.set(el, timer);
  window.dispatchEvent(
    new CustomEvent("discord:jumped-to-message", { detail: { messageId, found: true } }),
  );
  return true;
}
