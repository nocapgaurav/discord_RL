#!/usr/bin/env node
/**
 * Stop hook — physically blocks the turn (`decision: "block"`) if any required
 * HARD-BLOCKING validation marker is missing or stale relative to the current
 * `git status`. `qa.json` is ADVISORY only — surfaced as a warning, never
 * blocks. The main agent decides when to run `/qa` based on change scope.
 *
 * Gates checked:
 *   • frontend.json       — HARD-BLOCK if `git status --short -- frontend/` is non-empty
 *   • backend.json        — HARD-BLOCK if `git status --short -- backend/`  is non-empty
 *   • audit-feature.json  — HARD-BLOCK if ANY code (frontend or backend) is dirty
 *   • qa.json             — ADVISORY (warning only) if ANY code is dirty
 *
 * "Stale" = marker's recorded state_hash != hash of the current `git status`
 * output for that scope. "Missing" = marker file doesn't exist.
 *
 * Multi-window concurrency (permissive downgrade):
 *   Before emitting a hard-block on a stale gate, this hook consults two
 *   signals to decide if another Claude window is already handling it:
 *     1. `session-lock.sh status <gate>` — if another live session holds the
 *        gate's lock, downgrade to advisory ("deferring; re-check next Stop").
 *     2. Marker's `written_by_session` field — if a *different* session wrote
 *        the marker within the last 60 s, treat this Stop as a near-duplicate
 *        and downgrade to advisory. After 60 s the gate re-blocks normally.
 *   These two signals together prevent two windows on the same branch from
 *   each spawning `/audit-feature` / `/qa` against the same diff.
 *
 * On stale/missing HARD-BLOCK gate that has NOT been downgraded, emits JSON:
 *   {"decision":"block","reason":"…run these gates now…"}
 * Per the Claude Code hook spec, this prevents the model from ending the turn
 * and feeds `reason` back as a system message — the agent runs the listed
 * gates in the same turn.
 *
 * If only `qa.json` is stale, the hook emits a one-line warning via the legacy
 * advisory reminder and lets the turn complete.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execSync } = require("child_process");

const repoRoot = path.resolve(__dirname, "..", "..");
const markersDir = path.join(repoRoot, ".claude", ".validated");

function gitStatusForScope(scope) {
  // Returns `git status --short` output for the given scope.
  // Used by both scopeIsDirty() (for parsing) and hash comparison.
  // Uses the same simple form across writer + Stop + /qa / /audit-feature
  // slash commands so every marker hash format agrees.
  let target;
  if (scope === "frontend") target = "frontend/";
  else if (scope === "backend") target = "backend/";
  else target = ".";
  try {
    const out = execSync(`git status --short -- ${target} 2>/dev/null`, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 5000, // 5 seconds should be ample for local git status
    });
    // Drop runtime data files (server-written demo DB + schema dump) so the
    // per-scope hash doesn't churn while the dev server runs. KEEP THIS FILTER
    // IDENTICAL to stateHashForScope() in write-validation-marker.js.
    return out
      .split("\n")
      .filter((line) => {
        // `git status --short` rows are `XY path` or `XY orig -> new` for
        // renames. Drop a row only when EVERY path it references lives under
        // backend/data/ — so a rename moving code into/out of backend/data/
        // is still counted as a real change. KEEP THIS FILTER IDENTICAL to
        // stateHashForScope() in write-validation-marker.js.
        const paths = line
          .slice(3)
          .split(" -> ")
          .map((part) => part.trim())
          .filter(Boolean);
        return !paths.length || !paths.every((file) => /^backend\/data\//.test(file));
      })
      .join("\n");
  } catch {
    return "";
  }
}

function hash(str) {
  return crypto.createHash("sha256").update(str || "").digest("hex");
}

function readMarker(name) {
  try {
    const raw = fs.readFileSync(path.join(markersDir, `${name}.json`), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function scopeIsDirty(scope) {
  const s = gitStatusForScope(scope);
  // Doc-only / .claude-only / .github-only dirty state doesn't count as "code dirty".
  // The PostToolUse invalidator already skips these on write; for Stop we also need to
  // peek at git status lines and decide if any non-doc files are pending.
  if (!s.trim()) return false;
  // Filter out doc-only / .claude-only / .github-only lines for every scope.
  // The scoped pathspec only narrows by top-level prefix, so a nested
  // `backend/.claude/.../foo.json` would otherwise count as "backend dirty"
  // even though .claude/ edits are explicitly excluded by contract.
  const lines = s.split("\n").filter(Boolean);
  for (const line of lines) {
    // git status --short format: "XY path" (X = staged, Y = unstaged).
    const file = line.slice(3).split(" -> ").pop().trim();
    if (!file) continue;
    if (/^docs\//.test(file)) continue;
    if (/(^|\/)\.claude\//.test(file)) continue;
    if (/^\.github\//.test(file)) continue;
    if (/\.md$/.test(file)) continue;
    // Runtime data files (the demo SQLite DB + its generated schema dump) are
    // rewritten by the running dev server, not by code edits — they must not
    // count as "code dirty" or the gate markers churn while the server runs.
    // KEEP IN SYNC with the filter in .claude/lib/code-state-hash.sh.
    if (/^backend\/data\//.test(file)) continue;
    if (scope === "frontend" || scope === "backend") {
      if (new RegExp(`^${scope}/`).test(file)) return true;
      continue;
    }
    if (/^(frontend|backend)\//.test(file)) return true;
    // Root-level non-doc changes (e.g. package.json edits) count.
    if (!/\//.test(file)) {
      if (!/\.md$/.test(file) && !/^(\.gitignore|\.dockerignore)$/.test(file)) return true;
      continue;
    }
    // NOTE: Keep in sync with classify() in invalidate-validation-marker.js
    if (/^(scripts|grader|mcp|docker)\//.test(file)) continue;
    return true;
  }
  return false;
}

function gateRequired(scope) {
  return scopeIsDirty(scope);
}

function codeStateHash() {
  // Single source of truth — delegates to `.claude/lib/code-state-hash.sh`
  // so the hash here matches what the slash commands + the refresh wrapper
  // write into the marker files. Doc-only / .claude-only / .github-only lines
  // are filtered out (see code-state-hash.sh's awk filter).
  try {
    return execSync(`bash "${path.join(repoRoot, ".claude/lib/code-state-hash.sh")}"`, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 5000,
    }).trim();
  } catch {
    return "";
  }
}

function gateFresh(scope) {
  const marker = readMarker(scope);
  if (!marker) return false;
  // For frontend/backend markers, hash uses the scoped state.
  // For audit-feature/qa, hash uses the filtered "code state" so .claude/docs
  // edits do NOT invalidate the marker (matches the carve-out documented in
  // the Stop-hook message).
  if (scope === "frontend" || scope === "backend") {
    return marker.state_hash === hash(gitStatusForScope(scope));
  }
  return marker.state_hash === codeStateHash();
}

function legacyReminder() {
  // Mirrors the previous Stop hook's advisory text — kept so the non-block path
  // still surfaces useful next-steps + in-flight registry checks.
  let out = "";
  try {
    const dirty = execSync("git status --short", { cwd: repoRoot, encoding: "utf8", timeout: 5000 }).trim();
    if (dirty) {
      out +=
        "\n[end-of-session reminder] Code changed this session. Validation markers are clean, but if you haven't yet, consider /audit-feature for static analysis and /qa for end-to-end functional verification.";
    }
  } catch {
    /* ignore */
  }
  out +=
    "\n[in-flight check] If the in-flight registry still has any live entries (backgrounded bash, coderabbit-fixer, qa-engineer), surface them to the user before concluding the session.";
  return out;
}

