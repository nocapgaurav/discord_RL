"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import {
  AUDIT_LOG_ENDPOINTS,
  MEMBER_ENDPOINTS,
  PERMISSION_ENDPOINTS,
  ROLE_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import RolePill from "@/components/common/RolePill";
import Tooltip from "@/components/common/Tooltip";
import {
  ArrowLeftIcon,
  ChatIcon,
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  DiscordLogoIcon,
  GavelIcon,
  IdCardIcon,
  ImageAttachmentIcon,
  LinkIcon,
  MemberKickIcon,
  PlusIcon,
  TimeoutIcon,
} from "@/components/icons";
import { useGuildPermissions } from "@/lib/usePermissions";
import { roleColorHex } from "@/lib/roleColor";
import type { AuditLogEntry, GuildMember, MemberActivity, Role } from "@/lib/discord";
import { MEMBER_MOD_ACTIONS, formatAuditEntry } from "./modViewAudit";
import ServerActivityDrilldown, { type ActivityFilter } from "./ServerActivityDrilldown";
import ModPermissionsDrilldown from "./ModPermissionsDrilldown";
import styles from "./ModViewPanel.module.css";

interface PermissionCatalogEntry {
  key: string;
  category: string;
  bit_position: number;
  description?: string | null;
  /** Discord's official display label (falls back to the title-cased key). */
  label?: string | null;
  /** 0/1 — dangerous perm (shield "Elevated" badge). */
  elevated: number;
  /** 0/1 — mod-tier perm ("Moderator" tag). */
  moderator: number;
}

interface EffectivePerms {
  bits: string;
  permissions: string[];
  is_owner: boolean;
  is_admin: boolean;
}

