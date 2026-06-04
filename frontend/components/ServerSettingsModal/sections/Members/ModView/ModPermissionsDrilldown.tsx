"use client";

import React, { useMemo, useState } from "react";
import RolePill from "@/components/common/RolePill";
import SearchInput from "@/components/common/SearchInput";
import { ShieldElevatedIcon } from "@/components/icons";
import { hasBit, parseBits } from "@/lib/permissions";
import { roleColorHex } from "@/lib/roleColor";
import type { Role } from "@/lib/discord";
import styles from "./ModPermissionsDrilldown.module.css";

interface PermissionEntry {
  key: string;
  category: string;
  bit_position: number;
  description?: string | null;
  label?: string | null;
  elevated: number;
  moderator: number;
}

interface Props {
  catalog: PermissionEntry[];
  /** The member's effective permission keys (what they actually have). */
  grantedKeys: string[];
  isOwner: boolean;
  /** All guild roles (incl. @everyone) — for resolving which roles grant a perm. */
  guildRoles: Role[];
  /** The member's assigned role ids (excludes the implicit @everyone). */
  memberRoleIds: number[];
}

const CATEGORY_LABELS: Record<string, string> = {
  general: "General Server Permissions",
  membership: "Membership Permissions",
  text: "Text Channel Permissions",
  voice: "Voice Channel Permissions",
  apps: "Apps Permissions",
  events: "Events Permissions",
  advanced: "Advanced Permissions",
  stage: "Stage Channel Permissions",
};

// Only these two render their description inline (matches the reference exactly).
const DESCRIBED_KEYS = new Set(["mention_everyone", "administrator"]);

/** "manage_roles" → "Manage Roles" — fallback when the catalog label is null. */
function humanizePerm(key: string): string {
  return key
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Mod View → **All Granted Permissions** drill-down. Lists every permission the
 * member effectively has, with its category, an Elevated / Moderator badge, the
 * count + pills of the roles granting it, and (for a couple of perms) a
 * description. Searchable by name / category / description.
 */
export default function ModPermissionsDrilldown({
  catalog,
  grantedKeys,
  isOwner,
  guildRoles,
  memberRoleIds,
}: Props) {
  const [query, setQuery] = useState("");

  const adminBit = useMemo(
    () => catalog.find((c) => c.key === "administrator")?.bit_position ?? 48,
    [catalog],
  );
  // @everyone + the member's assigned roles — the roles that can grant a perm.
  const candidateRoles = useMemo(() => {
    const ids = new Set(memberRoleIds);
    return guildRoles.filter((r) => r.is_default || ids.has(r.role_id));
  }, [guildRoles, memberRoleIds]);

  // A role grants a perm if it has that bit OR the all-powerful administrator bit.
  const grantersFor = (bit: number): Role[] =>
    candidateRoles.filter((r) => {
      const bits = parseBits(r.permissions_bits);
      return hasBit(bits, bit) || hasBit(bits, adminBit);
    });

  const granted = useMemo(() => {
    const have = new Set(grantedKeys);
    const q = query.trim().toLowerCase();
    return catalog
      .filter((p) => have.has(p.key))
      .filter((p) => {
        if (!q) return true;
        const label = (p.label || humanizePerm(p.key)).toLowerCase();
        const cat = (CATEGORY_LABELS[p.category] || p.category).toLowerCase();
        return (
          label.includes(q) ||
          cat.includes(q) ||
          (p.description || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.bit_position - b.bit_position);
  }, [catalog, grantedKeys, query]);

  return (
    <div className={styles.scroll}>
      <h3 className={styles.title}>All Granted Permissions</h3>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search permission names, category, or description..."
      />
      <div className={styles.list}>
        {granted.map((p) => {
          const granters = isOwner ? [] : grantersFor(p.bit_position);
          const count = isOwner ? 1 : granters.length;
          return (
            <div key={p.key} className={styles.card}>
              <div className={styles.cardHead}>
                <span className={styles.permName}>{p.label || humanizePerm(p.key)}</span>
                <span className={styles.roleCount}>
                  {isOwner ? "Server Owner" : `${count} ${count === 1 ? "Role" : "Roles"}`}
                </span>
              </div>
              <div className={styles.cardMeta}>
                <span className={styles.category}>
                  {CATEGORY_LABELS[p.category] || p.category}
                </span>
                {p.elevated === 1 && (
                  <>
                    <span className={styles.sep}>•</span>
                    <span className={styles.elevated}>
                      <ShieldElevatedIcon width={14} height={14} />
                      Elevated
                    </span>
                  </>
                )}
                {p.moderator === 1 && (
                  <>
                    <span className={styles.sep}>•</span>
                    <span className={styles.moderator}>Moderator</span>
                  </>
                )}
              </div>
              {DESCRIBED_KEYS.has(p.key) && p.description && (
                <div className={styles.description}>{p.description}</div>
              )}
              <div className={styles.pills}>
                {isOwner ? (
                  <span className={styles.ownerTag}>Server Owner</span>
                ) : (
                  granters.map((r) => (
                    <RolePill key={r.role_id} name={r.name} color={roleColorHex(r.color)} />
                  ))
                )}
              </div>
            </div>
          );
        })}
        {granted.length === 0 && (
          <div className={styles.empty}>No matching permissions.</div>
        )}
      </div>
    </div>
  );
}