function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

// Returns either { state: "free" } or { state: "held", sid, ageSeconds }.
// Errors degrade gracefully to { state: "free" } — the lock helper is best-effort,
// not load-bearing for correctness. Worst case: we fall back to the old hard-block.
function lockStatus(gate) {
  try {
    const out = execSync(
      `bash "${path.join(repoRoot, ".claude/lib/session-lock.sh")}" status "${gate}"`,
      { cwd: repoRoot, encoding: "utf8", timeout: 5000 }
    ).trim();
    if (!out || out === "free") return { state: "free" };
    // held-by:<sid>|age=<n>s|pid=<p>|note=<t>
    const m = out.match(/^held-by:([^|]+)\|age=(\d+)s/);
    if (!m) return { state: "free" };
    return { state: "held", sid: m[1], ageSeconds: parseInt(m[2], 10) };
  } catch {
    return { state: "free" };
  }
}

// Returns the marker's written_by_session field (string) or "" if missing.
// Used by the 60 s permissive downgrade — if another session wrote the marker
// recently, treat this Stop as a near-duplicate.
function markerWriter(scope) {
  const m = readMarker(scope);
  if (!m) return { sid: "", ageSeconds: Infinity };
  const sid = String(m.written_by_session || "");
  let ageSeconds = Infinity;
  if (m.ts) {
    const ts = Date.parse(m.ts);
    if (!Number.isNaN(ts)) ageSeconds = Math.floor((Date.now() - ts) / 1000);
  }
  return { sid, ageSeconds };
}

const PERMISSIVE_GRACE_SECONDS = 60;

// Decide whether a stale gate should be downgraded from hard-block to advisory
// because another window is handling it (or just finished handling it).
// Returns null if no downgrade, otherwise a short advisory string.
function downgradeReason(gate, mySessionId) {
  // Signal 1: live lock held by another session.
  const lock = lockStatus(gate);
  if (lock.state === "held" && lock.sid && lock.sid !== mySessionId) {
    return (
      `Another Claude window (session \`${lock.sid}\`, started ${lock.ageSeconds}s ago) ` +
      `is currently running \`${gate}\`. Deferring; the next Stop will re-check.`
    );
  }
  // Signal 2: marker recently written by another session.
  const writer = markerWriter(gate);
  if (
    writer.sid &&
    writer.sid !== mySessionId &&
    writer.ageSeconds < PERMISSIVE_GRACE_SECONDS
  ) {
    return (
      `Another window (session \`${writer.sid}\`) wrote the \`${gate}\` marker ${writer.ageSeconds}s ago. ` +
      `Treating this Stop as a near-duplicate; deferring. If you've edited code since, the next Stop will re-block.`
    );
  }
  return null;
}


