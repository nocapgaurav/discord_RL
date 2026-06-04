"use client";

import React, { useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { ROLE_ENDPOINTS, MEMBER_ENDPOINTS } from "@/api/endpoints";
import { Role, GuildMember } from "@/lib/discord";
import { roleColorHex } from "@/lib/roleColor";
import {
  CheckIcon,
  ChannelLockBadgeIcon,
  CloseIcon,
  HashtagIcon,
} from "@/components/icons";
import Avatar from "@/components/common/Avatar/Avatar";
import RolePill from "@/components/common/RolePill/RolePill";
import styles from "./ChannelAccessStep.module.css";

/** The roles + members the creator granted access to (in addition to the
 *  implicit @everyone deny that makes the channel private). */
export interface AccessSelection {
  roles: number[];
  members: number[];
}

interface Props {
  serverId: number;
  /** The channel name being created — shown in the `# name` subtitle. */
  channelName: string;
  submitting: boolean;
  onBack: () => void;
  onClose: () => void;
  onCreate: (selection: AccessSelection) => void;
}

/**
 * Step 2 of the private-channel create flow — Discord's "Add members or roles"
 * screen. A token-input search over the guild's assignable roles + members:
 * both sections render at once (a leading `@` scopes the list to members),
 * selections appear as removable pills in the input, and the picked set is
 * returned to the parent which builds the allow-VIEW overwrites alongside the
 * @everyone deny. Reuses the shared `Avatar` + `RolePill` atoms; the token-input
 * chrome mirrors `GroupDMCreateModal`.
 */
export default function ChannelAccessStep({
  serverId,
  channelName,
  submitting,
  onBack,
  onClose,
  onCreate,
}: Props) {
  const { data: roles } = useSWR<Role[]>(ROLE_ENDPOINTS.list(serverId), fetcher);
  const { data: members } = useSWR<GuildMember[]>(
    MEMBER_ENDPOINTS.list(serverId, { limit: 1000 }),
    fetcher,
  );

  const [query, setQuery] = useState("");
  const [selRoles, setSelRoles] = useState<number[]>([]);
  const [selMembers, setSelMembers] = useState<number[]>([]);

  // Leading `@` scopes the list to members only; otherwise both sections show
  // and the text filters each by name (matches the helper-text copy).
  const memberMode = query.startsWith("@");
  const q = (memberMode ? query.slice(1) : query).trim().toLowerCase();

  // @everyone is the role we deny VIEW on — never an "add access" target.
  const assignableRoles = useMemo(
    () => (roles ?? []).filter((r) => !r.is_default),
    [roles],
  );
  const rolesById = useMemo(
    () => new Map(assignableRoles.map((r) => [r.role_id, r])),
    [assignableRoles],
  );
  const membersById = useMemo(
    () => new Map((members ?? []).map((m) => [m.user_id, m])),
    [members],
  );
  const memberLabel = (m: GuildMember) => m.display_name || m.username || "Member";

  const filteredRoles = useMemo(
    () => (memberMode ? [] : assignableRoles.filter((r) => r.name.toLowerCase().includes(q))),
    [memberMode, assignableRoles, q],
  );
  const filteredMembers = useMemo(
    () =>
      (members ?? []).filter((m) => {
        const hay = `${m.display_name ?? ""} ${m.username ?? ""} ${m.nickname ?? ""}`.toLowerCase();
        return hay.includes(q);
      }),
    [members, q],
  );

  const total = selRoles.length + selMembers.length;

  function toggleRole(id: number) {
    setSelRoles((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }
  function toggleMember(id: number) {
    setSelMembers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <>
      <div className={styles.header}>
        <div className={styles.headerRow}>
          <h1 className={styles.title}>Add members or roles</h1>
          <button className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>
        <p className={styles.subtitle}>
          <span className={styles.subtitleIcon}>
            <HashtagIcon width={16} height={16} />
            <ChannelLockBadgeIcon width={9} height={9} className={styles.subtitleLock} />
          </span>
          {channelName}
        </p>
      </div>

      <div className={styles.body}>
        {/* Token input: selected role/member pills + an inline text field. */}
        <div className={styles.tokenInput}>
          {selRoles.map((id) => {
            const r = rolesById.get(id);
            if (!r) return null;
            return (
              <span key={`pr${id}`} className={styles.pill}>
                <span
                  className={styles.pillDot}
                  style={{ backgroundColor: roleColorHex(r.color) ?? "var(--text-muted)" }}
                />
                {r.name}
                <button
                  type="button"
                  className={styles.pillRemove}
                  aria-label={`Remove ${r.name} role`}
                  onClick={() => toggleRole(id)}
                >
                  <CloseIcon width={14} height={14} />
                </button>
              </span>
            );
          })}
          {selMembers.map((id) => {
            const m = membersById.get(id);
            if (!m) return null;
            const label = memberLabel(m);
            return (
              <span key={`pm${id}`} className={styles.pill}>
                <Avatar
                  src={m.avatar_url || m.user_avatar_url}
                  alt={label}
                  size={16}
                  seed={m.user_id}
                />
                {label}
                <button
                  type="button"
                  className={styles.pillRemove}
                  aria-label={`Remove ${label}`}
                  onClick={() => toggleMember(id)}
                >
                  <CloseIcon width={14} height={14} />
                </button>
              </span>
            );
          })}
          <input
            type="text"
            className={styles.searchInput}
            placeholder={total === 0 ? "e.g. Moderators, @wumpus" : ""}
            aria-label="Add members or roles"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <p className={styles.hint}>
          Add individual members by starting with @ or type a role name
        </p>

        <div className={styles.list}>
          {!memberMode && (
            <>
              <h2 className={styles.sectionHeading}>Roles</h2>
              {filteredRoles.length === 0 ? (
                <div className={styles.emptyRow}>
                  {assignableRoles.length === 0
                    ? "You haven't created any roles yet"
                    : "No roles found"}
                </div>
              ) : (
                filteredRoles.map((r) => {
                  const on = selRoles.includes(r.role_id);
                  return (
                    <button
                      key={`r${r.role_id}`}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      className={`${styles.row} ${on ? styles.rowOn : ""}`}
                      onClick={() => toggleRole(r.role_id)}
                    >
                      <span className={`${styles.check} ${on ? styles.checkOn : ""}`}>
                        {on && <CheckIcon width={14} height={14} />}
                      </span>
                      <RolePill name={r.name} color={roleColorHex(r.color)} />
                      <span className={styles.rowTag}>Role</span>
                    </button>
                  );
                })
              )}
            </>
          )}

          <h2 className={styles.sectionHeading}>Members</h2>
          {filteredMembers.length === 0 ? (
            <div className={styles.emptyRow}>No members found</div>
          ) : (
            filteredMembers.map((m) => {
              const on = selMembers.includes(m.user_id);
              const label = memberLabel(m);
              return (
                <button
                  key={`m${m.user_id}`}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  className={`${styles.row} ${on ? styles.rowOn : ""}`}
                  onClick={() => toggleMember(m.user_id)}
                >
                  <span className={`${styles.check} ${on ? styles.checkOn : ""}`}>
                    {on && <CheckIcon width={14} height={14} />}
                  </span>
                  <Avatar
                    src={m.avatar_url || m.user_avatar_url}
                    alt={label}
                    size={24}
                    seed={m.user_id}
                  />
                  <span className={styles.memberName}>{label}</span>
                  {m.username && <span className={styles.memberHandle}>{m.username}</span>}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className={styles.footer}>
        <button className={styles.back} onClick={onBack} disabled={submitting}>
          Back
        </button>
        <button
          className={styles.create}
          onClick={() => onCreate({ roles: [...selRoles], members: [...selMembers] })}
          disabled={submitting}
        >
          {submitting ? "Creating…" : total === 0 ? "Skip" : "Create Channel"}
        </button>
      </div>
    </>
  );
}
