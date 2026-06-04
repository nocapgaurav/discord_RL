/** Presence string ↔ hex color + user-facing label.
 *
 *  Single source of truth for the four Discord presence states. Used by the
 *  Friends → All tab status dots, the UserProfileModal status dot, and the
 *  DM sidebar presence dot tooltips. The hex values match the CSS tokens
 *  (`--status-online` / `--status-idle` / `--status-dnd` / `--status-offline`).
 *
 *  `invisible` is treated as `offline` because that's how it presents to
 *  every viewer except the current user. */

export type PresenceKey = "online" | "idle" | "dnd" | "invisible" | "offline";

export function statusColor(status: string): string {
  switch (status) {
    case "online":   return "#23a55a";
    case "idle":     return "#f0b232";
    case "dnd":      return "#f23f43";
    default:         return "#80848e";
  }
}

/** User-facing label for the presence state — used in tooltips. */
export function statusLabel(status?: string | null): string {
  switch (status) {
    case "online":    return "Online";
    case "idle":      return "Idle";
    case "dnd":       return "Do Not Disturb";
    case "invisible": return "Offline";
    default:          return "Offline";
  }
}

/** Presence → CSS-Module dot class token. Components own the matching
 *  `.dotOnline` / `.dotIdle` / `.dotDnd` / `.dotOffline` rules in their
 *  `.module.css`; this map just picks which one applies. `invisible` and
 *  unknowns fall through to offline (privacy floor). */
export const statusDotClass: Record<string, string> = {
  online: "dotOnline",
  idle: "dotIdle",
  dnd: "dotDnd",
  invisible: "dotOffline",
  offline: "dotOffline",
};

/** Normalize any backend presence string (incl. `streaming`, `invisible`,
 *  unknowns) into one of the four canonical rungs used everywhere else.
 *  Streaming counts as Online; Invisible and anything unrecognized become
 *  Offline (privacy floor — never surface that an invisible user is reachable). */
function normalizePresence(s: string | null | undefined): PresenceKey {
  if (s === "online" || s === "streaming") return "online";
  if (s === "idle") return "idle";
  if (s === "dnd") return "dnd";
  return "offline";
}

/** Aggregate presence for a Group DM — "most available member, bounded by
 *  privacy floors". Returns the highest-availability rung any non-self member
 *  occupies, using precedence `online > idle > dnd > offline`. Caller is
 *  responsible for excluding the current user. */
export function groupPresence(
  memberStatuses: (string | null | undefined)[],
): PresenceKey {
  let best: PresenceKey = "offline";
  for (const raw of memberStatuses) {
    const s = normalizePresence(raw);
    if (s === "online") return "online";
    if (s === "idle" && best === "offline") best = "idle";
    else if (s === "idle" && best === "dnd") best = "idle";
    else if (s === "dnd" && best === "offline") best = "dnd";
  }
  return best;
}
