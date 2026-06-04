/**
 * Discord-style default-avatar helpers (the placeholder shown when a user has
 * no uploaded picture — a solid colored circle with the white Discord/Clyde
 * glyph on top, NOT a broken image and NOT initials).
 *
 * The background color is deterministic per user. Discord's web client derives
 * it from the account: legacy accounts use `discriminator % 5`, new-username
 * accounts use `(user_id >> 22) % 6`. Our backend issues small sequential
 * integer ids, so `>> 22` would collapse every user onto one color — we key the
 * color off `user_id % palette.length` instead, preserving the same
 * deterministic-per-user behavior. (Hashing approach adapted from
 * `rl_components/canva/lib/avatarColor.ts`.)
 */

/** Discord's canonical default-avatar background palette (blurple, grey, green, yellow, red). */
export const DEFAULT_AVATAR_COLORS = [
  "#5865F2", // blurple
  "#747F8D", // grey
  "#3BA55C", // green
  "#FAA81A", // yellow
  "#ED4245", // red
] as const;

/**
 * Deterministic default-avatar background color for a user with no uploaded
 * picture. Numeric ids (our backend) map via `id % len`; string seeds (e.g. a
 * username) map via a char-code hash so the same seed always yields the same
 * color.
 */
export function defaultAvatarColor(seed: number | string): string {
  const len = DEFAULT_AVATAR_COLORS.length;
  if (typeof seed === "number") {
    return DEFAULT_AVATAR_COLORS[Math.abs(Math.trunc(seed)) % len];
  }
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return DEFAULT_AVATAR_COLORS[Math.abs(hash) % len];
}
