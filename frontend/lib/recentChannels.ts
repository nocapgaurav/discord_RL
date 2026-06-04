/** Client-side nav history for the Quick Switcher's "Previous Channels" section.
 *
 *  Discord's quick switcher seeds its empty state from the channels you've most
 *  recently visited. That history is a client concern (it tracks navigation, not
 *  read-state), so we persist a small most-recent-first ring of channel ids in
 *  localStorage and hand it to `GET /api/quick-switcher` via `recent_channel_ids`.
 *  The backend resolves the ids to rich rows and preserves this order.
 */

const STORAGE_KEY = "rl:recent-channels";
const MAX_ENTRIES = 20;

/** Most-recent-first list of recently visited channel ids. */
export function getRecentChannelIds(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Channel ids are positive integers — drop anything else (corrupt / legacy
    // data) and defensively cap length in case the stored array was tampered with.
    return parsed
      .filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

/** Record a channel visit — moves it to the front, de-duplicates, caps length. */
export function pushRecentChannel(channelId: number): void {
  if (typeof window === "undefined" || !Number.isInteger(channelId) || channelId <= 0) return;
  const next = [channelId, ...getRecentChannelIds().filter((id) => id !== channelId)].slice(
    0,
    MAX_ENTRIES,
  );
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full / disabled — history is best-effort, ignore.
  }
}
