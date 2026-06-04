/**
 * Single source of truth for every per-guild perk that ramps with the server
 * **boost level** (0 → 3). Used by Emoji / Stickers / Soundboard slot counters,
 * voice bitrate caps, attachment upload limits, etc.
 *
 * If a tier value changes (Discord retunes the ladder, or we customize for the
 * clone), edit it ONCE here — every consumer reads through these helpers.
 *
 * Source (verified May 2026):
 *   - Discord Server Boosting FAQ (support article 360028038352)
 *   - "Discord Server Boosts Explained" (digitalcitizen.life)
 */

export interface BoostTier {
  /** Discord boost level (0 = unboosted). */
  readonly level: 0 | 1 | 2 | 3;
  /** Number of paid boosts required to reach this tier. */
  readonly boostsRequired: number;
  /** Custom-emoji upload slot budget. */
  readonly emojiSlots: number;
  /** Sticker upload slot budget. */
  readonly stickerSlots: number;
  /** Soundboard sound slot budget. */
  readonly soundboardSlots: number;
  /** Voice-channel bitrate ceiling, in kbps. */
  readonly audioBitrateKbps: number;
  /** Max attachment size every member can upload, in MB. */
  readonly uploadLimitMb: number;
}

export const BOOST_TIERS: ReadonlyArray<BoostTier> = [
  { level: 0, boostsRequired: 0,  emojiSlots: 50,  stickerSlots: 5,  soundboardSlots: 8,  audioBitrateKbps: 96,  uploadLimitMb: 8 },
  { level: 1, boostsRequired: 2,  emojiSlots: 100, stickerSlots: 15, soundboardSlots: 24, audioBitrateKbps: 128, uploadLimitMb: 50 },
  { level: 2, boostsRequired: 7,  emojiSlots: 150, stickerSlots: 30, soundboardSlots: 36, audioBitrateKbps: 256, uploadLimitMb: 100 },
  { level: 3, boostsRequired: 14, emojiSlots: 250, stickerSlots: 60, soundboardSlots: 48, audioBitrateKbps: 384, uploadLimitMb: 500 },
];

const FALLBACK: BoostTier = BOOST_TIERS[0];

/** Returns the boost-tier descriptor for a guild's boost level. Unknown levels
 *  fall back to tier 0 so the UI never crashes on malformed data. */
export function tierForBoostLevel(level: number | null | undefined): BoostTier {
  if (level == null) return FALLBACK;
  return BOOST_TIERS[level] ?? FALLBACK;
}

/* ── Thin attribute accessors (preferred at call sites for readability) ── */
export const emojiSlotsForBoostLevel = (level: number | null | undefined): number =>
  tierForBoostLevel(level).emojiSlots;

export const stickerSlotsForBoostLevel = (level: number | null | undefined): number =>
  tierForBoostLevel(level).stickerSlots;

export const soundboardSlotsForBoostLevel = (level: number | null | undefined): number =>
  tierForBoostLevel(level).soundboardSlots;

export const audioBitrateKbpsForBoostLevel = (level: number | null | undefined): number =>
  tierForBoostLevel(level).audioBitrateKbps;

export const uploadLimitMbForBoostLevel = (level: number | null | undefined): number =>
  tierForBoostLevel(level).uploadLimitMb;
