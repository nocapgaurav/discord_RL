#!/usr/bin/env node
/**
 * Asset downloader for third-party static files referenced by the app.
 *
 * Source of truth: `frontend/scripts/assets.json`. Each entry has:
 *   - `dest`   (required): path relative to `frontend/` — must live under
 *                          `public/` so Next.js serves it.
 *   - `url`    (optional): remote source to pull from. If null/missing, the
 *                          file is treated as locally-supplied (the entry
 *                          exists for traceability only).
 *   - `sha256` (optional): hex digest verified after download.
 *   - `notes`  (optional): human-readable description.
 *
 * Behavior:
 *   - File exists, no --force → skipped (and sha256 verified if provided).
 *   - File missing + url present → downloaded.
 *   - File missing + no url → reported as an error (we have no way to fetch).
 *   - --force → re-download every entry that has a url.
 *
 * Idempotent. Safe to re-run. Exits non-zero if any download or hash check
 * fails so CI can gate on it.
 *
 * Usage:
 *   pnpm assets             # download missing
 *   pnpm assets -- --force  # re-download everything that has a url
 *   pnpm assets -- --check  # verify hashes only, never download
 */

import { readFile, mkdir, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = resolve(SCRIPT_DIR, "..");
const MANIFEST_PATH = join(SCRIPT_DIR, "assets.json");

const argv = process.argv.slice(2);
const FORCE = argv.includes("--force");
const CHECK_ONLY = argv.includes("--check");

async function fileExists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function sha256OfFile(path) {
  const buf = await readFile(path);
  return createHash("sha256").update(buf).digest("hex");
}

async function fetchBytes(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return Buffer.from(await res.arrayBuffer());
}

function fmt(kind, dest, msg = "") {
  const tag = {
    download: "↓",
    skip: "·",
    ok: "✓",
    miss: "✗",
    fail: "✗",
    warn: "!",
  }[kind];
  return `${tag} ${dest}${msg ? `  ${msg}` : ""}`;
}

async function processEntry(entry) {
  if (!entry.dest) throw new Error("entry missing `dest`");
  const absDest = resolve(FRONTEND_ROOT, entry.dest);
  const publicRoot = resolve(FRONTEND_ROOT, "public");
  const relToPublic = relative(publicRoot, absDest);
  if (relToPublic === "" || relToPublic.startsWith("..") || isAbsolute(relToPublic)) {
    throw new Error(`dest must live under public/: ${entry.dest}`);
  }

  const exists = await fileExists(absDest);

  // --check: verify sha256 (or no-op for entries without one); never download.
  if (CHECK_ONLY) {
    if (!exists) {
      console.warn(fmt("miss", entry.dest, "missing on disk"));
      return { status: "missing" };
    }
    if (entry.sha256) {
      const got = await sha256OfFile(absDest);
      if (got !== entry.sha256) {
        console.error(
          fmt("fail", entry.dest, `sha256 mismatch (got ${got})`),
        );
        return { status: "mismatch" };
      }
    }
    console.log(fmt("ok", entry.dest));
    return { status: "ok" };
  }

  if (exists && !FORCE) {
    if (entry.sha256) {
      const got = await sha256OfFile(absDest);
      if (got !== entry.sha256) {
        console.warn(
          fmt(
            "warn",
            entry.dest,
            `sha256 drift (got ${got}); re-run with --force to refresh`,
          ),
        );
        return { status: "drift" };
      }
    }
    console.log(fmt("skip", entry.dest));
    return { status: "skipped" };
  }

  if (!entry.url) {
    console.error(
      fmt("miss", entry.dest, "missing locally and no source url in manifest"),
    );
    return { status: "missing" };
  }

  try {
    console.log(fmt("download", entry.dest, `← ${entry.url}`));
    const bytes = await fetchBytes(entry.url);
    if (entry.sha256) {
      const got = createHash("sha256").update(bytes).digest("hex");
      if (got !== entry.sha256) {
        throw new Error(
          `sha256 mismatch: expected ${entry.sha256}, got ${got}`,
        );
      }
    }
    await mkdir(dirname(absDest), { recursive: true });
    await writeFile(absDest, bytes);
    return { status: "downloaded" };
  } catch (err) {
    console.error(fmt("fail", entry.dest, err.message));
    return { status: "failed" };
  }
}

async function main() {
  const manifestRaw = await readFile(MANIFEST_PATH, "utf8");
  const manifest = JSON.parse(manifestRaw);
  if (!Array.isArray(manifest.assets)) {
    throw new Error("assets.json: top-level `assets` must be an array");
  }

  const counts = {
    downloaded: 0,
    skipped: 0,
    ok: 0,
    drift: 0,
    missing: 0,
    failed: 0,
    mismatch: 0,
  };
  for (const entry of manifest.assets) {
    const { status } = await processEntry(entry);
    counts[status] = (counts[status] ?? 0) + 1;
  }

  const summary = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${k}`)
    .join(", ");
  console.log(`\n${summary || "no entries"}`);

  const exitNonZero = counts.failed + counts.missing + counts.mismatch > 0;
  process.exit(exitNonZero ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
