"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  BAN_ENDPOINTS,
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
  INVITE_ENDPOINTS,
  MEMBER_ENDPOINTS,
  ROLE_ENDPOINTS,
} from "@/api/endpoints";
import ContextMenu, { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Select from "@/components/common/Select";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import { invalidatePermissions, useGuildPermissions } from "@/lib/usePermissions";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { useShiftMetaKey } from "@/lib/useShiftKey";
import { roleColorHex } from "@/lib/roleColor";
import type { GuildMember, Role } from "@/lib/discord";
import UserProfileModal, { type UserSummary } from "@/views/FriendsView/UserProfileModal";
import BlockDialog from "@/views/FriendsView/BlockDialog";
import IgnoreDialog from "@/views/FriendsView/IgnoreDialog";
import MembersToolbar from "./MembersToolbar";
import MembersTable from "./MembersTable";
import MembersEmptyState from "./MembersEmptyState";
import MembersPagination from "./MembersPagination";
import AddRolePopover from "./AddRolePopover";
import PruneDialog from "./PruneDialog";
import TransferOwnershipDialog from "./TransferOwnershipDialog";
import ModViewPanel from "./ModView/ModViewPanel";
import { buildMemberMenuItems } from "./memberRowMenu";
import MembersActionBar from "./MembersActionBar";
import MemberFilterPopover from "./MemberFilterPopover";
import DateRangeFilter from "./DateRangeFilter";
import MultiCheckFilter, { MultiCheckOption } from "./MultiCheckFilter";
import JoinMethodFilter from "./JoinMethodFilter";
import { dateFilterActive, dateFilterPasses, SIGNAL_OPTIONS } from "./filterConfig";
import type {
  DateFilter,
  FilterColumn,
  JoinMethodValue,
  MemberSortDir,
  MemberSortField,
  PageSize,
} from "./types";
import styles from "./MembersSection.module.css";

interface Props {
  guildId: number;
  /** When set, open the Mod View panel for this member as soon as the roster
   *  loads. Used by the user right-click "Open in Mod View" (which opens Server
   *  Settings → Members deep-linked to this member). */
  initialModViewUserId?: number | null;
}

interface MenuAnchor {
  x: number;
  y: number;
  member: GuildMember;
}

const PAGE_SIZES: PageSize[] = [12, 25, 50, 100];
const PAGE_SIZE_OPTIONS = PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }));

function memberName(m: GuildMember): string {
  return m.nickname || m.display_name || m.username || "Unknown";
}

// The backend page cap is 1000; the table filters/sorts/paginates client-side
// and so needs the WHOLE guild, not the first page. Exhaust the `after`
// (member_id) cursor so a guild with >1000 members isn't silently truncated.
// The 1000-iteration ceiling is a runaway-loop backstop (→ 1M members), far
// above any realistic guild — never the practical stop, which is a short page.
const MEMBER_PAGE = 1000;
async function fetchAllGuildMembers(guildId: number): Promise<GuildMember[]> {
  const all: GuildMember[] = [];
  let after = 0;
  for (let i = 0; i < 1000; i++) {
    const page = await fetcher<GuildMember[]>(
      MEMBER_ENDPOINTS.list(guildId, { limit: MEMBER_PAGE, after }),
    );
    all.push(...page);
    if (page.length < MEMBER_PAGE) break;
    after = page[page.length - 1].member_id;
  }
  return all;
}

/** Map a guild member onto the `UserSummary` shape the profile / restrict
 *  dialogs expect (they key off the global user, not the per-server member). */
function toUserSummary(m: GuildMember): UserSummary {
  return {
    user_id: m.user_id,
    username: m.username ?? "",
    display_name: m.display_name ?? null,
    avatar_url: m.user_avatar_url ?? null,
    account_created_at: m.user_created_at ?? undefined,
    bio: m.bio ?? null,
    status: m.status ?? undefined,
  };
}

/**
 * Server Settings → People → Members. Renders the "Recent Members" table.
 *
 * The whole guild is fetched by exhausting the page cursor (each page caps at
 * 1000) and search + per-column filters + sort + pagination all run
 * client-side, so filters apply guild-wide (not just the visible page) and a
 * guild over 1000 members isn't truncated. Member roles are write-only, so the ROLES column
 * shows a single top-role pill (resolved by colour) + an add-only "+" popover.
 */