function main() {
  // Plan-mode short-circuit: the agent can't edit files in plan mode, so any
  // dirty working tree predates this session — gating it here just blocks the
  // user from receiving the plan. Exit clean.
  const raw = readStdin();
  let mySessionId = "";
  if (raw) {
    try {
      const input = JSON.parse(raw);
      if (input && input.permission_mode === "plan") return;
      mySessionId = String((input && input.session_id) || "");
    } catch {
      /* ignore — fall through to normal gating */
    }
  }

  // Required gates: each gate is required if the relevant scope is dirty.
  // qa is ADVISORY (warning only) — never contributes to the blocking decision.
  const required = {
    frontend: gateRequired("frontend"),
    backend: gateRequired("backend"),
    // /audit-feature applies when ANY code is dirty.
    "audit-feature": gateRequired("any-code"),
    qa: gateRequired("any-code"),
  };

  const staleRaw = [];
  if (required.frontend       && !gateFresh("frontend"))       staleRaw.push("frontend");
  if (required.backend        && !gateFresh("backend"))        staleRaw.push("backend");
  if (required["audit-feature"] && !gateFresh("audit-feature")) staleRaw.push("audit-feature");

  // qa.json is tracked separately as a warning, NOT a blocker.
  const qaStale = required.qa && !gateFresh("qa");

  // Permissive cross-window downgrade — if another session holds the lock or
  // just wrote the marker, drop the gate from `stale` and remember its advisory.
  const stale = [];
  const downgrades = [];
  for (const gate of staleRaw) {
    const reason = downgradeReason(gate, mySessionId);
    if (reason) downgrades.push({ gate, reason });
    else stale.push(gate);
  }
  let qaDowngrade = null;
  if (qaStale) {
    qaDowngrade = downgradeReason("qa", mySessionId);
  }

  if (!stale.length) {
    // No hard-block gates stale — emit legacy advisory plus optional qa warning.
    let out = legacyReminder();
    for (const d of downgrades) {
      out += `\n[concurrency downgrade] ${d.gate}: ${d.reason}`;
    }
    if (qaStale) {
      if (qaDowngrade) {
        out += `\n[concurrency downgrade] qa: ${qaDowngrade}`;
      } else {
        out +=
          "\n[qa advisory] `qa.json` is stale (code changed since last clean `/qa`). " +
          "Main-agent discretion: run `/qa` for feature-scale changes (new route, new endpoint cluster, schema change, >5 files in views/routers). " +
          "Skip for small fixes (single-file CSS, single-line logic, typo, doc-only). Not blocking.";
      }
    }
    process.stdout.write(out);
    return;
  }

  const lines = [];
  if (stale.includes("frontend")) {
    lines.push("- frontend: `cd frontend && pnpm type-check && pnpm lint`");
  }
  if (stale.includes("backend")) {
    lines.push("- backend:  `cd backend && uv run mypy app && ../scripts/lint.sh`");
  }
  if (stale.includes("audit-feature")) {
    lines.push("- /audit-feature   (multi-agent static sweep across the branch diff)");
  }

  let reason =
    "Post-action validation is stale or missing. Run the missing gates now (do not ask the user — run them yourself, in this same turn):\n" +
    lines.join("\n") +
    "\n\nAfter each gate passes, its marker under `.claude/.validated/` updates automatically and the next Stop hook will succeed. Doc-only / .claude-only / .github-only edits do not invalidate markers, so they can never trigger this block.";

  for (const d of downgrades) {
    reason += `\n\n[concurrency downgrade — not blocking] ${d.gate}: ${d.reason}`;
  }

  if (qaStale) {
    if (qaDowngrade) {
      reason += `\n\n[concurrency downgrade — not blocking] qa: ${qaDowngrade}`;
    } else {
      reason +=
        "\n\n[qa advisory — not blocking] `qa.json` is also stale. Main-agent discretion: run `/qa` if this is a feature-scale change; skip for small fixes.";
    }
  }

  process.stdout.write(JSON.stringify({ decision: "block", reason }));
}

try {
  main();
} catch (e) {
  // If the gate logic itself crashes, fall back to a passthrough advisory so
  // the agent isn't stuck in an unrecoverable block.
  process.stdout.write(
    "\n[stop-validation-gate] hook failed: " +
      (e && e.message ? e.message : String(e)) +
      " — falling back to advisory mode."
  );
  process.stdout.write(legacyReminder());
}
