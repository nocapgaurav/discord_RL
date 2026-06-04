/**
 * Emoji asset pipeline (run via `pnpm assets`).
 *
 * Sources (build-time only, no runtime CDN):
 *   - @discordapp/twemoji  → the open-source Twemoji SVG set (what Discord renders
 *                             for Unicode emoji). Codepoint-named files.
 *   - unicode-emoji-json   → grouped emoji metadata (char, name, slug, category).
 *
 * Outputs (committed to the repo so the runtime image needs no network):
 *   - public/emoji/svg/<codepoint>.svg   the SVG glyphs actually referenced
 *   - public/emoji/emoji-data.json       categorized picker dataset
 *
 * Idempotent: safe to re-run. Mirrors the convention in CLAUDE.md (assets land
 * in public/ via the downloader, referenced by local path).
 */
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const frontend = join(here, "..");

const twemojiPkg = dirname(require.resolve("@discordapp/twemoji/package.json"));
const SVG_SRC = join(twemojiPkg, "dist", "svg");
const byGroup = require("unicode-emoji-json/data-by-group.json");
const { convert } = require("@discordapp/twemoji");

const OUT_DIR = join(frontend, "public", "emoji");
const OUT_SVG = join(OUT_DIR, "svg");

if (!existsSync(SVG_SRC)) {
  console.error(`Twemoji svg dir not found at ${SVG_SRC}. Run \`pnpm install\` first.`);
  process.exit(1);
}

// Resolve the Twemoji filename for an emoji char. Twemoji strips a trailing
// variation selector (fe0f) for some glyphs, so try both forms.
function codeFor(char) {
  const full = convert.toCodePoint(char);
  if (existsSync(join(SVG_SRC, `${full}.svg`))) return full;
  const stripped = convert.toCodePoint(char.replace(/️/g, ""));
  if (existsSync(join(SVG_SRC, `${stripped}.svg`))) return stripped;
  return null;
}

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_SVG, { recursive: true });

const categories = [];
const copied = new Set();
let total = 0;
let missing = 0;

for (const group of byGroup) {
  const emojis = [];
  for (const e of group.emojis) {
    const code = codeFor(e.emoji);
    if (!code) {
      missing += 1;
      continue;
    }
    if (!copied.has(code)) {
      cpSync(join(SVG_SRC, `${code}.svg`), join(OUT_SVG, `${code}.svg`));
      copied.add(code);
    }
    emojis.push({ char: e.emoji, code, name: e.name, slug: e.slug });
    total += 1;
  }
  if (emojis.length > 0) categories.push({ name: group.name, slug: group.slug, emojis });
}

writeFileSync(join(OUT_DIR, "emoji-data.json"), JSON.stringify(categories) + "\n");

console.log(
  `emoji assets built: ${total} emojis across ${categories.length} categories, ` +
    `${copied.size} svg files copied (${missing} skipped — no Twemoji glyph).`,
);
