"use client";

import React, { useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, ROLE_ENDPOINTS } from "@/api/endpoints";
import type { GuildMember, Role } from "@/lib/discord";
import type { ProfilePopoutUser } from "@/components/MessageItem";
import { roleColorHex } from "@/lib/roleColor";
import { useCurrentUser } from "@/lib/useCurrentUser";
import Avatar from "@/components/common/Avatar";
import MemberContextMenu from "@/components/MemberContextMenu";
import { OwnerCrownIcon } from "@/components/icons";
import UserContextMenu from "@/components/UserContextMenu";
import styles from "./MemberListPanel.module.css";

interface Props {
  /** Server mode — fetches `GET /guilds/{id}/members` and splits into
   *  Online / Offline sections. */
  serverId?: number;
  /** Active channel being viewed (server mode). When set, the roster is scoped
   *  to members who can `view_channels` in this channel — members without view
   *  access don't appear in the panel. Omitted/null ⇒ full guild roster. */
  channelId?: number | null;
  /** Group-DM mode — render this pre-built roster as a single "Members — N"
   *  section (owner first, online before offline, offline dimmed). When set,
   *  `serverId` is ignored and no fetch happens. */
  members?: GuildMember[];
  /** Group-DM channel id (group mode only) — targets the remove-recipient /
   *  transfer-owner mutations the member context menu fires. */
  groupChannelId?: number;
  /** Group-DM owner's user id (group mode only) — drives the owner-only context
   *  menu rows (Remove From Group / Make Group Owner). */
  groupOwnerId?: number;
  /** Open the user-profile popout anchored to a clicked member row. The
   *  `guildId` (server mode only) enables the Roles area in the popout. */
  onOpenProfile?: (rect: DOMRect, user: ProfilePopoutUser, guildId?: number) => void;
}

/** Resolve the in-server display name: guild nickname → user display_name →
 *  user username → fallback. Matches Discord's precedence. */
function memberName(m: GuildMember): string {
  return m.nickname || m.display_name || m.username || `User ${m.user_id}`;
}

/** Which avatar to show: member.avatar_url (per-guild override) →
 *  user_avatar_url (account-level) → null (Avatar atom falls back to the
 *  Clyde default colored by `seed`). */
function memberAvatar(m: GuildMember): string | null {
  return m.avatar_url || m.user_avatar_url || null;
}

/** Sort members alphabetically by displayed name, case-insensitive — Discord's
 *  default ordering inside a section. */
function byName(a: GuildMember, b: GuildMember): number {
  return memberName(a).localeCompare(memberName(b), undefined, { sensitivity: "base" });
}

/** Among `candidates` (already a subset of the guild's roles), pick the one
 *  with the highest `position` that the member actually has. Returns null when
 *  the member has none of the candidate roles. */
function highestRoleAmong(
  member: GuildMember,
  candidates: Role[],
  byId: Map<number, Role>,
): Role | null {
  if (!member.role_ids || member.role_ids.length === 0) return null;
  const owned = new Set(member.role_ids);
  let best: Role | null = null;
  for (const r of candidates) {
    if (owned.has(r.role_id) && byId.has(r.role_id)) {
      if (!best || r.position > best.position) best = r;
    }
  }
  return best;
}

/** The CSS color for a member's name: their highest **colored** role (any role
 *  with a non-zero `color`, hoisted or not), computed from `role_ids`. Falls
 *  back to the server-hydrated `top_role_color` when `role_ids` is absent. */
function nameColorFor(
  member: GuildMember,
  coloredRoles: Role[],
  byId: Map<number, Role>,
): string | undefined {
  if (member.role_ids && member.role_ids.length > 0) {
    const role = highestRoleAmong(member, coloredRoles, byId);
    return roleColorHex(role?.color) ?? undefined;
  }
  return member.top_role_color ?? undefined;
}

