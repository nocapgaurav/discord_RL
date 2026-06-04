"use client";

const KEY = "rl_recent_emoji";
const CAP = 18;

/** Read the "Frequently Used" emoji list (most-recent first). */
export function getRecentEmoji(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** Record an emoji as used — moves it to the front, capped at CAP entries. */
export function pushRecentEmoji(char: string): void {
  if (typeof window === "undefined") return;
  try {
    const next = [char, ...getRecentEmoji().filter((c) => c !== char)].slice(0, CAP);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — non-fatal */
  }
}
