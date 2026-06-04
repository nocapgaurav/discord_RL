/** Human-readable rendering for Mod View's Moderator Action Log entries. */

import type { AuditLogEntry } from "@/lib/discord";

/** The moderator-action subset surfaced in the per-member log (mirrors
 *  `MEMBER_MODERATOR_ACTIONS` in `backend/app/services/audit_service.py`). */
export const MEMBER_MOD_ACTIONS = [
  "member_role_update",
  "member_kick",
  "member_ban_add",
  "member_ban_remove",
  "member_timeout",
  "member_timeout_remove",
  "member_nick_update",
] as const;

interface Change {
  key: string;
  old_value?: unknown;
  new_value?: unknown;
}

function parseChanges(raw: string | null): Change[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Change[]) : [];
  } catch {
    return [];
  }
}

function roleNames(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .map((v) => (v && typeof v === "object" && "name" in v ? String((v as { name: unknown }).name) : ""))
    .filter(Boolean)
    .join(", ");
}

/** Turn an audit entry + resolved actor name into a `{ title, detail }` for the
 *  Mod View log, mirroring Discord's "Update Member Roles (Roles Added) /
 *  @Actor (Added) RoleName" phrasing. */
export function formatAuditEntry(
  entry: AuditLogEntry,
  actorName: string,
): { title: string; detail: string } {
  const at = `@${actorName}`;
  switch (entry.action_type) {
    case "member_role_update": {
      const changes = parseChanges(entry.changes);
      const added = changes.find((c) => c.key === "$add");
      const removed = changes.find((c) => c.key === "$remove");
      if (added) {
        return {
          title: "Update Member Roles (Roles Added)",
          detail: `${at} (Added) ${roleNames(added.new_value)}`,
        };
      }
      if (removed) {
        return {
          title: "Update Member Roles (Roles Removed)",
          detail: `${at} (Removed) ${roleNames(removed.new_value)}`,
        };
      }
      return { title: "Update Member Roles", detail: at };
    }
    case "member_kick":
      return { title: "Kick Member", detail: entry.reason ? `${at} · ${entry.reason}` : at };
    case "member_ban_add":
      return { title: "Ban Member", detail: entry.reason ? `${at} · ${entry.reason}` : at };
    case "member_ban_remove":
      return { title: "Unban Member", detail: at };
    case "member_timeout":
      return { title: "Timeout Member", detail: at };
    case "member_timeout_remove":
      return { title: "Remove Timeout", detail: at };
    case "member_nick_update": {
      const nick = parseChanges(entry.changes).find((c) => c.key === "nick");
      const oldV = nick?.old_value ? String(nick.old_value) : "—";
      const newV = nick?.new_value ? String(nick.new_value) : "—";
      return { title: "Change Nickname", detail: `${at} (${oldV} → ${newV})` };
    }
    default:
      return { title: entry.action_type, detail: at };
  }
}
