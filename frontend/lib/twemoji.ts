/** Twemoji codepoint helpers — map a unicode emoji to its local SVG path. */

/** Standard Twemoji surrogate-pair → codepoint conversion (e.g. "😀" → "1f600"). */
export function toCodePoint(unicodeSurrogates: string, sep = "-"): string {
  const out: string[] = [];
  let prev = 0;
  let i = 0;
  while (i < unicodeSurrogates.length) {
    const c = unicodeSurrogates.charCodeAt(i++);
    if (prev) {
      out.push((0x10000 + ((prev - 0xd800) << 10) + (c - 0xdc00)).toString(16));
      prev = 0;
    } else if (c >= 0xd800 && c <= 0xdbff) {
      prev = c;
    } else {
      out.push(c.toString(16));
    }
  }
  return out.join(sep);
}

// Twemoji omits the fe0f variation selector from filenames unless the sequence
// is a ZWJ sequence (which keeps it). Match that so paths resolve to real files.
function normalize(char: string): string {
  return char.indexOf("‍") < 0 ? char.replace(/️/g, "") : char;
}

/** Local SVG path for a unicode emoji char, or null if it has no glyph. */
export function twemojiUrl(char: string): string {
  return `/emoji/svg/${toCodePoint(normalize(char))}.svg`;
}

/**
 * Inverse of {@link twemojiUrl}: recover the unicode emoji char from a Twemoji
 * codepoint SVG path (e.g. "/emoji/svg/1f525.svg" → "🔥", "1f1ee-1f1f3.svg" →
 * "🇮🇳"). Returns null for paths that aren't codepoint SVGs (genuinely custom
 * uploaded emoji), so callers can fall back to a `:name:` shortcode.
 */
export function charFromTwemojiUrl(url: string): string | null {
  const m = url.match(/\/([0-9a-f]+(?:-[0-9a-f]+)*)\.svg$/i);
  if (!m) return null;
  try {
    return m[1]
      .split("-")
      .map((cp) => String.fromCodePoint(parseInt(cp, 16)))
      .join("");
  } catch {
    return null;
  }
}

// Matches emoji codepoints in text so markdown can swap them for Twemoji images.
// Covers the main emoji blocks + ZWJ/variation/keycap joiners.
export const EMOJI_REGEX =
  /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})(?:‍(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})|[️⃣\u{1f3fb}-\u{1f3ff}])*/gu;
