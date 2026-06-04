#!/usr/bin/env node
/**
 * PostToolUse(Bash) hook — writes a validation marker when a known gate
 * command exits cleanly.
 *
 * Detects:
 *   • Frontend gate:  the command must contain BOTH `pnpm type-check` AND `pnpm lint`
 *                     (single-tool runs are intentionally ignored — partial passes
 *                      must not refresh the marker, per CLAUDE.md's mandated pairing).
 *   • Backend gate:   the command must contain BOTH `mypy app` (with or without
 *                     `uv run`) AND `scripts/lint.sh`.
 *
 * On match, computes sha256(git status --short -- <scope>) and writes
 * .claude/.validated/<scope>.json. No output to stdout — silent success.
 *
 * Failure detection:
 *   • `i.tool_response.interrupted === true`  → bail.
 *   • `i.tool_response.stdout`  contains   "Found N errors" (ruff/mypy) → bail.
 *   • `i.tool_response.stdout`  contains   "error TS" (tsc)              → bail.
 *   • `i.tool_response.stderr`  contains   "ELIFECYCLE" (pnpm fail)      → bail.
 *
 * Marker shape: {"state_hash":"<sha256>","ts":"<iso>","command":"<cmd-tail>","written_by_session":"<sid>"}
 *
 * The `written_by_session` field is read by the Stop hook's 60-second permissive
 * downgrade — if another session wrote the marker recently, this session's
 * Stop is treated as a near-duplicate and not hard-blocked. Field is empty
 * string when the harness did not pass a session_id (best-effort, never load-bearing).
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execSync } = require("child_process");

const DEBUG_LOG = "/tmp/write-marker-debug.log";
const DEBUG_LOG_MAX_BYTES = 1 * 1024 * 1024; // 1 MB

// Truncate the debug log when it exceeds the size cap so it never grows
// unbounded across long sessions. Called once at startup before any append.
function rotateDebugLog() {
  try {
    const st = fs.statSync(DEBUG_LOG);
    if (st.size > DEBUG_LOG_MAX_BYTES) {
      fs.truncateSync(DEBUG_LOG, 0);
    }
  } catch {
    // File does not exist yet or is unreadable — nothing to rotate.
  }
}

rotateDebugLog();

// Earliest-possible debug ping — fires the moment Node starts, regardless of
// whether stdin parses or any logic runs. Reveals whether the harness even
// invokes the hook for a given tool call.
try {
  fs.appendFileSync(
    DEBUG_LOG,
    JSON.stringify({
      ts: new Date().toISOString(),
      event: "INVOKED",
      argv: process.argv.slice(2),
      env_keys: Object.keys(process.env).filter((k) => k.startsWith("CLAUDE_") || k === "PWD"),
    }) + "\n"
  );
} catch {}

function readInput() {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {}
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {}
  try {
    fs.appendFileSync(
      DEBUG_LOG,
      JSON.stringify({
        ts: new Date().toISOString(),
        event: "STDIN_PARSED",
        keys: parsed ? Object.keys(parsed) : null,
        tool_name: parsed && parsed.tool_name,
        has_tool_input: !!(parsed && parsed.tool_input),
        has_command: !!(parsed && parsed.tool_input && parsed.tool_input.command),
        command_head: (parsed && parsed.tool_input && parsed.tool_input.command || "").slice(0, 80),
      }) + "\n"
    );
  } catch {}
  return parsed;
}

function gateForCommand(cmd) {
  if (!cmd || typeof cmd !== "string") return null;
  // Require BOTH tools in the command. A single-tool invocation (e.g. just
  // `pnpm lint`) is intentionally ignored — partial passes must not refresh
  // the marker, since the Stop hook treats a present marker as proof of the
  // full paired gate from CLAUDE.md.
  // Accept any common shell boundary: && ; || single-| (pipeline) or end-of-string.
  // Crucially: a single `|` (e.g. `pnpm lint 2>&1 | tail -8`) is a valid boundary
  // because pipefail is not the shell default and the upstream command's exit
  // code still flows through `&&`/`set -e` style chains. Without this, harmless
  // pipes through `tail` / `head` / `grep` made the regex skip the command and
  // the marker was never refreshed, breaking the Stop hook.
  const shellBoundary = String.raw`(?:\s*(?:&&|;|\|\||\||>|>>|2>&1)\s*|$)`;
  const hasFrontendPair =
    new RegExp(String.raw`\bpnpm\s+type-check${shellBoundary}`).test(cmd) &&
    new RegExp(String.raw`\bpnpm\s+lint${shellBoundary}`).test(cmd);
  const hasBackendPair =
    new RegExp(String.raw`\b(?:uv\s+run\s+)?mypy\s+app${shellBoundary}`).test(cmd) &&
    new RegExp(String.raw`\b(?:\.\.\/)?scripts\/lint\.sh${shellBoundary}`).test(cmd);
  const isFE = hasFrontendPair;
  const isBE = hasBackendPair;
  if (isFE && !isBE) return "frontend";
  if (isBE && !isFE) return "backend";
  if (isFE && isBE) return "both";
  return null;
}

function commandSucceeded(toolResponse) {
  if (!toolResponse) return false;
  if (toolResponse.interrupted === true) return false;
  if (typeof toolResponse.exit_code === "number" && toolResponse.exit_code !== 0) {
    return false;
  }
  const out = String(toolResponse.stdout || "");
  const err = String(toolResponse.stderr || "");
  if (/\bFound\s+\d+\s+errors?\b/.test(out)) return false;          // ruff / mypy
  if (/\berror\s+TS\d+/.test(out)) return false;                    // tsc
  if (/\bELIFECYCLE\b/i.test(err) || /\bELIFECYCLE\b/i.test(out)) return false;
  return true;
}

function stateHashForScope(scope) {
  const repoRoot = path.resolve(__dirname, "..", "..");
  let target;
  if (scope === "frontend") target = "frontend/";
  else if (scope === "backend") target = "backend/";
  else target = "."; // both → whole tree status
  try {
    // Simple `git status --short` form — same format the Stop hook reads, and
    // the same format the /qa and /audit-feature slash commands use when they
    // write their own markers. Keep these three formats aligned.
    const out = execSync(`git status --short -- ${target} 2>/dev/null`, {
      cwd: repoRoot,
      encoding: "utf8",
    });
    // Drop runtime data files (server-written demo DB + schema dump) so the
    // per-scope hash doesn't churn while the dev server runs. KEEP THIS FILTER
    // IDENTICAL to gitStatusForScope() in stop-validation-gate.js.
    const filtered = out
      .split("\n")
      .filter((line) => {
        // `git status --short` rows are `XY path` or `XY orig -> new` for
        // renames. Drop a row only when EVERY path it references lives under
        // backend/data/ — so a rename moving code into/out of backend/data/
        // is still counted as a real change. KEEP THIS FILTER IDENTICAL to
        // gitStatusForScope() in stop-validation-gate.js.
        const paths = line
          .slice(3)
          .split(" -> ")
          .map((part) => part.trim())
          .filter(Boolean);
        return !paths.length || !paths.every((file) => /^backend\/data\//.test(file));
      })
      .join("\n");
    return crypto.createHash("sha256").update(filtered).digest("hex");
  } catch {
    return null;
  }
}

function writeMarker(scope, command, sessionId) {
  const hash = stateHashForScope(scope);
  if (!hash) return;
  const repoRoot = path.resolve(__dirname, "..", "..");
  const dir = path.join(repoRoot, ".claude", ".validated");
  fs.mkdirSync(dir, { recursive: true });
  const marker = {
    state_hash: hash,
    ts: new Date().toISOString(),
    command: String(command).slice(0, 200),
    written_by_session: String(sessionId || ""),
  };
  fs.writeFileSync(
    path.join(dir, `${scope}.json`),
    JSON.stringify(marker, null, 2) + "\n"
  );
}

function main() {
  const i = readInput();
  if (!i) return;
  const cmd = (i.tool_input && i.tool_input.command) || "";
  const tr = i.tool_response || {};
  const sessionId = String((i && i.session_id) || "");
  const scope = gateForCommand(cmd);
  // Debug capture — written to /tmp so we can see what the harness sends.
  try {
    fs.appendFileSync(
      DEBUG_LOG,
      JSON.stringify({
        ts: new Date().toISOString(),
        cmd,
        scope,
        succeeded: commandSucceeded(tr),
        tr_keys: Object.keys(tr),
        exit_code: tr.exit_code,
      }) + "\n"
    );
  } catch {}
  if (!scope) return;
  if (!commandSucceeded(tr)) return;

  if (scope === "both") {
    writeMarker("frontend", cmd, sessionId);
    writeMarker("backend", cmd, sessionId);
  } else {
    writeMarker(scope, cmd, sessionId);
  }
}

try {
  main();
} catch {
  // Hooks must never crash the agent. Swallow errors silently.
}
