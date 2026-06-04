# frontend/scripts/

## Asset pipeline (`pnpm assets`)

Per CLAUDE.md §5, third-party static assets (videos, raster images, brand SVGs)
must be tracked in `assets.json` rather than reach-out to a remote CDN at
runtime. The downloader is idempotent and safe to re-run.

### Files

- `assets.json` — manifest of every third-party asset under `public/`. Each
  entry has `dest` (path under `frontend/`), optional `url` (remote source),
  optional `sha256` (integrity hash), and optional `notes`.
- `download-assets.mjs` — Node script (built-in `fetch`, no deps) that reads
  the manifest and downloads missing files.

### Commands

```bash
# Download anything missing. Skips files already on disk. Verifies sha256
# where provided. Idempotent.
pnpm assets

# Re-download every entry that has a url (e.g. after rotating a URL).
pnpm assets -- --force

# Verify sha256 only — never downloads. Use in CI to catch drift.
pnpm assets -- --check
```

### Adding a new asset

1. Drop the URL in `assets.json` with the intended `dest` path under `public/`.
2. Run `pnpm assets` — the file lands on disk; commit `assets.json` and the
   downloaded file together (assets stay committed; the manifest is the
   provenance record).
3. Reference the file via `<Image src="/path/relative/to/public/..." />`.

### Entries with `url: null`

A manifest entry can omit `url` while still listing a `sha256`. This means
"file is currently in-repo, original source URL unknown." `pnpm assets`
treats those as locally-supplied and only checks the hash. Fill in `url`
when the original source is recovered, then `pnpm assets -- --force` can
refresh from the canonical source.