interface UserLite {
  user_id: number;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

interface Props {
  guildId: number;
  member: GuildMember;
  /** Full guild roles (with `permissions_bits`) — for the Mod Permissions
   *  "granting roles" computation + the Roles section. */
  guildRoles: Role[];
  /** Hierarchy gate (can the current user moderate this member). */
  canManageTarget: boolean;
  isSelf: boolean;
  onClose: () => void;
  onMessage: () => void;
  onKick: () => void;
  onBan: () => void;
  onTimeout: (durationMs: number) => void;
  onRemoveTimeout: () => void;
  onCopyId: () => void;
  onAddRole: (e: React.MouseEvent) => void;
}

const TIMEOUT_DURATIONS: { label: string; ms: number }[] = [
  { label: "60 Secs", ms: 60_000 },
  { label: "5 Mins", ms: 5 * 60_000 },
  { label: "10 Mins", ms: 10 * 60_000 },
  { label: "1 Hour", ms: 60 * 60_000 },
  { label: "1 Day", ms: 24 * 60 * 60_000 },
  { label: "1 Week", ms: 7 * 24 * 60 * 60_000 },
];

/** Active drill-down sub-view (replaces the section list when set). */
type DrillView =
  | { kind: "activity"; filter: ActivityFilter }
  | { kind: "perms" };

function memberName(m: GuildMember): string {
  return m.nickname || m.display_name || m.username || "Unknown";
}

/** Date only — "May 25, 2026" (Account section). Local TZ. */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Mix a hex toward white by `pct` (0–1) for the banner gradient fall-off. */
function lighten(hex: string, pct: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  const mix = (c: number) => Math.round(c + (255 - c) * pct);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

/**
 * Server Settings → Members → **Mod View** panel. A right-anchored, full-height
 * popup with a role-colored banner, functional action icons (Message / Kick /
 * Ban / Timeout / Copy ID), and Server Activity / Mod Permissions / Roles /
 * Account / Moderator Action Log sections. Read-mostly: actions reuse the
 * MembersSection handlers passed in as props.
 */
export default function ModViewPanel({
  guildId,
  member,
  guildRoles,
  canManageTarget,
  isSelf,
  onClose,
  onMessage,
  onKick,
  onBan,
  onTimeout,
  onRemoveTimeout,
  onCopyId,
  onAddRole,
}: Props) {
  const userId = member.user_id;
  const router = useRouter();
  const perms = useGuildPermissions(guildId);
  const [timeoutOpen, setTimeoutOpen] = useState(false);
  // Drill-down sub-view: null = the section list; otherwise the Server Activity
  // message list (filtered) or the All Granted Permissions page.
  const [drilldown, setDrilldown] = useState<DrillView | null>(null);

  // Full member detail (roles[] + inviter + timeout) — the bulk list row omits these.
  const { data: detail } = useSWR<GuildMember>(MEMBER_ENDPOINTS.detail(guildId, userId), fetcher);
  const { data: activity } = useSWR<MemberActivity>(
    MEMBER_ENDPOINTS.activity(guildId, userId),
    fetcher,
  );
  const { data: memberPerms } = useSWR<EffectivePerms>(
    PERMISSION_ENDPOINTS.memberPerms(guildId, userId),
    fetcher,
  );
  const { data: catalog } = useSWR<PermissionCatalogEntry[]>(
    ROLE_ENDPOINTS.permissionsCatalog(guildId),
    fetcher,
  );
  const { data: auditEntries } = useSWR<AuditLogEntry[]>(
    AUDIT_LOG_ENDPOINTS.list(guildId, { userId, actionTypes: MEMBER_MOD_ACTIONS, limit: 50 }),
    fetcher,
  );

  // Resolve the distinct actor ids in the action log to names (one batch call).
  const actorIds = useMemo(
    () => Array.from(new Set((auditEntries ?? []).map((e) => e.actor_id))),
    [auditEntries],
  );
  const { data: actors } = useSWR<UserLite[]>(
    actorIds.length > 0 ? USER_ENDPOINTS.byIds(actorIds) : null,
    fetcher,
  );
  const actorById = useMemo(() => {
    const map = new Map<number, string>();
    for (const u of actors ?? []) map.set(u.user_id, u.display_name || u.username || `User ${u.user_id}`);
    return map;
  }, [actors]);

  // ESC: in the drill-down it goes back to the section list; otherwise it closes
  // the panel. stopPropagation so the Settings modal never also closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (drilldown) setDrilldown(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, drilldown]);

  const name = memberName(member);
  const roleColor = member.top_role_color ?? "#5865F2";
  const bannerStyle: React.CSSProperties = {
    backgroundImage: `linear-gradient(${roleColor} 0%, ${lighten(roleColor, 0.45)} 100%)`,
  };

  const roles = detail?.roles ?? [];
  const timedOut = Boolean(
    detail?.communication_disabled_until &&
      new Date(detail.communication_disabled_until).getTime() > Date.now(),
  );

  // Mod Permissions count — "ALL (N)" when the member has every flag.
  const catalogTotal = catalog?.length ?? 0;
  const grantedKeys = memberPerms?.permissions ?? [];
  const hasAll = Boolean(memberPerms?.is_owner || memberPerms?.is_admin) || (catalogTotal > 0 && grantedKeys.length >= catalogTotal);
  const permCountLabel = hasAll ? `ALL (${catalogTotal || grantedKeys.length})` : String(grantedKeys.length);

  const canKick = perms.has("kick_members") && canManageTarget && !isSelf;
  const canBan = perms.has("ban_members") && canManageTarget && !isSelf;
  const canTimeout = perms.has("timeout_members") && canManageTarget && !isSelf;
  const canManageRoles = perms.has("manage_roles") && canManageTarget;

  const actions: { key: string; icon: typeof ChatIcon; label: string; enabled: boolean; onClick: () => void }[] = [
    { key: "message", icon: ChatIcon, label: "Message", enabled: !isSelf, onClick: onMessage },
    { key: "kick", icon: MemberKickIcon, label: "Kick", enabled: canKick, onClick: onKick },
    { key: "ban", icon: GavelIcon, label: "Ban", enabled: canBan, onClick: onBan },
    { key: "timeout", icon: TimeoutIcon, label: "Timeout", enabled: canTimeout, onClick: () => setTimeoutOpen((v) => !v) },
    // Copy User ID is intentionally disabled in the Mod View action bar (per spec).
    { key: "copy", icon: IdCardIcon, label: "Copy User ID", enabled: false, onClick: onCopyId },
  ];

  const handleJump = (channelId: number, messageId: number) => {
    // Navigate to the message in its channel; the Settings overlay closes on the
    // route change (ServerChannelSidebar's pathname effect).
    router.push(`/channels/${guildId}/${channelId}/${messageId}`);
  };

  // SSR guard goes after all hooks so hook order is unconditional.
  if (typeof document === "undefined") return null;

  return createPortal(
    <div className={styles.overlay} onMouseDown={onClose} role="presentation">
      <div
        className={styles.panel}
        style={bannerStyle}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Mod View — ${name}`}
      >
        <div className={styles.tint} aria-hidden="true" />
        <div className={styles.content}>
          {/* ── Fixed header card: avatar + name + action icons ── */}
          <div className={styles.headerCard}>
            <div className={styles.headerTop}>
              <div className={styles.identity}>
                <Avatar
                  src={member.user_avatar_url || member.avatar_url}
                  alt={name}
                  seed={userId}
                  size={48}
                />
                <div className={styles.names}>
                  <span className={styles.displayName}>{name}</span>
                  <span className={styles.username}>{member.username}</span>
                </div>
              </div>
              <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
                <CloseIcon width={24} height={24} />
              </button>
            </div>
            <div className={styles.actionRow}>
              {actions.map((a) => (
                <Tooltip key={a.key} label={a.label}>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    aria-label={a.label}
                    disabled={!a.enabled}
                    onClick={a.enabled ? a.onClick : undefined}
                  >
                    <a.icon width={20} height={20} />
                  </button>
                </Tooltip>
              ))}
              {timeoutOpen && canTimeout && (
                <div className={styles.timeoutMenu} role="menu">
                  {TIMEOUT_DURATIONS.map((d) => (
                    <button
                      key={d.ms}
                      type="button"
                      role="menuitem"
                      className={styles.timeoutItem}
                      onClick={() => {
                        onTimeout(d.ms);
                        setTimeoutOpen(false);
                      }}
                    >
                      {d.label}
                    </button>
                  ))}
                  {timedOut && (
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.timeoutItem} ${styles.timeoutRemove}`}
                      onClick={() => {
                        onRemoveTimeout();
                        setTimeoutOpen(false);
                      }}
                    >
                      Remove Timeout
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ── Sections card: fixed bar + scrollable body, or the Activity drill-down ── */}
          <div className={styles.sectionsCard}>
            {drilldown ? (
              <>
                <div className={styles.modViewBar}>
                  <button
                    type="button"
                    className={styles.backBtn}
                    onClick={() => setDrilldown(null)}
                  >
                    <ArrowLeftIcon width={20} height={20} />
                    Back
                  </button>
                  <button
                    type="button"
                    className={styles.escPill}
                    onClick={() => setDrilldown(null)}
                  >
                    ESC
                  </button>
                </div>
                {drilldown.kind === "activity" ? (
                  <ServerActivityDrilldown
                    key={drilldown.filter}
                    guildId={guildId}
                    userId={userId}
                    filter={drilldown.filter}
                    onJump={handleJump}
                  />
                ) : (
                  <ModPermissionsDrilldown
                    catalog={catalog ?? []}
                    grantedKeys={grantedKeys}
                    isOwner={Boolean(memberPerms?.is_owner)}
                    guildRoles={guildRoles}
                    memberRoleIds={roles.map((r) => r.role_id)}
                  />
                )}
              </>
            ) : (
              <>
                <div className={styles.modViewBar}>
                  <span className={styles.modViewTitle}>
                    <GavelIcon width={20} height={20} />
                    Mod View
                  </span>
                  <button type="button" className={styles.escPill} onClick={onClose}>
                    ESC
                  </button>
                </div>

                <div className={styles.scroll}>
                  {/* Server Activity */}
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Server Activity</h3>
                <div className={styles.card}>
                  <ActivityRow icon={ChatIcon} label="Messages" value={activity?.messages} onClick={() => setDrilldown({ kind: "activity", filter: "all" })} />
                  <ActivityRow icon={LinkIcon} label="Links" value={activity?.links} onClick={() => setDrilldown({ kind: "activity", filter: "links" })} />
                  <ActivityRow icon={ImageAttachmentIcon} label="Media" value={activity?.media} onClick={() => setDrilldown({ kind: "activity", filter: "media" })} />
                </div>
              </section>

              {/* Mod Permissions — opens the All Granted Permissions page */}
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Mod Permissions</h3>
                <div className={styles.card}>
                  <button
                    type="button"
                    className={styles.permHeader}
                    onClick={() => setDrilldown({ kind: "perms" })}
                  >
                    <span className={styles.permCount}>{permCountLabel}</span>
                    <ChevronRightIcon width={20} height={20} />
                  </button>
                </div>
              </section>

              {/* Roles */}
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Roles</h3>
                <div className={styles.card}>
                  <div className={styles.rolesWrap}>
                    {roles.map((r) => (
                      <RolePill key={r.role_id} name={r.name} color={roleColorHex(r.color)} />
                    ))}
                    {canManageRoles && (
                      <button
                        type="button"
                        className={styles.addRole}
                        aria-label="Add role"
                        onClick={onAddRole}
                      >
                        <PlusIcon width={14} height={14} />
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Account */}
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Account</h3>
                <div className={styles.card}>
                  <div className={styles.acctRow}>
                    <span className={styles.acctIconCheck}>
                      <CheckIcon width={18} height={18} />
                    </span>
                    <span className={styles.acctLabel}>Passed Verification Level</span>
                    <span className={styles.acctCheckTrailing}>
                      <CheckIcon width={18} height={18} />
                    </span>
                  </div>
                  <div className={styles.acctRow}>
                    <DiscordLogoIcon width={18} height={18} className={styles.acctIcon} />
                    <span className={styles.acctLabel}>Discord Join Date</span>
                    <span className={styles.acctValue}>
                      {member.user_created_at ? formatDate(member.user_created_at) : "—"}
                    </span>
                  </div>
                  <div className={styles.acctRow}>
                    <GavelIcon width={18} height={18} className={styles.acctIcon} />
                    <span className={styles.acctLabel}>Server Join Date</span>
                    <span className={styles.acctValue}>{formatDate(member.joined_at)}</span>
                  </div>
                  <div className={styles.acctRow}>
                    <LinkIcon width={18} height={18} className={styles.acctIcon} />
                    <span className={styles.acctLabel}>Join Method</span>
                    <div className={styles.joinMethodValue}>
                      {member.join_source_id ? (
                        <span className={styles.joinCode}>
                          <LinkIcon width={14} height={14} />
                          {member.join_source_id}
                        </span>
                      ) : (
                        <span className={styles.acctValue}>Unknown</span>
                      )}
                      {detail?.inviter && (
                        <span className={styles.invitedBy}>
                          Invited by{" "}
                          <Avatar
                            src={detail.inviter.avatar_url}
                            alt={detail.inviter.display_name || detail.inviter.username || "Inviter"}
                            seed={detail.inviter.user_id}
                            size={16}
                          />
                          <span className={styles.invitedByName}>
                            {detail.inviter.display_name || detail.inviter.username}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Moderator Action Log */}
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Moderator Action Log</h3>
                {(auditEntries ?? []).length === 0 ? (
                  <div className={styles.emptyLog}>No moderator actions.</div>
                ) : (
                  <div className={styles.logList}>
                    {(auditEntries ?? []).map((e) => {
                      const f = formatAuditEntry(e, actorById.get(e.actor_id) ?? `User ${e.actor_id}`);
                      return (
                        <div key={e.log_id} className={styles.logEntry}>
                          <div className={styles.logHead}>
                            <span className={styles.logTitle}>{f.title}</span>
                            <span className={styles.logDate}>
                              {new Date(e.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <div className={styles.logDetail}>{f.detail}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ActivityRow({
  icon: Icon,
  label,
  value,
  onClick,
}: {
  icon: typeof ChatIcon;
  label: string;
  value: number | undefined;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.activityRow} onClick={onClick}>
      <Icon width={20} height={20} className={styles.activityIcon} />
      <span className={styles.activityLabel}>{label}</span>
      <span className={styles.activityValue}>{value ?? 0}</span>
      <ChevronRightIcon width={20} height={20} className={styles.activityChevron} />
    </button>
  );
}
