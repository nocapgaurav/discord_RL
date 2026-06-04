/**
 * Sticker asset pipeline (run via `node scripts/build-stickers.mjs`).
 *
 * Source (build-time only, no runtime CDN): Discord's public default
 * sticker-pack catalog + the sticker assets it references. The source hosts are
 * injected via env vars (DISCORD_API_BASE / DISCORD_STICKER_HOST /
 * DISCORD_MEDIA_HOST) so no external URL literal lives in the repo — set them
 * when re-running locally; unset, the script is a no-op.
 *   - <DISCORD_API_BASE>/sticker-packs               pack + sticker metadata
 *   - <DISCORD_MEDIA_HOST>/stickers/<id>.png         APNG sticker (format_type 2)
 *   - <DISCORD_STICKER_HOST>/stickers/<id>.json      Lottie sticker (format_type 3)
 *
 * Outputs (committed to the repo so the runtime image needs no network):
 *   - public/stickers/<id>.png | <id>.json           the sticker assets
 *   - public/stickers/sticker-packs.json             catalog the backend seeds from
 *
 * We download a CURATED subset of packs (all 14 packs ≈ 200 MB; the curated
 * set keeps the repo light). Expand CURATED_PACKS to bring in more.
 * Idempotent: existing files are skipped.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, "..", "public", "stickers");

// Build-time source hosts — injected via env so no external URL literal lives in
// the repo. Unset → the pipeline no-ops (committed public/stickers/ is the source
// of truth). Set all three to re-download locally.
const API_BASE = process.env.DISCORD_API_BASE ?? "";
const STICKER_HOST = process.env.DISCORD_STICKER_HOST ?? "";
const MEDIA_HOST = process.env.DISCORD_MEDIA_HOST ?? "";

// Curated by pack name (incl. "Mallow The Rascal" from the reference capture).
const CURATED_PACKS = new Set([
  "Mallow The Rascal",
  "Wumpus Beyond",
  "Doggo Replies",
  "Smug Shiba",
  "Chaos Cat",
]);

const FORMAT = { 1: "png", 2: "png", 3: "json", 4: "gif" }; // format_type → file ext
const FORMAT_NAME = { 1: "png", 2: "apng", 3: "lottie", 4: "gif" };

function assetUrl(id, formatType) {
  // Lottie is served from the sticker host; raster formats from the media CDN.
  return formatType === 3
    ? `${STICKER_HOST}/stickers/${id}.json`
    : `${MEDIA_HOST}/stickers/${id}.${FORMAT[formatType]}`;
}

async function download(url, dest) {
  if (existsSync(dest)) return "skip";
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
  return buf.length;
}

mkdirSync(OUT_DIR, { recursive: true });

if (!API_BASE || !STICKER_HOST || !MEDIA_HOST) {
  console.error(
    "Source hosts unset (DISCORD_API_BASE / DISCORD_STICKER_HOST / DISCORD_MEDIA_HOST). " +
      "Nothing to do — committed public/stickers/ is the source of truth.",
  );
  process.exit(0);
}

console.log("fetching /sticker-packs …");
const res = await fetch(`${API_BASE}/sticker-packs`);
if (!res.ok) {
  console.error(`sticker-packs fetch failed: ${res.status}`);
  process.exit(1);
}
const { sticker_packs: packs } = await res.json();

const catalog = [];
let downloaded = 0;
let bytes = 0;

for (const pack of packs) {
  if (!CURATED_PACKS.has(pack.name)) continue;
  const stickers = [];
  for (const s of pack.stickers) {
    const ext = FORMAT[s.format_type];
    if (!ext) continue;
    const dest = join(OUT_DIR, `${s.id}.${ext}`);
    try {
      const r = await download(assetUrl(s.id, s.format_type), dest);
      if (r !== "skip") {
        downloaded += 1;
        bytes += r;
      }
    } catch (err) {
      console.warn(`  ! ${s.name} (${s.id}): ${err.message}`);
      continue;
    }
    stickers.push({
      id: s.id,
      name: s.name,
      tags: s.tags ?? "",
      description: s.description ?? "",
      format_type: s.format_type,
      format: FORMAT_NAME[s.format_type],
      asset: `/stickers/${s.id}.${ext}`,
    });
  }
  catalog.push({
    id: pack.id,
    name: pack.name,
    description: pack.description ?? "",
    cover_sticker_id: pack.cover_sticker_id ?? stickers[0]?.id ?? null,
    stickers,
  });
  console.log(`  ✓ ${pack.name}: ${stickers.length} stickers`);
}

writeFileSync(join(OUT_DIR, "sticker-packs.json"), JSON.stringify(catalog) + "\n");

console.log(
  `sticker assets built: ${catalog.length} packs, ` +
    `${downloaded} new files (${(bytes / 1e6).toFixed(1)} MB).`,
);
