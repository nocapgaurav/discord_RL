"use client";

/**
 * Persisted "last opened" Friends tab.
 *
 * The Friends view (Online / All / Pending / Add Friend) remembers which tab
 * the user last had open so that navigating to Friends — or being routed there
 * after closing the active DM — restores that tab instead of resetting to the
 * default. Mirrors the per-key localStorage convention used by `recentEmoji.ts`
 * / `recentChannels.ts`.
 */

/** The selectable Friends tabs. Single source of truth shared with FriendsView. */
export type FriendsTab = "online" | "all" | "pending" | "addFriend";

const KEY = "rl:last-friends-tab";
const VALID: ReadonlySet<FriendsTab> = new Set<FriendsTab>([
  "online",
  "all",
  "pending",
  "addFriend",
]);
/** Discord opens Friends on "Online" by default. */
export const DEFAULT_FRIENDS_TAB: FriendsTab = "online";

function isFriendsTab(value: string | null): value is FriendsTab {
  return value !== null && VALID.has(value as FriendsTab);
}

/** Read the last opened Friends tab, or the default when none/invalid. */
export function getLastFriendsTab(): FriendsTab {
  if (typeof window === "undefined") return DEFAULT_FRIENDS_TAB;
  try {
    const raw = window.localStorage.getItem(KEY);
    return isFriendsTab(raw) ? raw : DEFAULT_FRIENDS_TAB;
  } catch {
    return DEFAULT_FRIENDS_TAB;
  }
}

/** Remember the Friends tab the user just switched to. */
export function setLastFriendsTab(tab: FriendsTab): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, tab);
  } catch {
    /* storage unavailable — non-fatal */
  }
}