/** One rendered section of the server member list. */
interface MemberSection {
  /** Stable key for React (section title is not guaranteed unique vs. a role
   *  literally named "Online", so we prefix). */
  key: string;
  title: string;
  members: GuildMember[];
  /** Offline rows render dimmed. */
  dimmed: boolean;
}

/**
 * Right-side member list panel (Discord's "Members" sidebar). Groups members
 * into Online (status !== "offline" and not null) and Offline sections, with
 * sticky section headers showing the count. The offline section is dimmed.
 *
 * Conditionally rendered by ServerView when the user toggles the Members
 * icon in the channel header. Backend: GET /api/guilds/{id}/members returns
 * hydrated rows (display name, status, top role color, owner flag).
 */
export default function MemberListPanel({
  serverId,
  channelId,
  members,
  groupChannelId,
  groupOwnerId,
  onOpenProfile,
}: Props) {
  const { userId: meId } = useCurrentUser();
  // Right-click context menu state (Discord shows a different menu for your own
  // row vs. another member). Anchored at the cursor.
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    member: GuildMember;
  } | null>(null);

  const openMenu = (e: React.MouseEvent, member: GuildMember) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, member });
  };

  // Group-DM mode passes `members` directly; server mode fetches by id. The key
  // includes `channel_id` when a channel is active so the roster is scoped to
  // members who can view it (separate SWR cache from the unscoped roster).
  const groupMode = members !== undefined;
  const { data, isLoading } = useSWR<GuildMember[]>(
    !groupMode && serverId !== undefined
      ? GUILD_ENDPOINTS.members(serverId, channelId ?? undefined)
      : null,
    fetcher,
  );
  // Guild roles drive hoisted grouping + name colors. Skipped in group-DM mode.
  const { data: roles } = useSWR<Role[]>(
    !groupMode && serverId !== undefined
      ? ROLE_ENDPOINTS.list(serverId)
      : null,
    fetcher,
  );

  // Group-DM mode keeps the legacy single Online-then-Offline split.
  const { online, offline } = useMemo(() => {
    const source = groupMode ? members ?? [] : data ?? [];
    const rows = source.slice().sort(byName);
    const on: GuildMember[] = [];
    const off: GuildMember[] = [];
    for (const m of rows) {
      // Treat unknown / null status as offline, matching Discord.
      if (m.status && m.status !== "offline") on.push(m);
      else off.push(m);
    }
    // Owner floats to the top of the Online list (Discord shows owner first).
    on.sort((a, b) => (b.is_owner ? 1 : 0) - (a.is_owner ? 1 : 0));
    return { online: on, offline: off };
  }, [groupMode, members, data]);

  // Server mode: group ONLINE members under their highest hoisted role, with
  // hoisted-role sections (position-desc) first, then a catch-all "Online"
  // section, then a single collapsed "Offline" section. When members lack
  // `role_ids` (older data) this gracefully degrades to plain Online/Offline.
  const { sections, byId, coloredRoles } = useMemo(() => {
    const allRoles = roles ?? [];
    // role_id → Role, plus a position-desc sorted copy for "highest" lookups.
    const idMap = new Map<number, Role>();
    for (const r of allRoles) idMap.set(r.role_id, r);
    const sorted = allRoles.slice().sort((a, b) => b.position - a.position);
    const colored = sorted.filter((r) => r.color > 0);
    const hoisted = sorted.filter((r) => r.hoist && !r.is_default);

    const built: MemberSection[] = [];

    // Online members can only be grouped by hoisted role when we have both the
    // role list and per-member role_ids. Detect that up front.
    const anyRoleIds = online.some((m) => m.role_ids && m.role_ids.length > 0);
    const canGroup = hoisted.length > 0 && anyRoleIds;

    if (canGroup) {
      // Bucket each online member into their highest hoisted role, else "Online".
      const buckets = new Map<number, GuildMember[]>();
      const ungrouped: GuildMember[] = [];
      for (const m of online) {
        const role = highestRoleAmong(m, hoisted, idMap);
        if (role) {
          const list = buckets.get(role.role_id) ?? [];
          list.push(m);
          buckets.set(role.role_id, list);
        } else {
          ungrouped.push(m);
        }
      }
      // Emit hoisted sections in position-desc order, skipping empty buckets.
      for (const role of hoisted) {
        const list = buckets.get(role.role_id);
        if (list && list.length > 0) {
          built.push({
            key: `role-${role.role_id}`,
            title: role.name,
            members: list,
            dimmed: false,
          });
        }
      }
      if (ungrouped.length > 0) {
        built.push({ key: "online", title: "Online", members: ungrouped, dimmed: false });
      }
    } else if (online.length > 0) {
      // Fallback: no hoisted roles / no role_ids → single "Online" section.
      built.push({ key: "online", title: "Online", members: online, dimmed: false });
    }

    // Offline is always one collapsed section (Discord never hoists offline).
    if (offline.length > 0) {
      built.push({ key: "offline", title: "Offline", members: offline, dimmed: true });
    }

    return { sections: built, byId: idMap, coloredRoles: colored };
  }, [roles, online, offline]);

  // Group DMs render a single "Members — N" section (owner first, online
  // before offline, offline rows dimmed) rather than the server Online/Offline
  // split.
  if (groupMode) {
    const ordered = [...online, ...offline];
    return (
      <aside className={styles.panel} aria-label="Members">
        {ordered.length === 0 ? (
          <p className={styles.empty}>No members.</p>
        ) : (
          <Section title="Members" count={ordered.length}>
            {ordered.map((m) => (
              <MemberRow
                key={m.member_id}
                member={m}
                dimmed={!m.status || m.status === "offline"}
                onOpenProfile={onOpenProfile}
                onContextMenu={openMenu}
              />
            ))}
          </Section>
        )}
        {menu && (
          <MemberContextMenu
            x={menu.x}
            y={menu.y}
            userId={menu.member.user_id}
            name={memberName(menu.member)}
            username={menu.member.username ?? undefined}
            displayName={menu.member.display_name}
            isSelf={meId !== undefined && menu.member.user_id === meId}
            avatarUrl={memberAvatar(menu.member)}
            status={menu.member.status ?? undefined}
            variant="group"
            channelId={groupChannelId}
            isGroupOwner={groupOwnerId !== undefined && meId === groupOwnerId}
            targetIsOwner={groupOwnerId !== undefined && menu.member.user_id === groupOwnerId}
            onClose={() => setMenu(null)}
          />
        )}
      </aside>
    );
  }

  return (
    <aside className={styles.panel} aria-label="Members">
      {isLoading && <p className={styles.empty}>Loading members…</p>}

      {!isLoading &&
        sections.map((sec) => (
          <Section key={sec.key} title={sec.title} count={sec.members.length} dimmed={sec.dimmed}>
            {sec.members.map((m) => (
              <MemberRow
                key={m.member_id}
                member={m}
                dimmed={sec.dimmed}
                nameColor={nameColorFor(m, coloredRoles, byId)}
                guildId={serverId}
                onOpenProfile={onOpenProfile}
                onContextMenu={openMenu}
              />
            ))}
          </Section>
        ))}

      {!isLoading && sections.length === 0 && (
        <p className={styles.empty}>No members.</p>
      )}

      {menu && (
        <MemberContextMenu
          x={menu.x}
          y={menu.y}
          userId={menu.member.user_id}
          name={memberName(menu.member)}
          username={menu.member.username ?? undefined}
          displayName={menu.member.display_name}
          isSelf={meId !== undefined && menu.member.user_id === meId}
          guildId={serverId}
          avatarUrl={memberAvatar(menu.member)}
          status={menu.member.status ?? undefined}
          onClose={() => setMenu(null)}
        />
      )}
    </aside>
  );
}

