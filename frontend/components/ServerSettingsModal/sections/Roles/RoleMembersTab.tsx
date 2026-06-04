"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { mutationFetcher } from "@/lib/fetcher";
import { MEMBER_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import SearchInput from "@/components/common/SearchInput";
import Button from "@/components/common/Button";
import { CircleXIcon } from "@/components/icons";
import type { GuildMember } from "@/lib/discord";
import styles from "./RoleMembersTab.module.css";

interface Props {
  guildId: number;
  roleId: number;
  /** Every guild member (carries `role_ids` so we can split has/hasn't). */
  members: GuildMember[];
  /** Revalidate the members + roles caches after an add/remove. */
  onChanged: () => void | Promise<void>;
}

function memberName(m: GuildMember): string {
  return m.display_name ?? m.username ?? "Unknown";
}

/**
 * Role editor → "Manage Members" tab. Lists the members that hold this role
 * (filtered client-side from the guild member list, which carries `role_ids`),
 * each removable via the circular X. "Add Members" opens a searchable popover
 * of members that don't yet have the role. Mutations hit the write-only
 * add/remove-role member endpoints and then revalidate.
 */
export default function RoleMembersTab({ guildId, roleId, members, onChanged }: Props) {
  const [query, setQuery] = useState("");
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const addWrapRef = useRef<HTMLDivElement>(null);

  // Close the Add Members popover on outside click / Escape.
  useEffect(() => {
    if (!addOpen) return;
    const onDown = (e: MouseEvent) => {
      if (addWrapRef.current && !addWrapRef.current.contains(e.target as Node)) {
        setAddOpen(false);
      }
    };
    // Capture phase + stopPropagation so Escape closes the popover *before* the
    // settings modal's own document-level Escape handler can close the modal.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAddOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [addOpen]);

  const hasRole = useMemo(
    () => members.filter((m) => (m.role_ids ?? []).includes(roleId)),
    [members, roleId],
  );
  const addable = useMemo(
    () => members.filter((m) => !(m.role_ids ?? []).includes(roleId)),
    [members, roleId],
  );

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      q
        ? hasRole.filter(
            (m) =>
              memberName(m).toLowerCase().includes(q) ||
              (m.username ?? "").toLowerCase().includes(q),
          )
        : hasRole,
    [hasRole, q],
  );

  const aq = addQuery.trim().toLowerCase();
  const addableVisible = useMemo(
    () =>
      aq
        ? addable.filter(
            (m) =>
              memberName(m).toLowerCase().includes(aq) ||
              (m.username ?? "").toLowerCase().includes(aq),
          )
        : addable,
    [addable, aq],
  );

  async function mutateRole(userId: number, action: "add" | "remove") {
    if (busyUserId != null) return;
    setBusyUserId(userId);
    try {
      const url =
        action === "add"
          ? MEMBER_ENDPOINTS.addRole(guildId, userId, roleId)
          : MEMBER_ENDPOINTS.removeRole(guildId, userId, roleId);
      await mutationFetcher(url, { method: action === "add" ? "PUT" : "DELETE" });
      await onChanged();
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search Members"
            ariaLabel="Search members"
          />
        </div>
        <div className={styles.addWrap} ref={addWrapRef}>
          <Button
            variant="primary"
            onClick={() => setAddOpen((o) => !o)}
            disabled={addable.length === 0}
          >
            Add Members
          </Button>
          {addOpen && (
            <div className={styles.addPopover} role="menu">
              <div className={styles.addSearch}>
                <SearchInput
                  value={addQuery}
                  onChange={setAddQuery}
                  placeholder="Search Members"
                  ariaLabel="Search members to add"
                />
              </div>
              <div className={styles.addList}>
                {addableVisible.length === 0 ? (
                  <div className={styles.addEmpty}>No members to add</div>
                ) : (
                  addableVisible.map((m) => (
                    <button
                      key={m.user_id}
                      type="button"
                      role="menuitem"
                      className={styles.addItem}
                      disabled={busyUserId != null}
                      onClick={() => void mutateRole(m.user_id, "add")}
                    >
                      <Avatar
                        src={m.user_avatar_url}
                        alt={memberName(m)}
                        size={24}
                        seed={m.user_id}
                      />
                      <span className={styles.addItemName}>{memberName(m)}</span>
                      <span className={styles.addItemHandle}>{m.username}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={styles.list}>
        {visible.length === 0 ? (
          <p className={styles.empty}>
            {q ? "No members match your search." : "No members have this role yet."}
          </p>
        ) : (
          visible.map((m) => (
            <div key={m.user_id} className={styles.row}>
              <Avatar
                src={m.user_avatar_url}
                alt={memberName(m)}
                size={24}
                seed={m.user_id}
              />
              <span className={styles.name}>{memberName(m)}</span>
              <span className={styles.handle}>{m.username}</span>
              <button
                type="button"
                className={styles.removeBtn}
                aria-label={`Remove ${memberName(m)} from role`}
                disabled={busyUserId === m.user_id}
                onClick={() => void mutateRole(m.user_id, "remove")}
              >
                <CircleXIcon width={16} height={16} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
