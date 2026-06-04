#!/usr/bin/env node
/**
 * PostToolUse(Write|Edit|MultiEdit) hook — records which files the current
 * Claude window's session has edited.
 *
 * Output: appends the repo-relative file path to
 *   .claude/.session-scope/<session_id>.json
 *
 * Schema:
 *   {
 *     "session_id":  "<sid>",
 *     "started_at":  "<iso>",   // set on first write
 *     "last_touched":"<iso>",   // updated every write
 *     "files":       ["frontend/...", "backend/..."]   // deduplicated
 *   }
 *
 * The ledger is consumed by `.claude/lib/compute-session-scope.sh`, which
 * `/audit-feature` and `/qa` use to scope their runs to "only what this
 * window edited in this session" (per CLAUDE.md > End-of-Scope Verification
 * Loop > Session scope).
 *
 * Only frontend/** and backend/** edits are recorded. Doc / config /
 * .claude / .github edits are ignored — they don't trigger any code gate.
 * The classifier is intentionally identical in spirit to
 * `invalidate-validation-marker.js > classify()` so the two hooks agree on
 * what counts as "code."
 *
 * Silent on success. Never crashes the agent (catch-all at the bottom).
 */

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const SCOPE_DIR = path.join(REPO_ROOT, ".claude", ".session-scope");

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
  return [];
}

// Same logic as invalidate-validation-marker.js > classify().
// Returns "frontend" / "backend" / null (= ignore).
function classify(absPath) {
  if (!absPath) return null;
  const rel = path.relative(REPO_ROOT, absPath);
  if (/^(docs\/|\.github\/|README\.md$|CLAUDE\.md$)/.test(rel)) return null;
  if (/(^|\/)\.claude\//.test(rel)) return null;
  if (/^(.*\.config\.(mjs|cjs|js|ts)|.*\.md|.*\.json|\.gitignore|\.dockerignore)$/.test(rel)) {
    if (!/^frontend\//.test(rel) && !/^backend\//.test(rel)) return null;
  }
  if (/^frontend\//.test(rel)) return "frontend";
  if (/^backend\//.test(rel)) return "backend";
  return null;
}

function commandSucceeded(toolResponse) {
  // Only record successful edits — a failed Write/Edit didn't actually change the file.
  if (!toolResponse) return true; // missing tool_response: assume success (harness convention)
  if (toolResponse.interrupted === true) return false;
  if (typeof toolResponse.exit_code === "number" && toolResponse.exit_code !== 0) return false;
  return true;
}

function loadLedger(sid) {
  const file = path.join(SCOPE_DIR, `${sid}.json`);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function saveLedger(sid, ledger) {
  fs.mkdirSync(SCOPE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(SCOPE_DIR, `${sid}.json`),
    JSON.stringify(ledger, null, 2) + "\n"
  );
}

function main() {
  const i = readInput();
  if (!i) return;
  const sid = String(i.session_id || "");
  if (!sid) return; // No session id → nothing to key on.
  if (!commandSucceeded(i.tool_response)) return;

  const paths = targetPaths(i);
  if (!paths.length) return;

  const additions = [];
  for (const p of paths) {
    const scope = classify(p);
    if (!scope) continue;
    const rel = path.relative(REPO_ROOT, p);
    additions.push(rel);
  }
  if (!additions.length) return;

  const now = new Date().toISOString();
  let ledger = loadLedger(sid);
  if (!ledger || typeof ledger !== "object" || !Array.isArray(ledger.files)) {
    ledger = {
      session_id: sid,
      started_at: now,
      last_touched: now,
      files: [],
    };
  }
  const set = new Set(ledger.files);
  for (const f of additions) set.add(f);
  ledger.files = Array.from(set).sort();
  ledger.last_touched = now;

  saveLedger(sid, ledger);
}

try {
  main();
} catch (e) {
  // Hooks must never crash the agent.
  if (process.env.DEBUG_HOOKS) console.error("[record-session-touch]", e);
}