export default function MembersSection({ guildId, initialModViewUserId }: Props) {
  const { mutate: globalMutate } = useSWRConfig();
  const router = useRouter();
  const perms = useGuildPermissions(guildId);
  const { userId: currentUserId } = useCurrentUser();
  // Hold Shift+Meta to reveal absolute timestamps in the date columns.
  const exactTime = useShiftMetaKey();

  const [searchValue, setSearchValue] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [sortField, setSortField] = useState<MemberSortField>("joined");
  const [sortDir, setSortDir] = useState<MemberSortDir>("desc");
  const [pageSize, setPageSize] = useState<PageSize>(12);
  // Zero-based page index into the client-side filtered+sorted result set.
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // ── Per-column filters (client-side, guild-wide) ──────────────────────────
  const [memberSinceFilter, setMemberSinceFilter] = useState<DateFilter>({ preset: "all" });
  const [joinedDiscordFilter, setJoinedDiscordFilter] = useState<DateFilter>({ preset: "all" });
  const [joinMethodFilter, setJoinMethodFilter] = useState<JoinMethodValue>({ kind: "all" });
  const [roleFilter, setRoleFilter] = useState<number[]>([]);
  const [signalFilter, setSignalFilter] = useState<string[]>([]);
  const [filterAnchor, setFilterAnchor] = useState<{ col: FilterColumn; rect: DOMRect } | null>(null);
  // "Show Members In Channel List" is a server-level preference Discord exposes
  // here; the channel-list members view isn't built in this instance, so the
  // toggle is rendered disabled (off).
  const [showInChannelList, setShowInChannelList] = useState(false);

  const [sortMenu, setSortMenu] = useState<{ x: number; y: number } | null>(null);
  const [rowMenu, setRowMenu] = useState<MenuAnchor | null>(null);
  const [addRoleAnchor, setAddRoleAnchor] = useState<MenuAnchor | null>(null);
  const [pruneOpen, setPruneOpen] = useState(false);
  const [kickTarget, setKickTarget] = useState<GuildMember | null>(null);
  // Ban confirm targets — one member (from the row menu) or many (from the
  // bulk action bar). Empty = the confirm dialog is closed.
  const [banTargets, setBanTargets] = useState<GuildMember[]>([]);
  const [nicknameTarget, setNicknameTarget] = useState<GuildMember | null>(null);
  const [nicknameValue, setNicknameValue] = useState("");
  const [profileTarget, setProfileTarget] = useState<GuildMember | null>(null);
  const [restrictTarget, setRestrictTarget] = useState<GuildMember | null>(null);
  const [restrictMode, setRestrictMode] = useState<"block" | "ignore">("block");
  const [transferTarget, setTransferTarget] = useState<GuildMember | null>(null);
  const [modViewTarget, setModViewTarget] = useState<GuildMember | null>(null);
  const [busy, setBusy] = useState(false);

  // Debounce typing → activeQuery (250 ms); Enter / Search button commit now.
  useEffect(() => {
    const t = window.setTimeout(() => setActiveQuery(searchValue.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchValue]);

  // Whole guild, fetched by exhausting the page cursor (the endpoint caps each
  // page at 1000), so client-side filters/sort/pagination narrow across EVERY
  // member, not just the first page. The key stays a string with the
  // MEMBER_ENDPOINTS.list(guildId) prefix so revalidateMembers' matcher hits it.
  const listKey = useMemo(() => MEMBER_ENDPOINTS.list(guildId, { limit: 1000 }), [guildId]);
  const { data, error, isLoading } = useSWR<GuildMember[]>(
    listKey,
    () => fetchAllGuildMembers(guildId),
  );
  const { data: rolesData } = useSWR<Role[]>(ROLE_ENDPOINTS.list(guildId), fetcher);
  const { data: invitesData } = useSWR<{ code: string }[]>(INVITE_ENDPOINTS.list(guildId), fetcher);
  const { data: guildData } = useSWR<{ name: string }>(GUILD_ENDPOINTS.detail(guildId), fetcher);
  const guildName = guildData?.name ?? "this server";

  const rawMembers = useMemo(() => data ?? [], [data]);
  const roles = useMemo(() => rolesData ?? [], [rolesData]);
  const inviteCodes = useMemo(() => (invitesData ?? []).map((i) => i.code), [invitesData]);

  // Deep-link: the user right-click "Open in Mod View" opens this section with
  // `initialModViewUserId`. Open the Mod View panel for that member once the
  // roster has loaded. The ref guards against re-opening on every render (and
  // resets when the deep-link clears, so the next request re-fires).
  const consumedModViewId = useRef<number | null>(null);
  useEffect(() => {
    if (initialModViewUserId == null) {
      consumedModViewId.current = null;
      return;
    }
    if (consumedModViewId.current === initialModViewUserId) return;
    const target = rawMembers.find((m) => m.user_id === initialModViewUserId);
    if (target) {
      consumedModViewId.current = initialModViewUserId;
      setModViewTarget(target);
    }
  }, [initialModViewUserId, rawMembers]);

  // Client-side search → per-column filters → sort over the full guild.
  const displayed = useMemo(() => {
    const q = activeQuery.toLowerCase();
    const now = Date.now();
    const filtered = rawMembers.filter((m) => {
      if (q) {
        const hit =
          String(m.user_id) === activeQuery ||
          [m.username, m.display_name, m.nickname].some(
            (v) => v != null && v.toLowerCase().includes(q),
          );
        if (!hit) return false;
      }
      if (!dateFilterPasses(m.joined_at, memberSinceFilter)) return false;
      if (!dateFilterPasses(m.user_created_at, joinedDiscordFilter)) return false;
      if (joinMethodFilter.kind === "code") {
        if (!(m.join_method === "invite_code" && m.join_source_id === joinMethodFilter.code))
          return false;
      } else if (joinMethodFilter.kind === "category") {
        if (m.join_method !== joinMethodFilter.category) return false;
      }
      if (roleFilter.length > 0) {
        const ids = m.role_ids ?? [];
        if (!roleFilter.some((rid) => ids.includes(rid))) return false;
      }
      // Only "timed_out" is data-backed; other signal selections are no-ops.
      if (signalFilter.includes("timed_out")) {
        const t = m.communication_disabled_until;
        if (!(t && new Date(t).getTime() > now)) return false;
      }
      return true;
    });
    filtered.sort((a, b) => {
      let cmp: number;
      if (sortField === "name") {
        cmp = memberName(a).localeCompare(memberName(b));
      } else {
        cmp = new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime();
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return filtered;
  }, [
    rawMembers,
    activeQuery,
    sortField,
    sortDir,
    memberSinceFilter,
    joinedDiscordFilter,
    joinMethodFilter,
    roleFilter,
    signalFilter,
  ]);

  const total = displayed.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageRows = useMemo(
    () => displayed.slice(page * pageSize, page * pageSize + pageSize),
    [displayed, page, pageSize],
  );

  // Result set shrinks as filters/search change — snap back to the first page.
  useEffect(() => {
    setPage(0);
    setSelected(new Set());
  }, [
    activeQuery,
    memberSinceFilter,
    joinedDiscordFilter,
    joinMethodFilter,
    roleFilter,
    signalFilter,
    sortField,
    sortDir,
  ]);

  // Which columns currently constrain the result (drives the highlighted slider).
  const activeFilters = useMemo(() => {
    const s = new Set<FilterColumn>();
    if (dateFilterActive(memberSinceFilter)) s.add("memberSince");
    if (dateFilterActive(joinedDiscordFilter)) s.add("joinedDiscord");
    if (joinMethodFilter.kind !== "all") s.add("joinMethod");
    if (roleFilter.length > 0) s.add("roles");
    if (signalFilter.length > 0) s.add("signals");
    return s;
  }, [memberSinceFilter, joinedDiscordFilter, joinMethodFilter, roleFilter, signalFilter]);

  const anyFilterActive = activeFilters.size > 0;

  // Filter dropdown option sets.
  const roleOptions = useMemo<MultiCheckOption[]>(
    () =>
      roles
        .filter((r) => !r.is_default)
        .map((r) => ({
          value: String(r.role_id),
          label: r.name,
          color: roleColorHex(r.color) ?? "var(--role-default-color)",
        })),
    [roles],
  );

  const toggleStr = (value: string, set: React.Dispatch<React.SetStateAction<string[]>>) =>
    set((arr) => (arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value]));

  // ── Ban eligibility (hierarchy) ───────────────────────────────────────────
  // A member is selectable only if the current user can ban them: has the perm,
  // it isn't themselves, it isn't the owner, and (unless the current user is the
  // owner) their highest role outranks the target's.
  const rolePos = useMemo(() => new Map(roles.map((r) => [r.role_id, r.position])), [roles]);
  const posOf = useCallback(
    (m: GuildMember) => Math.max(0, ...(m.role_ids ?? []).map((id) => rolePos.get(id) ?? 0)),
    [rolePos],
  );
  const myPos = useMemo(() => {
    const me = rawMembers.find((m) => m.user_id === currentUserId);
    return me ? posOf(me) : 0;
  }, [rawMembers, currentUserId, posOf]);
  // Hierarchy gate — mirrors the backend `can_manage_target`: the OWNER may
  // manage anyone (including themselves — e.g. edit their own roles); everyone
  // else may manage only non-owner members whose highest role they outrank.
  // Self-destructive actions (kick/ban/timeout/transfer) layer an extra
  // `!isSelf` guard in the menu builder.
  const canManageTarget = useCallback(
    (m: GuildMember) => perms.isOwner || (!m.is_owner && myPos > posOf(m)),
    [perms, myPos, posOf],
  );
  // Ban-eligibility for the bulk select bar: needs the perm, can't be yourself,
  // and must pass the hierarchy gate.
  const canBan = useCallback(
    (m: GuildMember) =>
      perms.has("ban_members") && m.user_id !== currentUserId && canManageTarget(m),
    [perms, currentUserId, canManageTarget],
  );
  const selectableIds = useMemo(
    () => new Set(pageRows.filter(canBan).map((m) => m.user_id)),
    [pageRows, canBan],
  );

  const allSelected =
    selectableIds.size > 0 && [...selectableIds].every((id) => selected.has(id));

  // ── Pagination ────────────────────────────────────────────────────────────
  const goToPage = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(next, 0), totalPages - 1);
      setPage(clamped);
      setSelected(new Set());
    },
    [totalPages],
  );

  const changePageSize = useCallback((next: string) => {
    setPageSize(Number(next) as PageSize);
    setPage(0);
    setSelected(new Set());
  }, []);

  // ── Selection ───────────────────────────────────────────────────────────
  const toggleRow = useCallback((userId: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected((prev) => {
      if (selectableIds.size > 0 && [...selectableIds].every((id) => prev.has(id)))
        return new Set();
      return new Set(selectableIds);
    });
  }, [selectableIds]);

  // ── Mutations (revalidate the members list for this guild) ────────────────
  // One global revalidation by key-prefix covers this view's loader too (its
  // key starts with MEMBER_ENDPOINTS.list(guildId)), so no separate
  // mutateMembers() call — that would refetch the whole guild twice.
  const revalidateMembers = useCallback(async () => {
    await globalMutate(
      (key) => typeof key === "string" && key.startsWith(MEMBER_ENDPOINTS.list(guildId)),
    );
  }, [globalMutate, guildId]);

  const handleAddRole = useCallback(
    async (member: GuildMember, roleId: number) => {
      await mutationFetcher(MEMBER_ENDPOINTS.addRole(guildId, member.user_id, roleId), {
        method: "PUT",
      });
      await revalidateMembers();
      invalidatePermissions(globalMutate, { guildId });
    },
    [guildId, revalidateMembers, globalMutate],
  );

  const handleKick = useCallback(async () => {
    if (!kickTarget || busy) return;
    setBusy(true);
    try {
      await mutationFetcher(MEMBER_ENDPOINTS.kick(guildId, kickTarget.user_id), {
        method: "DELETE",
      });
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(kickTarget.user_id);
        return next;
      });
      await revalidateMembers();
      setKickTarget(null);
    } finally {
      setBusy(false);
    }
  }, [kickTarget, busy, guildId, revalidateMembers]);

  const handleBan = useCallback(async () => {
    if (busy || banTargets.length === 0) return;
    setBusy(true);
    try {
      // Ban each independently so one failure doesn't strand the rest mid-loop
      // (which left the dialog open with already-banned rows still selected and
      // a retry that 409s on the successes). Only the rows that actually banned
      // are cleared from the selection.
      const results = await Promise.allSettled(
        banTargets.map((t) =>
          mutationFetcher(BAN_ENDPOINTS.create(guildId), {
            method: "PUT",
            body: { user_id: t.user_id },
          }).then(() => t.user_id),
        ),
      );
      const bannedIds = new Set(
        results
          .filter((r): r is PromiseFulfilledResult<number> => r.status === "fulfilled")
          .map((r) => r.value),
      );
      await revalidateMembers();
      await globalMutate(
        (key) => typeof key === "string" && key.startsWith(BAN_ENDPOINTS.list(guildId)),
      );
      setSelected((prev) => new Set([...prev].filter((id) => !bannedIds.has(id))));
      setBanTargets([]);
    } finally {
      setBusy(false);
    }
  }, [busy, banTargets, guildId, revalidateMembers, globalMutate]);

  // Start a DM with the member, then navigate to it (closes Server Settings —
  // mirrors Discord's "Message" action and the UserProfileModal flow).
  const handleMessage = useCallback(
    async (m: GuildMember) => {
      const ch = await mutationFetcher<{ channel_id: number }>(DM_CHANNEL_ENDPOINTS.create, {
        method: "POST",
        body: { recipient_id: m.user_id },
      });
      await globalMutate(DM_CHANNEL_ENDPOINTS.list);
      router.push(`/channels/@me/${ch.channel_id}`);
    },
    [router, globalMutate],
  );

  // Toggle a single role on the member from the menu's "Roles" submenu.
  const handleToggleRole = useCallback(
    async (m: GuildMember, roleId: number, assigned: boolean) => {
      await mutationFetcher(
        assigned
          ? MEMBER_ENDPOINTS.removeRole(guildId, m.user_id, roleId)
          : MEMBER_ENDPOINTS.addRole(guildId, m.user_id, roleId),
        { method: assigned ? "DELETE" : "PUT" },
      );
      await revalidateMembers();
      invalidatePermissions(globalMutate, { guildId });
    },
    [guildId, revalidateMembers, globalMutate],
  );

  const handleTimeout = useCallback(
    async (m: GuildMember, durationMs: number) => {
      const until = new Date(Date.now() + durationMs).toISOString();
      await mutationFetcher(MEMBER_ENDPOINTS.update(guildId, m.user_id), {
        method: "PATCH",
        body: { communication_disabled_until: until },
      });
      await revalidateMembers();
    },
    [guildId, revalidateMembers],
  );

  const handleRemoveTimeout = useCallback(
    async (m: GuildMember) => {
      await mutationFetcher(MEMBER_ENDPOINTS.update(guildId, m.user_id), {
        method: "PATCH",
        body: { communication_disabled_until: null },
      });
      await revalidateMembers();
    },
    [guildId, revalidateMembers],
  );

  const handleTransferOwner = useCallback(async () => {
    if (!transferTarget || busy) return;
    setBusy(true);
    try {
      await mutationFetcher(GUILD_ENDPOINTS.transferOwner(guildId), {
        method: "POST",
        body: { user_id: transferTarget.user_id },
      });
      // Ownership changed → refresh the guild + permission caches so the UI
      // re-gates owner-only actions for whoever is now the owner.
      await globalMutate(GUILD_ENDPOINTS.detail(guildId));
      invalidatePermissions(globalMutate, { guildId });
      await revalidateMembers();
      setTransferTarget(null);
    } finally {
      setBusy(false);
    }
  }, [transferTarget, busy, guildId, revalidateMembers, globalMutate]);

  const handleSaveNickname = useCallback(async () => {
    if (!nicknameTarget || busy) return;
    setBusy(true);
    try {
      await mutationFetcher(MEMBER_ENDPOINTS.update(guildId, nicknameTarget.user_id), {
        method: "PATCH",
        body: { nickname: nicknameValue.trim() || null },
      });
      await revalidateMembers();
      // Message author names carry the per-server nickname — refresh visible
      // message feeds so they pick up the change.
      await globalMutate(
        (key) => typeof key === "string" && key.includes("/messages"),
        undefined,
        { revalidate: true },
      );
      setNicknameTarget(null);
    } finally {
      setBusy(false);
    }
  }, [nicknameTarget, nicknameValue, busy, guildId, revalidateMembers, globalMutate]);

  // ── Menu builders ─────────────────────────────────────────────────────────
  const rowMenuItems: MenuItem[] = useMemo(() => {
    if (!rowMenu) return [];
    const m = rowMenu.member;
    const isSelf = m.user_id === currentUserId;
    const timedOut = Boolean(
      m.communication_disabled_until &&
        new Date(m.communication_disabled_until).getTime() > Date.now(),
    );
    return buildMemberMenuItems({
      member: m,
      memberName: memberName(m),
      isSelf,
      canManageTarget: canManageTarget(m),
      timedOut,
      perms: {
        manageNicknames: perms.has("manage_nicknames"),
        changeNickname: perms.has("change_nickname"),
        manageRoles: perms.has("manage_roles"),
        timeoutMembers: perms.has("timeout_members"),
        kickMembers: perms.has("kick_members"),
        banMembers: perms.has("ban_members"),
        isOwner: perms.isOwner,
      },
      roles: roles.filter((r) => !r.is_default),
      actions: {
        onProfile: () => setProfileTarget(m),
        onMessage: () => void handleMessage(m),
        onChangeNickname: () => {
          setNicknameValue(m.nickname ?? "");
          setNicknameTarget(m);
        },
        onIgnore: () => {
          setRestrictMode("ignore");
          setRestrictTarget(m);
        },
        onBlock: () => {
          setRestrictMode("block");
          setRestrictTarget(m);
        },
        onToggleRole: (roleId, assigned) => void handleToggleRole(m, roleId, assigned),
        onTimeout: (ms) => void handleTimeout(m, ms),
        onRemoveTimeout: () => void handleRemoveTimeout(m),
        onKick: () => setKickTarget(m),
        onBan: () => setBanTargets([m]),
        onTransferOwner: () => setTransferTarget(m),
        onOpenModView: () => setModViewTarget(m),
      },
    });
  }, [
    rowMenu,
    currentUserId,
    canManageTarget,
    perms,
    roles,
    handleMessage,
    handleToggleRole,
    handleTimeout,
    handleRemoveTimeout,
  ]);

  const sortMenuItems: MenuItem[] = useMemo(
    () => [
      {
        label: "Newest joined",
        radio: { selected: sortField === "joined" && sortDir === "desc" },
        onClick: () => {
          setSortField("joined");
          setSortDir("desc");
        },
      },
      {
        label: "Oldest joined",
        radio: { selected: sortField === "joined" && sortDir === "asc" },
        onClick: () => {
          setSortField("joined");
          setSortDir("asc");
        },
      },
      {
        label: "Name (A–Z)",
        radio: { selected: sortField === "name" && sortDir === "asc" },
        onClick: () => {
          setSortField("name");
          setSortDir("asc");
        },
      },
      {
        label: "Name (Z–A)",
        radio: { selected: sortField === "name" && sortDir === "desc" },
        onClick: () => {
          setSortField("name");
          setSortDir("desc");
        },
      },
    ],
    [sortField, sortDir],
  );

  // ── Body content ──────────────────────────────────────────────────────────
  let body: React.ReactNode;
  if (error) {
    body = (
      <MembersEmptyState searching={false} />
    );
  } else if (isLoading && rawMembers.length === 0) {
    body = <div className={styles.loading}>Loading members…</div>;
  } else {
    // Always render the table (header + filter sliders stay put); the empty
    // state lives inside the body so filters can still be adjusted on a miss.
    body = (
      <MembersTable
        members={pageRows}
        roles={roles}
        selectedIds={selected}
        allSelected={allSelected}
        canManageRoles={perms.has("manage_roles")}
        activeFilters={activeFilters}
        selectableIds={selectableIds}
        exactTime={exactTime}
        emptyNode={<MembersEmptyState searching={Boolean(activeQuery) || anyFilterActive} />}
        onToggleAll={toggleAll}
        onToggleRow={toggleRow}
        onAddRole={(e, m) => setAddRoleAnchor({ x: e.clientX, y: e.clientY, member: m })}
        onRowMenu={(e, m) => {
          // Anchor to the 3-dot button so the menu opens to its LEFT (right
          // edge 4px left of the button, top-aligned), matching Discord.
          const r = e.currentTarget.getBoundingClientRect();
          setRowMenu({ x: r.left - 4, y: r.top, member: m });
        }}
        onOpenModView={(m) => setModViewTarget(m)}
        onFilterClick={(col, rect) =>
          setFilterAnchor((cur) => (cur && cur.col === col ? null : { col, rect }))
        }
      />
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.content}>
        <h2 className={styles.heading}>Server Members</h2>

        <div className={styles.introRow}>
        <div className={styles.introText}>
          <h3 className={styles.subheading}>Show Members In Channel List</h3>
          <p className={styles.introDesc}>
            Enabling this will show the members page in the channel list, allowing you to quickly
            see who&apos;s recently joined your server, and find any users flagged for unusual
            activity.
          </p>
        </div>
        <ToggleSwitch
          checked={showInChannelList}
          onChange={setShowInChannelList}
          disabled
          label="Show members in channel list"
        />
      </div>

      <div className={styles.card}>
        <MembersToolbar
          query={searchValue}
          onQueryChange={setSearchValue}
          onSearchSubmit={() => setActiveQuery(searchValue.trim())}
          onSortClick={(e) => setSortMenu({ x: e.clientX, y: e.clientY })}
          onPruneClick={() => setPruneOpen(true)}
          canPrune={perms.has("kick_members")}
        />

        <div className={styles.tableWrap}>{body}</div>

        {/* Footer. A guild that fits on one page (< 12 = the smallest page
            size) shows just the count — like the reference; larger guilds get
            the page-size select + "of N" total + numbered pagination. */}
        {total > 0 && (
          <div className={styles.footer}>
            {total >= 12 ? (
              <>
                <span className={styles.count}>
                  Showing{" "}
                  <Select
                    value={String(pageSize)}
                    options={PAGE_SIZE_OPTIONS}
                    onChange={changePageSize}
                    ariaLabel="Members per page"
                    className={styles.pageSizeSelect}
                  />{" "}
                  members of <strong>{total}</strong>
                </span>
                <MembersPagination page={page} totalPages={totalPages} onChange={goToPage} />
              </>
            ) : (
              <span className={styles.count}>
                Showing <strong>{total}</strong> {total === 1 ? "member" : "members"}
              </span>
            )}
          </div>
        )}
      </div>
      </div>

      {/* ── Floating menus + dialogs ── */}
      {sortMenu && (
        <ContextMenu
          x={sortMenu.x}
          y={sortMenu.y}
          items={sortMenuItems}
          onClose={() => setSortMenu(null)}
        />
      )}
      {rowMenu && (
        <ContextMenu
          x={rowMenu.x}
          y={rowMenu.y}
          anchorRight
          items={rowMenuItems}
          onClose={() => setRowMenu(null)}
        />
      )}
      {addRoleAnchor && (
        <AddRolePopover
          x={addRoleAnchor.x}
          y={addRoleAnchor.y}
          roles={roles}
          onAdd={(roleId) => handleAddRole(addRoleAnchor.member, roleId)}
          onClose={() => setAddRoleAnchor(null)}
        />
      )}

      {filterAnchor && (
        <MemberFilterPopover
          rect={filterAnchor.rect}
          width={filterAnchor.col === "memberSince" || filterAnchor.col === "joinedDiscord" ? 220 : 260}
          onClose={() => setFilterAnchor(null)}
        >
          {filterAnchor.col === "memberSince" && (
            <DateRangeFilter value={memberSinceFilter} onChange={setMemberSinceFilter} />
          )}
          {filterAnchor.col === "joinedDiscord" && (
            <DateRangeFilter value={joinedDiscordFilter} onChange={setJoinedDiscordFilter} />
          )}
          {filterAnchor.col === "joinMethod" && (
            <JoinMethodFilter
              codes={inviteCodes}
              value={joinMethodFilter}
              onChange={setJoinMethodFilter}
            />
          )}
          {filterAnchor.col === "roles" && (
            <MultiCheckFilter
              options={roleOptions}
              selected={roleFilter.map(String)}
              onToggle={(v) =>
                setRoleFilter((arr) => {
                  const id = Number(v);
                  return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
                })
              }
              searchable
              searchPlaceholder="Select a role"
              emptyText="No roles"
            />
          )}
          {filterAnchor.col === "signals" && (
            <MultiCheckFilter
              options={SIGNAL_OPTIONS.map((o) => ({
                ...o,
                hint: o.disabled ? "Not tracked in this instance" : undefined,
              }))}
              selected={signalFilter}
              onToggle={(v) => toggleStr(v, setSignalFilter)}
            />
          )}
        </MemberFilterPopover>
      )}

      {selected.size > 0 && (
        <MembersActionBar
          count={selected.size}
          onClear={() => setSelected(new Set())}
          onBan={() => setBanTargets(rawMembers.filter((m) => selected.has(m.user_id)))}
        />
      )}

      <ConfirmDialog
        open={banTargets.length > 0}
        title={
          banTargets.length === 1
            ? `Ban ${memberName(banTargets[0])}`
            : `Ban ${banTargets.length} members`
        }
        body={
          banTargets.length === 1 ? (
            <>
              Are you sure you want to ban <strong>{memberName(banTargets[0])}</strong>? They will
              be removed from the server and unable to rejoin unless unbanned.
            </>
          ) : (
            <>
              Are you sure you want to ban these {banTargets.length} members? They will be removed
              from the server and unable to rejoin unless unbanned.
            </>
          )
        }
        confirmLabel="Ban"
        intent="danger"
        onConfirm={handleBan}
        onCancel={() => setBanTargets([])}
      />

      {profileTarget && (
        <UserProfileModal
          user={toUserSummary(profileTarget)}
          onClose={() => setProfileTarget(null)}
        />
      )}

      {restrictTarget && (
        <>
          <BlockDialog
            open={restrictMode === "block"}
            user={toUserSummary(restrictTarget)}
            onCancel={() => setRestrictTarget(null)}
            onSwitchToIgnore={() => setRestrictMode("ignore")}
            onConfirm={() => setRestrictTarget(null)}
          />
          <IgnoreDialog
            open={restrictMode === "ignore"}
            user={toUserSummary(restrictTarget)}
            onCancel={() => setRestrictTarget(null)}
            onSwitchToBlock={() => setRestrictMode("block")}
            onConfirm={() => setRestrictTarget(null)}
          />
        </>
      )}

      <TransferOwnershipDialog
        open={transferTarget != null}
        member={transferTarget}
        guildName={guildName}
        busy={busy}
        onClose={() => setTransferTarget(null)}
        onConfirm={handleTransferOwner}
      />

      {modViewTarget && (
        <ModViewPanel
          guildId={guildId}
          member={modViewTarget}
          guildRoles={roles}
          canManageTarget={canManageTarget(modViewTarget)}
          isSelf={modViewTarget.user_id === currentUserId}
          onClose={() => setModViewTarget(null)}
          onMessage={() => void handleMessage(modViewTarget)}
          onKick={() => setKickTarget(modViewTarget)}
          onBan={() => setBanTargets([modViewTarget])}
          onTimeout={(ms) => void handleTimeout(modViewTarget, ms)}
          onRemoveTimeout={() => void handleRemoveTimeout(modViewTarget)}
          onCopyId={() => void navigator.clipboard?.writeText(String(modViewTarget.user_id))}
          onAddRole={(e) =>
            setAddRoleAnchor({ x: e.clientX, y: e.clientY, member: modViewTarget })
          }
        />
      )}

      <PruneDialog
        open={pruneOpen}
        guildId={guildId}
        onClose={() => setPruneOpen(false)}
        onPruned={revalidateMembers}
      />

      <ConfirmDialog
        open={kickTarget != null}
        title={`Kick ${kickTarget ? memberName(kickTarget) : ""}`}
        body={
          <>
            Are you sure you want to kick{" "}
            <strong>{kickTarget ? memberName(kickTarget) : ""}</strong>? They will be able to
            rejoin with a new invite.
          </>
        }
        confirmLabel="Kick"
        intent="danger"
        onConfirm={handleKick}
        onCancel={() => setKickTarget(null)}
      />

      <ConfirmDialog
        open={nicknameTarget != null}
        title="Edit Nickname"
        body={
          <input
            type="text"
            className={styles.nicknameInput}
            value={nicknameValue}
            maxLength={32}
            placeholder={nicknameTarget?.display_name ?? "Nickname"}
            onChange={(e) => setNicknameValue(e.target.value)}
            aria-label="Nickname"
            autoFocus
          />
        }
        confirmLabel="Save"
        intent="primary"
        onConfirm={handleSaveNickname}
        onCancel={() => setNicknameTarget(null)}
      />
    </div>
  );
}
