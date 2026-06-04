"use client";

import React, { useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { ROLE_ENDPOINTS } from "@/api/endpoints";
import SearchInput from "@/components/common/SearchInput";
import type { Permission } from "@/lib/discord";
import PermissionCategory from "./PermissionCategory";
import type { PermissionCategoryKey } from "./types";
import styles from "./RolePermissionsTab.module.css";

interface Props {
  guildId: number;
  bits: bigint;
  onToggleBit: (pos: number, on: boolean) => void;
  onClearAll: () => void;
}

const CATEGORY_ORDER: PermissionCategoryKey[] = [
  "general",
  "membership",
  "text",
  "voice",
  "stage",
  "apps",
  "events",
  "advanced",
];

const CATEGORY_LABELS: Record<PermissionCategoryKey, string> = {
  general: "General Server Permissions",
  membership: "Membership Permissions",
  text: "Text Channel Permissions",
  voice: "Voice Channel Permissions",
  stage: "Stage Channel Permissions",
  apps: "Apps Permissions",
  events: "Events Permissions",
  advanced: "Advanced Permissions",
};

export default function RolePermissionsTab({ guildId, bits, onToggleBit, onClearAll }: Props) {
  const { data, error, isLoading } = useSWR<Permission[]>(
    ROLE_ENDPOINTS.permissionsCatalog(guildId),
    fetcher,
  );
  const [query, setQuery] = useState("");

  // Group the catalog by category, applying the search filter (key + description).
  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, Permission[]>();
    for (const p of data ?? []) {
      if (q && !p.key.toLowerCase().includes(q) && !(p.description ?? "").toLowerCase().includes(q)) {
        continue;
      }
      const arr = map.get(p.category) ?? [];
      arr.push(p);
      map.set(p.category, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.bit_position - b.bit_position);
    return map;
  }, [data, query]);

  // Known categories first (Discord order), then any unexpected extras.
  const orderedCats = useMemo(() => {
    const known = CATEGORY_ORDER.filter((c) => grouped.has(c));
    const extras = [...grouped.keys()].filter(
      (k) => !CATEGORY_ORDER.includes(k as PermissionCategoryKey),
    );
    return [...known, ...extras];
  }, [grouped]);

  if (error) return <div className={styles.message}>Couldn’t load permissions.</div>;
  if (isLoading && !data) return <div className={styles.message}>Loading permissions…</div>;

  return (
    <div className={styles.tab}>
      <div className={styles.topRow}>
        <div className={styles.searchWrap}>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search Permissions"
            ariaLabel="Search permissions"
          />
        </div>
        <button type="button" className={styles.clearBtn} onClick={onClearAll}>
          Clear permissions
        </button>
      </div>
      {orderedCats.length === 0 ? (
        <div className={styles.message}>No permissions match your search.</div>
      ) : (
        orderedCats.map((cat) => (
          <PermissionCategory
            key={cat}
            title={CATEGORY_LABELS[cat as PermissionCategoryKey] ?? cat}
            permissions={grouped.get(cat) ?? []}
            bits={bits}
            onToggleBit={onToggleBit}
          />
        ))
      )}
    </div>
  );
}
