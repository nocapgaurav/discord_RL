/**
 * Discord-style server-icon helpers (the fallback shown when a guild has no
 * uploaded icon). Mirrors Discord's `computeNameAcronym` + the dynamic
 * font-size it applies so longer acronyms shrink to fit the same icon box.
 */

/**
 * First character of every word in the server name, with the `'s ` possessive
 * collapsed. **Case is preserved** (matches Discord), so:
 *   "Test Server a 55" → "TSa5"
 *   "a b c 3 4 5 f d"  → "abc345fd"
 *   "Hydra's server"   → "Hs"
 */
export function serverAcronym(name: string): string {
  return name
    .replace(/'s /g, " ")
    .replace(/\w+/g, (word) => word[0])
    .replace(/\s/g, "");
}

/**
 * Font size (px) for an acronym of `length` characters so it fits the 48px
 * server-icon box. Shrinks as the acronym grows (8 chars → 10px, matching
 * Discord), clamped to a readable 8–18px range.
 */
export function acronymFontSize(length: number): number {
  if (length <= 0) return 18;
  return Math.max(8, Math.min(18, Math.floor(80 / length)));
}
