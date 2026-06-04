#!/usr/bin/env node
/**
 * PostToolUse(Write|Edit|MultiEdit) hook — invalidates validation markers
 * when a tracked file under frontend/ or backend/ is modified.
 *
 * Invalidation matrix:
 *   • Touched frontend/**   → delete frontend.json
 *   • Touched backend/**    → delete backend.json
 *   • Touched docs/** / *.md / *.config.* / .claude/** / .github/** → no-op
 *
 * The `audit-feature.json` and `qa.json` markers are NOT deleted here. The
 * Stop hook's coarse `state_hash` check still forces a re-run after any code
 * edit (the hash no longer matches the snapshot in the marker), but we
 * preserve the marker so `compute-incremental-scope.sh` can narrow the next
 * run to "files whose content hash actually changed since the last clean
 * gate." Deleting the marker here would throw away the `validated_files` map
 * and force the next run back to full-branch scope.
 *
 * The frontend/backend markers ARE still deleted because their gates
 * (`pnpm type-check && pnpm lint`, `mypy + ruff`) operate on the whole
 * project — there is no per-file incremental story for them.
 *
 * Silent on the no-op path. On invalidation, prints a one-line notice so the
 * agent knows the gate state changed.
 */

const fs = require("fs");
const path = require("path");

function readInput() {
  try {
    return JSON.parse(fs.readFileSync(0, "utf8"));
  } catch {
    return null;
  }
}

function targetPaths(input) {
  if (!input || !input.tool_input) return [];
  const ti = input.tool_input;
  if (ti.file_path) return [ti.file_path];
  if (ti.filePath) return [ti.filePath];
  if (Array.isArray(ti.edits)) {
    // MultiEdit shape: edits live on the same file_path; covered above.
    return ti.file_path ? [ti.file_path] : [];
  }
  return [];
}

function classify(p) {
  if (!p) return null;
  const repoRoot = path.resolve(__dirname, "..", "..");
  const rel = path.relative(repoRoot, p);
  // Doc / config / agent-tooling edits don't invalidate code gates.
  if (/^(docs\/|\.github\/|README\.md$|CLAUDE\.md$)/.test(rel)) return "ignore";
  if (/(^|\/)\.claude\//.test(rel)) return "ignore";
  // Runtime data files (demo SQLite DB + generated schema dump) are server-
  // written, not code — never invalidate the backend gate. KEEP IN SYNC with
  // code-state-hash.sh + scopeIsDirty() in stop-validation-gate.js.
  if (/^backend\/data\//.test(rel)) return "ignore";
  if (/^(.*\.config\.(mjs|cjs|js|ts)|.*\.md|.*\.json|\.gitignore|\.dockerignore)$/.test(rel)) {
    // Doc-like or root config files don't invalidate frontend/backend gates UNLESS
    // they live inside frontend/ or backend/ (e.g. frontend/package.json).
    if (!/^frontend\//.test(rel) && !/^backend\//.test(rel)) return "ignore";
  }
  if (/^frontend\//.test(rel)) return "frontend";
  if (/^backend\//.test(rel))  return "backend";
  return "ignore";
}

function deleteIfPresent(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch (e) {
    if (e && e.code === "ENOENT") return false;
    throw e;
  }
}

function main() {
  const i = readInput();
  if (!i) return;
  const paths = targetPaths(i);
  if (!paths.length) return;
  const scopes = new Set(paths.map(classify).filter((s) => s && s !== "ignore"));
  if (!scopes.size) return;

  const repoRoot = path.resolve(__dirname, "..", "..");
  const dir = path.join(repoRoot, ".claude", ".validated");
  const removed = [];
  if (scopes.has("frontend")) {
    if (deleteIfPresent(path.join(dir, "frontend.json"))) removed.push("frontend");
  }
  if (scopes.has("backend")) {
    if (deleteIfPresent(path.join(dir, "backend.json"))) removed.push("backend");
  }
  // NOTE: audit-feature.json and qa.json are intentionally NOT deleted here.
  // The Stop hook compares the marker's recorded state_hash to a fresh hash
  // and blocks if they differ — so any code edit still forces a re-run of
  // both gates. By preserving the marker, we keep the `validated_files` map
  // intact, which lets `compute-incremental-scope.sh` narrow the next run to
  // only the files whose content hash actually changed.

  if (removed.length) {
    process.stdout.write(
      `\n[validation marker invalidated] ${removed.join(", ")} — re-run the corresponding gate(s) before Stop. (audit-feature / qa markers preserved for incremental scoping.)`
    );
  }
}

try {
  main();
} catch (e) {
  // Hooks must never crash the agent.
  if (process.env.DEBUG_HOOKS) console.error('[invalidate-validation-marker]', e);
}
