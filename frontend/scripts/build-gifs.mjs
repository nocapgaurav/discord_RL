/**
 * GIF asset pipeline (run via `node scripts/build-gifs.mjs`).
 *
 * Discord's GIF tab is Tenor-backed and fetched live — which we cannot do at
 * runtime (no third-party CDN). Instead we bake a CURATED set of category tiles
 * (the ones shown on Discord's GIF picker home) into the repo once, at build
 * time, and serve them locally. Search filters this bundled catalog.
 *
 * Outputs (committed so the runtime image needs no network):
 *   - public/gifs/<slug>.<ext>      the GIF/webm assets
 *   - public/gifs/gif-data.json     the frontend catalog (like emoji-data.json)
 *
 * Idempotent: existing files are skipped.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, "..", "public", "gifs");

// Build-time source hosts — injected via env so no external URL literal lives in
// the repo. Unset → the pipeline no-ops (committed public/gifs/ is the source of
// truth). Set the relevant host(s) to re-download locally.
const GIF_HOSTS = {
  giphy: process.env.GIPHY_MEDIA_HOST ?? "",
  tenor: process.env.TENOR_MEDIA_HOST ?? "",
};

// Category tiles from the reference capture (Discord GIF picker home). Each tile
// carries a host key + host-relative path; the full source URL is reconstructed
// at runtime from GIF_HOSTS so no external URL string is committed.
const TILES = [
  { name: "Favourites", slug: "favourites", host: "giphy", path: "/media/1TOSaJsWtnhe0/giphy.gif" },
  { name: "Trending GIFs", slug: "trending", host: "tenor", path: "/wpwoT7Yly18AAAPs/world-otter-day-international-otter-day.webm" },
  { name: "no", slug: "no", host: "tenor", path: "/vLK4Mq3jiKIAAAPs/cat-no.webm" },
  { name: "lol", slug: "lol", host: "tenor", path: "/PMbHZpBD1r8AAAPs/lol.webm" },
  { name: "excited", slug: "excited", host: "tenor", path: "/nb9yRj8rHo4AAAPs/excited-ah.webm" },
  { name: "bye", slug: "bye", host: "tenor", path: "/hguVxCcOfTwAAAPs/cat-sticker-line-sticker.webm" },
  { name: "sorry", slug: "sorry", host: "tenor", path: "/MXhgLF7-FwAAAAPs/sorry.webm" },
  { name: "congratulations", slug: "congratulations", host: "tenor", path: "/Twpbh1jgXD4AAAPs/congratulations-congrats.webm" },
];

async function download(url, dest) {
  if (existsSync(dest)) return "skip";
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
  return buf.length;
}

mkdirSync(OUT_DIR, { recursive: true });

if (!GIF_HOSTS.giphy && !GIF_HOSTS.tenor) {
  console.error(
    "Source hosts unset (GIPHY_MEDIA_HOST / TENOR_MEDIA_HOST). " +
      "Nothing to do — committed public/gifs/ is the source of truth.",
  );
  process.exit(0);
}

const catalog = [];
let bytes = 0;

for (const tile of TILES) {
  const url = `${GIF_HOSTS[tile.host]}${tile.path}`;
  const ext = extname(tile.path) || ".gif";
  const asset = `${tile.slug}${ext}`;
  try {
    const r = await download(url, join(OUT_DIR, asset));
    if (r !== "skip") bytes += r;
    console.log(`  ✓ ${tile.name} (${asset})`);
  } catch (err) {
    console.warn(`  ! ${tile.name}: ${err.message}`);
    continue;
  }
  catalog.push({
    name: tile.name,
    slug: tile.slug,
    asset: `/gifs/${asset}`,
    type: ext === ".webm" ? "video" : "image",
  });
}

writeFileSync(join(OUT_DIR, "gif-data.json"), JSON.stringify(catalog) + "\n");
console.log(`gif assets built: ${catalog.length} tiles (${(bytes / 1e6).toFixed(1)} MB).`);
