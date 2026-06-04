"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { MEMBER_ENDPOINTS, ROLE_ENDPOINTS } from "@/api/endpoints";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import SaveChangesBar from "@/components/common/SaveChangesBar";
import { MoreIcon } from "@/components/icons";
import { parseBits, serializeBits, toggleBit } from "@/lib/permissions";
import type { GuildMember, Role } from "@/lib/discord";
import RoleDisplayTab from "./RoleDisplayTab";
import RolePermissionsTab from "./RolePermissionsTab";
import RoleMembersTab from "./RoleMembersTab";
import type { RoleDraft } from "./types";
import styles from "./RoleEditDetail.module.css";

interface Props {
  guildId: number;
  role: Role;
  /** Every guild member — powers the "Manage Members" tab + its count. */
  members: GuildMember[];
  /** Which tab to open on first mount (e.g. "members" from a count click). */
  initialTab?: Tab;
  onDeleted: () => void;
  /** Revalidate the members + roles caches after a member-role change. */
  onMembersChanged: () => void | Promise<void>;
}

type Tab = "display" | "permissions" | "members";

function draftFromRole(role: Role): RoleDraft {
  return {
    name: role.name,
    color: role.color,
    hoist: Boolean(role.hoist),
    mentionable: Boolean(role.mentionable),
    bits: parseBits(role.permissions_bits),
  };
}

/**
 * Right-pane role editor (Display + Permissions tabs). Mounted keyed by
 * `role.role_id` (see RoleEditView), so `draft` initialises once per role and
 * never goes stale across rail switches. The "…" header menu holds Delete Role.
 */
export default function RoleEditDetail({
  guildId,
  role,
  members,
  initialTab,
  onDeleted,
  onMembersChanged,
}: Props) {
  const { mutate: globalMutate } = useSWRConfig();
  const [tab, setTab] = useState<Tab>(initialTab ?? "display");
  const [draft, setDraft] = useState<RoleDraft>(() => draftFromRole(role));
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isDefault = Boolean(role.is_default);
  const roleMemberCount = members.filter((m) =>
    (m.role_ids ?? []).includes(role.role_id),
  ).length;

  const dirty =
    (draft.name.trim() || role.name) !== role.name ||
    draft.color !== role.color ||
    draft.hoist !== Boolean(role.hoist) ||
    draft.mentionable !== Boolean(role.mentionable) ||
    draft.bits !== parseBits(role.permissions_bits);

  const patchDraft = useCallback((patch: Partial<RoleDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
  }, []);

  const onToggleBit = useCallback((pos: number, on: boolean) => {
    setDraft((d) => ({ ...d, bits: toggleBit(d.bits, pos, on) }));
  }, []);

  const onClearAll = useCallback(() => {
    setDraft((d) => ({ ...d, bits: 0n }));
  }, []);

  const reset = useCallback(() => {
    setDraft(draftFromRole(role));
    setErrorMessage(null);
  }, [role]);

  const revalidate = useCallback(async () => {
    await globalMutate(ROLE_ENDPOINTS.list(guildId));
    // A role colour/name change recolours members + the side member panel.
    await globalMutate(
      (key) => typeof key === "string" && key.startsWith(MEMBER_ENDPOINTS.list(guildId)),
    );
  }, [globalMutate, guildId]);

  const save = useCallback(async () => {
    if (!dirty || saving) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      await mutationFetcher(ROLE_ENDPOINTS.update(guildId, role.role_id), {
        method: "PATCH",
        body: {
          name: draft.name.trim() || role.name,
          color: draft.color,
          hoist: draft.hoist,
          mentionable: draft.mentionable,
          permissions_bits: serializeBits(draft.bits),
        },
      });
      await revalidate();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Couldn’t save changes.");
    } finally {
      setSaving(false);
    }
  }, [dirty, saving, guildId, role, draft, revalidate]);

  const confirmDelete = useCallback(async () => {
    try {
      await mutationFetcher(ROLE_ENDPOINTS.delete(guildId, role.role_id), { method: "DELETE" });
      await revalidate();
      setDeleteOpen(false);
      onDeleted();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Couldn’t delete role.");
      setDeleteOpen(false);
    }
  }, [guildId, role, revalidate, onDeleted]);

  // Close the "…" menu on an outside click.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  return (
    <div className={styles.detail}>
      <div className={styles.header}>
        <h2 className={styles.headerTitle}>{`Edit Role — ${draft.name || role.name}`}</h2>
        {!isDefault && (
          <div className={styles.menuWrap} ref={menuRef}>
            <button
              type="button"
              className={styles.menuBtn}
              aria-label="Role options"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <MoreIcon width={24} height={24} />
            </button>
            {menuOpen && (
              <div className={styles.menu} role="menu">
                <button
                  type="button"
                  className={styles.menuItemDanger}
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteOpen(true);
                  }}
                >
                  Delete Role
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "display"}
          className={`${styles.tab} ${tab === "display" ? styles.tabActive : ""}`}
          onClick={() => setTab("display")}
        >
          Display
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "permissions"}
          className={`${styles.tab} ${tab === "permissions" ? styles.tabActive : ""}`}
          onClick={() => setTab("permissions")}
        >
          Permissions
        </button>
        {!isDefault && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "members"}
            className={`${styles.tab} ${tab === "members" ? styles.tabActive : ""}`}
            onClick={() => setTab("members")}
          >
            Manage Members ({roleMemberCount})
          </button>
        )}
      </div>

      <div className={styles.tabBody}>
        {tab === "display" ? (
          <RoleDisplayTab draft={draft} isDefault={isDefault} onChange={patchDraft} />
        ) : tab === "members" ? (
          <RoleMembersTab
            guildId={guildId}
            roleId={role.role_id}
            members={members}
            onChanged={onMembersChanged}
          />
        ) : (
          <RolePermissionsTab
            guildId={guildId}
            bits={draft.bits}
            onToggleBit={onToggleBit}
            onClearAll={onClearAll}
          />
        )}
        {errorMessage && (
          <div className={styles.error} role="alert">
            {errorMessage}
          </div>
        )}
      </div>

      {dirty && <SaveChangesBar onReset={reset} onSave={save} saving={saving} />}

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${role.name}`}
        body={
          <>
            Are you sure you want to delete the <strong>{role.name}</strong> role? This cannot be
            undone.
          </>
        }
        confirmLabel="Delete"
        intent="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