interface SectionProps {
  title: string;
  count: number;
  /** Dimming is applied per-row (see MemberRow) — Discord keeps section
   *  headers at full opacity even when the section's rows are dimmed.
   *  This prop exists on the wrapper for callsite clarity / future use. */
  dimmed?: boolean;
  children: React.ReactNode;
}

function Section({ title, count, children }: SectionProps) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionHead}>
        <span className={styles.sectionName}>{title}</span>
        <span className={styles.sectionCount}>— {count}</span>
      </h3>
      <ul className={styles.list}>{children}</ul>
    </section>
  );
}

interface RowProps {
  member: GuildMember;
  dimmed?: boolean;
  /** Precomputed name color (server mode derives it from `role_ids`). When
   *  omitted (group-DM mode) we fall back to the server-hydrated
   *  `top_role_color`. */
  nameColor?: string;
  guildId?: number;
  onOpenProfile?: (rect: DOMRect, user: ProfilePopoutUser, guildId?: number) => void;
  /** Optional panel-level right-click handler (group-DM mode only). When
   *  provided the row defers to this callback and the inline UserContextMenu
   *  is not rendered. */
  onContextMenu?: (e: React.MouseEvent, member: GuildMember) => void;
}

function MemberRow({ member, dimmed, nameColor, guildId, onOpenProfile, onContextMenu }: RowProps) {
  const name = memberName(member);
  const avatar = memberAvatar(member);
  const statusClass = statusDotClass(member.status);
  const color = nameColor ?? member.top_role_color ?? undefined;
  const clickable = !!onOpenProfile;
  const { userId: currentUserId } = useCurrentUser();
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const popoutUser: ProfilePopoutUser = {
    user_id: member.user_id,
    username: member.username ?? `User ${member.user_id}`,
    display_name: member.nickname ?? member.display_name ?? null,
    avatar_url: avatar,
    status: member.status ?? "offline",
  };
  const open = (e: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>) => {
    if (!onOpenProfile) return;
    onOpenProfile(e.currentTarget.getBoundingClientRect(), popoutUser, guildId);
  };
  return (
    <li
      data-member-id={member.member_id}
      className={`${styles.row} ${dimmed ? styles.rowDimmed : ""} ${clickable ? styles.rowClickable : ""}`}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? open : undefined}
      onContextMenu={
        onContextMenu
          ? (e) => onContextMenu(e, member)
          : (e) => {
              e.preventDefault();
              setMenuPos({ x: e.clientX, y: e.clientY });
            }
      }
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                open(e);
              }
            }
          : undefined
      }
    >
      <div className={styles.avatarWrap} aria-label={`${name}, ${member.status ?? "offline"}`}>
        <Avatar alt={name} src={avatar} seed={member.user_id} size={32} />
        {!dimmed && member.status && (
          <span className={`${styles.statusDot} ${statusClass}`} aria-hidden="true" />
        )}
      </div>
      <div className={styles.nameWrap}>
        <span
          className={`${styles.name} ${color ? "rc-name" : ""}`}
          style={color ? ({ "--role-color": color } as React.CSSProperties) : undefined}
        >
          {name}
        </span>
        {member.is_owner && (
          <OwnerCrownIcon className={styles.ownerIcon} width={14} height={14} />
        )}
      </div>
      {menuPos && !onContextMenu && (
        <UserContextMenu
          x={menuPos.x}
          y={menuPos.y}
          serverId={guildId ?? 0}
          isSelf={currentUserId === member.user_id}
          surface="member-list"
          user={popoutUser}
          onOpenProfile={(rect, u) => onOpenProfile?.(rect, u, guildId)}
          onClose={() => setMenuPos(null)}
        />
      )}
    </li>
  );
}

function statusDotClass(status: string | null): string {
  switch (status) {
    case "online": return styles.statusOnline;
    case "idle": return styles.statusIdle;
    case "dnd": return styles.statusDnd;
    default: return styles.statusOffline;
  }
}
