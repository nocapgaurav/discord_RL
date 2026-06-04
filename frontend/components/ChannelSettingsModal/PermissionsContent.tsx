"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  ChevronRightIcon,
  ChevronDownIcon,
  SyncIcon,
  PlusIcon,
  CloseIcon,
} from "@/components/icons";
import RolePill from "@/components/common/RolePill";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  CATEGORY_OVERWRITE_ENDPOINTS,
  GUILD_ENDPOINTS,
  MEMBER_ENDPOINTS,
  OVERWRITE_ENDPOINTS,
  PERMISSION_ENDPOINTS,
  ROLE_ENDPOINTS,
} from "@/api/endpoints";
import type { Category, GuildMember, Permission, Role } from "@/lib/discord";
import {
  parseBits,
  serializeBits,
  hasBit,
  setBit,
} from "@/lib/permissions";
import { roleColorHex } from "@/lib/roleColor";
import { useEscapeKey } from "@/lib/useEscapeKey";
import SettingsSaveBar from "./SettingsSaveBar";
import { useChannelSettings } from "./ChannelSettingsContext";
import styles from "./PermissionsContent.module.css";

type PermState = -1 | 0 | 1;

/** One row in the overwrite-list response. Mirrors `ChannelOverwriteResponse` /
 *  `CategoryOverwriteResponse` in `backend/app/schemas/channels.py` — the matrix
 *  only reads `type` / `target_id` / `allow_bits` / `deny_bits`, so the
 *  channel-vs-category scope id (`channel_id` / `category_id`) is intentionally
 *  omitted to keep this shape scope-agnostic. */
interface Overwrite {
  id: number;
  type: "role" | "member";
  target_id: number;
  role_id: number | null;
  user_id: number | null;
  allow_bits: string;
  deny_bits: string;
  allow: string[];
  deny: string[];
}

/** A selectable permission target — a role or a member. The matrix and every
 *  overwrite key off `target_id` + `type`. */
interface PermTarget {
  type: "role" | "member";
  targetId: number;
  name: string;
  /** `#RRGGBB` for the dot, or null for the neutral grey (`@everyone` / members). */
  color: string | null;
  /** True for the default `@everyone` role — pinned first, never removable. */
  isEveryone: boolean;
}

/** Curated human-facing copy keyed by catalog `key`. The catalog drives which
 *  rows exist and their `bit_position`; this map supplies Discord's exact title
 *  + description where we have it (falling back to the catalog description). */
const PERM_COPY: Record<string, { title: string; desc: string }> = {
  view_channels: {
    title: "View Channel",
    desc: "Allows members to view this channel by default. Disabling this for @everyone will make this channel private.",
  },
  manage_channels: {
    title: "Manage Channel",
    desc: "Allows members to change this channel's name, description, and text settings. They can also delete the channel.",
  },
  manage_roles: {
    title: "Manage Permissions",
    desc: "Allows members to change this channel's permissions.",
  },
  manage_webhooks: {
    title: "Manage Webhooks",
    desc: "Allows members to create, edit, or delete webhooks in this channel, which can post messages from other apps or sites.",
  },
  create_invite: {
    title: "Create Invite",
    desc: "Allows members to invite new people to this server via a direct invite link to this channel.",
  },
  send_messages: {
    title: "Send Messages",
    desc: "Allows members to send messages in this channel.",
  },
  send_messages_in_threads: {
    title: "Send Messages in Threads",
    desc: "Allow members to send messages in threads under this channel.",
  },
  create_public_threads: {
    title: "Create Public Threads",
    desc: "Allow members to create threads that everyone in this channel can view.",
  },
  create_private_threads: {
    title: "Create Private Threads",
    desc: "Allow members to create invite-only threads in this channel.",
  },
  embed_links: {
    title: "Embed Links",
    desc: "Allows links that members share to show embedded content in this channel.",
  },
  attach_files: {
    title: "Attach Files",
    desc: "Allows members to upload files or media in this channel.",
  },
  add_reactions: {
    title: "Add Reactions",
    desc: "Allows members to add new emoji reactions to a message in this channel. If this permission is disabled, members can still react using any existing reactions on a message.",
  },
  use_external_emoji: {
    title: "Use External Emoji",
    desc: "Allows members to use emoji from other servers in this channel, if they're a Discord Nitro member.",
  },
  use_external_stickers: {
    title: "Use External Stickers",
    desc: "Allows members to use stickers from other servers in this channel, if they're a Discord Nitro member.",
  },
  mention_everyone: {
    title: "Mention @everyone, @here, and All Roles",
    desc: 'Allows members to use @everyone or @here (only online members) in this channel. They can also @mention all roles in this channel, even if the role\'s "Allow anyone to mention this role" permission is disabled.',
  },
  manage_messages: {
    title: "Manage Messages",
    desc: "Allows members to delete or remove embeds from messages by other members in this channel.",
  },
  pin_messages: {
    title: "Pin Messages",
    desc: "Allows members to pin or unpin any message in this channel.",
  },
  bypass_slowmode: {
    title: "Bypass Slowmode",
    desc: "Allows members to send messages in this channel without being affected by slowmode.",
  },
  manage_threads: {
    title: "Manage Threads",
    desc: "Allows members to rename, delete, close, and turn on slow mode for threads in this channel. They can also view private threads.",
  },
  read_message_history: {
    title: "Read Message History",
    desc: "Allows members to read previous messages sent in this channel. If this permission is disabled, members only see messages sent when they are online.",
  },
  send_tts_messages: {
    title: "Send Text-to-Speech Messages",
    desc: "Allows members to send text-to-speech messages in this channel by starting a message with /tts. These messages can be heard by anyone focused on this channel.",
  },
  send_voice_messages: {
    title: "Send Voice Messages",
    desc: 'Allows members to send voice messages in this channel. Requires the "Attach Files" permission as well.',
  },
  create_polls: {
    title: "Create Polls",
    desc: "Allows members to create polls in this channel.",
  },
  connect: {
    title: "Connect",
    desc: "Allows members to join this voice channel and hear others.",
  },
  speak: {
    title: "Speak",
    desc: "Allows members to talk in this voice channel. If this permission is disabled, members are muted by default until somebody with the Mute Members permission unmutes them.",
  },
  video: {
    title: "Video",
    desc: "Allows members to share their video, screen share, or stream a game in this channel.",
  },
  use_soundboard: {
    title: "Use Soundboard",
    desc: "Allows members to send sounds from the server soundboard in this channel.",
  },
  use_external_sounds: {
    title: "Use External Sounds",
    desc: "Allows members to use sounds from other servers in this channel, if they're a Discord Nitro member.",
  },
  use_voice_activity: {
    title: "Use Voice Activity",
    desc: "Allows members to speak in this channel by simply talking. If this permission is disabled, members are required to use Push-to-talk.",
  },
  priority_speaker: {
    title: "Priority Speaker",
    desc: "Allows members to be more easily heard in this channel. When activated, the volume of others without this permission will be automatically lowered.",
  },
  mute_members: {
    title: "Mute Members",
    desc: "Allows members to mute other members in this channel for everyone.",
  },
  deafen_members: {
    title: "Deafen Members",
    desc: "Allows members to deafen other members in this channel, which means they won't be able to speak or hear.",
  },
  move_members: {
    title: "Move Members",
    desc: "Allows members to disconnect or move other members between channels that the member with this permission has access to.",
  },
  set_voice_channel_status: {
    title: "Set Voice Channel Status",
    desc: "Allows members to create and edit voice channel status.",
  },
  use_application_commands: {
    title: "Use Application Commands",
    desc: "Allows members to use commands from applications in this channel, including slash commands and context menu commands.",
  },
  use_activities: {
    title: "Use Activities",
    desc: "Allows members to use Activities in this channel.",
  },
  use_external_apps: {
    title: "Use External Apps",
    desc: "Allows apps that members have added to their account to post messages in this channel. When disabled, the messages will be private.",
  },
  request_to_speak: {
    title: "Request to Speak",
    desc: "Allows members to request to speak in Stage channels.",
  },
};

/** Channel-applicable categories, in display order, with the per-category set of
 *  catalog keys that are overwritable at the channel level. `null` means "every
 *  key in this category". The general category is restricted: `create_expressions`,
 *  `manage_expressions`, `view_audit_log`, `manage_server` are server-only. */
const CHANNEL_CATEGORIES: {
  category: string;
  heading: string;
  keys: Set<string> | null;
}[] = [
  {
    category: "general",
    heading: "General Channel Permissions",
    keys: new Set(["view_channels", "manage_channels", "manage_roles", "manage_webhooks"]),
  },
  {
    category: "membership",
    heading: "Membership Permissions",
    keys: new Set(["create_invite"]),
  },
  { category: "text", heading: "Text Channel Permissions", keys: null },
  { category: "voice", heading: "Voice Channel Permissions", keys: null },
  { category: "stage", heading: "Stage Channel Permissions", keys: null },
  { category: "apps", heading: "Apps Permissions", keys: null },
];

interface PermRow {
  key: string;
  bitPosition: number;
  title: string;
  desc: string;
}

interface PermGroup {
  heading: string;
  rows: PermRow[];
}

/** Group the catalog into channel-applicable display groups, attaching curated
 *  copy where available. */
function buildPermGroups(catalog: Permission[]): PermGroup[] {
  const byCategory = new Map<string, Permission[]>();
  for (const p of catalog) {
    const arr = byCategory.get(p.category) ?? [];
    arr.push(p);
    byCategory.set(p.category, arr);
  }
  const groups: PermGroup[] = [];
  for (const cfg of CHANNEL_CATEGORIES) {
    const entries = (byCategory.get(cfg.category) ?? [])
      .filter((p) => cfg.keys === null || cfg.keys.has(p.key))
      .sort((a, b) => a.bit_position - b.bit_position);
    if (entries.length === 0) continue;
    groups.push({
      heading: cfg.heading,
      rows: entries.map((p) => ({
        key: p.key,
        bitPosition: p.bit_position,
        title: PERM_COPY[p.key]?.title ?? p.key.replace(/_/g, " "),
        desc: PERM_COPY[p.key]?.desc ?? p.description ?? "",
      })),
    });
  }
  return groups;
}

interface TriStateProps {
  value: PermState;
  onChange: (next: PermState) => void;
  permTitle: string;
}

function TriState({ value, onChange, permTitle }: TriStateProps) {
  return (
    <div
      className={styles.triState}
      role="radiogroup"
      aria-label={`${permTitle} permission`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={value === -1}
        aria-label="Deny"
        className={`${styles.triBtn} ${styles.triDeny} ${
          value === -1 ? styles.triDenyOn : ""
        }`}
        onClick={() => onChange(-1)}
      >
        <CloseIcon width={14} height={14} />
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === 0}
        aria-label="Neutral"
        className={`${styles.triBtn} ${styles.triNeutral} ${
          value === 0 ? styles.triNeutralOn : ""
        }`}
        onClick={() => onChange(0)}
      >
        <span className={styles.slashGlyph} aria-hidden="true">
          /
        </span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === 1}
        aria-label="Allow"
        className={`${styles.triBtn} ${styles.triAllow} ${
          value === 1 ? styles.triAllowOn : ""
        }`}
        onClick={() => onChange(1)}
      >
        <CheckGlyph />
      </button>
    </div>
  );
}

function CheckGlyph() {
  // Simple inline check via two divs would inline an SVG — use existing
  // glyph from icons folder instead (we kept ChevronRight, not a checkmark
  // dedicated icon yet; use ✓ unicode for now, sized to match the row).
  return (
    <span className={styles.checkGlyph} aria-hidden="true">
      ✓
    </span>
  );
}

/** Per-target tri-state matrix, keyed by `${type}:${targetId}`. */
type MatrixMap = Record<string, Record<string, PermState>>;

function targetKey(type: "role" | "member", targetId: number): string {
  return `${type}:${targetId}`;
}

/** Derive a target's tri-state row from its overwrite (allow/deny bitfields). */
function overwriteToMatrix(
  overwrite: Overwrite | undefined,
  groups: PermGroup[],
): Record<string, PermState> {
  const allow = parseBits(overwrite?.allow_bits);
  const deny = parseBits(overwrite?.deny_bits);
  const row: Record<string, PermState> = {};
  for (const g of groups) {
    for (const r of g.rows) {
      row[r.key] = hasBit(allow, r.bitPosition)
        ? 1
        : hasBit(deny, r.bitPosition)
          ? -1
          : 0;
    }
  }
  return row;
}

/** A stable, order-independent signature of an overwrite set — used to decide
 *  whether a channel's overwrites still match its category's (copy-based sync).
 *  Compares the normalized (type, target, allow, deny) of every row. */
function overwriteSignature(overwrites: Overwrite[]): string {
  return overwrites
    .map(
      (o) =>
        `${o.type}:${o.target_id}:${parseBits(o.allow_bits)}:${parseBits(o.deny_bits)}`,
    )
    .sort()
    .join("|");
}

/** What this permission matrix edits — a channel or a category. The two share
 *  the same role/member overwrite UI; only the endpoints (and the channel-only
 *  category-sync card) differ. */
export type PermissionTarget = { kind: "channel" | "category"; id: number };

interface Props {
  /** The channel or category whose overwrites this matrix edits. */
  target: PermissionTarget;
  serverId: number;
  /** Channel-only: the parent category id (null = uncategorized). Drives the
   *  "synced with category" card. Ignored for category targets. */
  categoryId?: number | null;
}

export default function PermissionsContent({ target, serverId, categoryId }: Props) {
  const { setDirty } = useChannelSettings();
  const { mutate } = useSWRConfig();

  const isChannel = target.kind === "channel";
  const targetId = target.id;
  const noun = isChannel ? "channel" : "category";
  const Noun = isChannel ? "Channel" : "Category";

  // Overwrite endpoints differ by target kind; the body/response shapes match.
  const listKey = isChannel
    ? OVERWRITE_ENDPOINTS.list(targetId)
    : CATEGORY_OVERWRITE_ENDPOINTS.list(serverId, targetId);
  const upsertKeyFor = (overwriteId: number) =>
    isChannel
      ? OVERWRITE_ENDPOINTS.upsert(targetId, overwriteId)
      : CATEGORY_OVERWRITE_ENDPOINTS.upsert(serverId, targetId, overwriteId);
  const deleteKeyFor = (overwriteId: number, type: "role" | "member") =>
    isChannel
      ? OVERWRITE_ENDPOINTS.delete(targetId, overwriteId, type)
      : CATEGORY_OVERWRITE_ENDPOINTS.delete(serverId, targetId, overwriteId, type);

  // Channel-only: the parent category (for the sync card). null when the
  // channel is uncategorized or when this matrix edits a category itself.
  const syncCategoryId = isChannel ? (categoryId ?? null) : null;

  const {
    data: catalog,
    error: catalogError,
    isLoading: catalogLoading,
  } = useSWR<Permission[]>(ROLE_ENDPOINTS.permissionsCatalog(serverId), fetcher);
  const {
    data: roles,
    error: rolesError,
    isLoading: rolesLoading,
  } = useSWR<Role[]>(ROLE_ENDPOINTS.list(serverId), fetcher);
  const {
    data: overwrites,
    error: overwritesError,
    isLoading: overwritesLoading,
  } = useSWR<Overwrite[]>(listKey, fetcher);

  // Sync card (channel-with-category only): the category's name + its overwrites
  // to diff against this channel's. Fetched only when relevant.
  const { data: categories } = useSWR<Category[]>(
    syncCategoryId != null ? GUILD_ENDPOINTS.categories(serverId) : null,
    fetcher,
  );
  const { data: categoryOverwrites } = useSWR<Overwrite[]>(
    syncCategoryId != null
      ? CATEGORY_OVERWRITE_ENDPOINTS.list(serverId, syncCategoryId)
      : null,
    fetcher,
  );

  const [advancedOpen, setAdvancedOpen] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Working matrix per target + the saved baseline to diff against. Both are
  // seeded from the loaded overwrites and reset on every successful save.
  const [matrix, setMatrix] = useState<MatrixMap>({});
  const [baseline, setBaseline] = useState<MatrixMap>({});
  // Which target (`kind:id`) the matrix was seeded for + a live mirror of
  // `isDirty` — the seed effect uses these to skip stray revalidations that
  // would otherwise wipe unsaved edits (see the seed effect below).
  const targetSig = `${target.kind}:${targetId}`;
  const seededTargetRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);

  const addRef = useRef<HTMLDivElement | null>(null);

  const groups = useMemo(() => buildPermGroups(catalog ?? []), [catalog]);

  // Roles ordered with @everyone (the default role) pinned first, then the rest
  // by position. Discord shows higher-position roles above; the list endpoint
  // returns ascending position, so we sort descending for non-default roles.
  const everyoneRole = useMemo(
    () => (roles ?? []).find((r) => r.is_default === 1) ?? null,
    [roles],
  );

  // Members who already carry an overwrite (the only members we can render —
  // there is no member picker in this scope; roles + existing-member targets).
  const memberOverwrites = useMemo(
    () => (overwrites ?? []).filter((o) => o.type === "member"),
    [overwrites],
  );

  // Hydrate display names for member overwrites from the guild member list.
  // Only fetched when at least one member overwrite exists.
  const { data: members } = useSWR<GuildMember[]>(
    memberOverwrites.length > 0 ? MEMBER_ENDPOINTS.list(serverId) : null,
    fetcher,
  );

  const targets = useMemo<PermTarget[]>(() => {
    const list: PermTarget[] = [];
    if (everyoneRole) {
      list.push({
        type: "role",
        targetId: everyoneRole.role_id,
        name: everyoneRole.name,
        color: null,
        isEveryone: true,
      });
    }
    const nonDefault = (roles ?? [])
      .filter((r) => r.is_default !== 1)
      .sort((a, b) => b.position - a.position);
    for (const r of nonDefault) {
      list.push({
        type: "role",
        targetId: r.role_id,
        name: r.name,
        color: roleColorHex(r.color),
        isEveryone: false,
      });
    }
    const memberById = new Map<number, GuildMember>();
    for (const m of members ?? []) memberById.set(m.user_id, m);
    for (const o of memberOverwrites) {
      const m = memberById.get(o.target_id);
      list.push({
        type: "member",
        targetId: o.target_id,
        name: m?.nickname ?? m?.display_name ?? m?.username ?? `User ${o.target_id}`,
        color: null,
        isEveryone: false,
      });
    }
    return list;
  }, [everyoneRole, roles, members, memberOverwrites]);

  // Targets already present in the matrix (existing overwrites + ones the user
  // added this session) — the "ROLES/MEMBERS" rail shows exactly these.
  const railTargets = useMemo(() => {
    const present = new Set<string>();
    for (const o of overwrites ?? []) present.add(targetKey(o.type, o.target_id));
    for (const k in matrix) present.add(k);
    if (everyoneRole) present.add(targetKey("role", everyoneRole.role_id)); // @everyone always shown
    return targets.filter((t) => present.has(targetKey(t.type, t.targetId)));
  }, [targets, overwrites, matrix, everyoneRole]);

  // Targets selectable in the add-popover — everything not already on the rail.
  const addableTargets = useMemo(() => {
    const onRail = new Set(railTargets.map((t) => targetKey(t.type, t.targetId)));
    return targets.filter(
      (t) => t.type === "role" && !onRail.has(targetKey(t.type, t.targetId)),
    );
  }, [targets, railTargets]);

  const overwriteByKey = useMemo(() => {
    const m = new Map<string, Overwrite>();
    for (const o of overwrites ?? []) m.set(targetKey(o.type, o.target_id), o);
    return m;
  }, [overwrites]);

  // Seed matrix + baseline once the catalog AND overwrites have loaded. We key
  // the effect on the loaded data so a revalidation after save re-seeds cleanly.
  const ready = catalog != null && overwrites != null;
  useEffect(() => {
    if (!ready) return;
    // Only (re)seed on initial load / channel switch, or once the user has no
    // pending changes (e.g. right after a save, when dirty has cleared). A
    // stray SWR revalidation while editing must NOT reset the working matrix
    // and clobber unsaved edits.
    const targetChanged = seededTargetRef.current !== targetSig;
    if (!targetChanged && dirtyRef.current) return;
    const next: MatrixMap = {};
    for (const o of overwrites ?? []) {
      next[targetKey(o.type, o.target_id)] = overwriteToMatrix(o, groups);
    }
    setMatrix(next);
    setBaseline(next);
    seededTargetRef.current = targetSig;
  }, [ready, overwrites, groups, targetSig]);

  // Default the selected target to @everyone once targets resolve.
  useEffect(() => {
    if (selectedKey != null) return;
    if (everyoneRole) setSelectedKey(targetKey("role", everyoneRole.role_id));
  }, [selectedKey, everyoneRole]);

  // Close the add-popover on outside click / Escape.
  useEscapeKey(() => setAddOpen(false), addOpen);
  useEffect(() => {
    if (!addOpen) return;
    const onDown = (e: MouseEvent) => {
      if (addRef.current && !addRef.current.contains(e.target as Node)) {
        setAddOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [addOpen]);

  const isDirty = useMemo(() => {
    const keys = new Set([...Object.keys(matrix), ...Object.keys(baseline)]);
    for (const tk of keys) {
      const cur = matrix[tk] ?? {};
      const base = baseline[tk] ?? {};
      const permKeys = new Set([...Object.keys(cur), ...Object.keys(base)]);
      for (const pk of permKeys) {
        if ((cur[pk] ?? 0) !== (base[pk] ?? 0)) return true;
      }
    }
    return false;
  }, [matrix, baseline]);

  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty, setDirty]);

  const selectedMatrix = selectedKey ? matrix[selectedKey] : undefined;

  const setPerm = (permKey: string, next: PermState) => {
    if (!selectedKey) return;
    setMatrix((prev) => ({
      ...prev,
      [selectedKey]: { ...(prev[selectedKey] ?? {}), [permKey]: next },
    }));
  };

  const handleSelectTarget = (t: PermTarget) => {
    const tk = targetKey(t.type, t.targetId);
    // Ensure a (neutral) matrix row exists so the grid renders + can be edited.
    setMatrix((prev) =>
      prev[tk] ? prev : { ...prev, [tk]: overwriteToMatrix(overwriteByKey.get(tk), groups) },
    );
    setSelectedKey(tk);
  };

  const handleAddTarget = (t: PermTarget) => {
    handleSelectTarget(t);
    setAddOpen(false);
  };

  // ── Category-sync card (channel-with-category only) ──────────────────────
  const syncCategory = useMemo(
    () =>
      syncCategoryId != null
        ? (categories ?? []).find((c) => c.category_id === syncCategoryId) ?? null
        : null,
    [categories, syncCategoryId],
  );

  // Compare the channel's *saved* overwrites against the category's. The card
  // reflects persisted state (not the in-progress matrix): editing + saving a
  // channel overwrite desyncs it; "Sync Now" recopies the category's.
  const inSyncWithCategory = useMemo(() => {
    if (syncCategoryId == null || categoryOverwrites == null || overwrites == null) {
      return true; // nothing to compare yet — don't flash "not synced"
    }
    return overwriteSignature(overwrites) === overwriteSignature(categoryOverwrites);
  }, [syncCategoryId, categoryOverwrites, overwrites]);

  const showSyncCard = syncCategoryId != null && syncCategory != null;

  const handleSyncNow = async () => {
    if (syncing || syncCategoryId == null) return;
    setSyncing(true);
    setSaveError(null);
    try {
      await mutationFetcher(OVERWRITE_ENDPOINTS.sync(targetId), { method: "POST" });
      // Force the seed effect to re-run against the freshly-copied overwrites.
      seededTargetRef.current = null;
      await mutate(listKey);
      await mutate(CATEGORY_OVERWRITE_ENDPOINTS.list(serverId, syncCategoryId));
      await mutate(PERMISSION_ENDPOINTS.channelPerms(targetId));
      // Syncing can change view_channels overwrites — refresh every
      // channel-scoped member panel for the guild (same as handleSave).
      await mutate(
        (key) =>
          typeof key === "string" &&
          key.startsWith(GUILD_ENDPOINTS.members(serverId)),
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Couldn't sync permissions.");
    } finally {
      setSyncing(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const changed = Object.keys(matrix).filter((tk) => {
        const cur = matrix[tk] ?? {};
        const base = baseline[tk] ?? {};
        const permKeys = new Set([...Object.keys(cur), ...Object.keys(base)]);
        for (const pk of permKeys) {
          if ((cur[pk] ?? 0) !== (base[pk] ?? 0)) return true;
        }
        return false;
      });

      for (const tk of changed) {
        const [type, idStr] = tk.split(":") as ["role" | "member", string];
        const overwriteId = Number(idStr);
        const row = matrix[tk] ?? {};
        let allow = 0n;
        let deny = 0n;
        let anySet = false;
        for (const g of groups) {
          for (const r of g.rows) {
            const state = row[r.key] ?? 0;
            if (state === 1) {
              allow = setBit(allow, r.bitPosition);
              anySet = true;
            } else if (state === -1) {
              deny = setBit(deny, r.bitPosition);
              anySet = true;
            }
          }
        }
        const existed = overwriteByKey.has(tk);
        if (!anySet) {
          // All-neutral: delete the overwrite if it exists; otherwise nothing.
          if (existed) {
            await mutationFetcher(deleteKeyFor(overwriteId, type), {
              method: "DELETE",
            });
          }
        } else {
          await mutationFetcher(upsertKeyFor(overwriteId), {
            method: "PUT",
            body: { type, allow: serializeBits(allow), deny: serializeBits(deny) },
          });
        }
      }

      await mutate(listKey);
      // Revalidate the actor's effective channel perms — overwrites change them.
      // (Category overwrites don't affect live perms until a channel syncs.)
      if (isChannel) {
        await mutate(PERMISSION_ENDPOINTS.channelPerms(targetId));
        // A view_channels overwrite change alters who appears in the channel's
        // member list — refresh every channel-scoped member panel for the guild.
        await mutate(
          (key) =>
            typeof key === "string" &&
            key.startsWith(GUILD_ENDPOINTS.members(serverId)),
        );
      }
      // Baseline now matches the just-saved working matrix (the list re-seed
      // effect will reconcile any all-neutral rows that were deleted).
      setBaseline(matrix);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Couldn't save permissions.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setMatrix(baseline);
    setSaveError(null);
  };

  const anyLoading = catalogLoading || rolesLoading || overwritesLoading;
  const anyError = catalogError || rolesError || overwritesError;

  if (anyLoading && (catalog == null || roles == null || overwrites == null)) {
    return (
      <div className={styles.root}>
        <h1 className={styles.heading}>{Noun} Permissions</h1>
        <p className={styles.stateMsg}>Loading permissions…</p>
      </div>
    );
  }

  if (anyError) {
    return (
      <div className={styles.root}>
        <h1 className={styles.heading}>{Noun} Permissions</h1>
        <p className={styles.stateMsg}>Couldn&apos;t load permissions.</p>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <h1 className={styles.heading}>{Noun} Permissions</h1>
      <p className={styles.subhead}>
        Use permissions to customize who can do what in this {noun}.
      </p>

      {showSyncCard && (
        <div className={styles.syncCard}>
          <SyncIcon className={styles.syncIcon} width={18} height={18} />
          <span className={styles.syncText}>
            {inSyncWithCategory
              ? "Permissions synced with category: "
              : "Permissions not synced with category: "}
            <strong>{syncCategory.name}</strong>
          </span>
          {!inSyncWithCategory && (
            <button
              type="button"
              className={styles.syncBtn}
              onClick={handleSyncNow}
              disabled={syncing}
            >
              {syncing ? "Syncing…" : "Sync Now"}
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        className={styles.advancedBtn}
        onClick={() => setAdvancedOpen((v) => !v)}
        aria-expanded={advancedOpen}
      >
        <span>Advanced permissions</span>
        {advancedOpen ? (
          <ChevronDownIcon width={20} height={20} />
        ) : (
          <ChevronRightIcon width={20} height={20} />
        )}
      </button>

      {advancedOpen && (
        <div className={styles.matrix}>
          <aside className={styles.rolesPanel}>
            <div className={styles.rolesHeader}>
              <span className={styles.rolesLabel}>ROLES/MEMBERS</span>
              <div className={styles.addWrap} ref={addRef}>
                <button
                  type="button"
                  className={styles.rolesAddBtn}
                  aria-label="Add role or member"
                  aria-expanded={addOpen}
                  onClick={() => setAddOpen((v) => !v)}
                  disabled={addableTargets.length === 0}
                >
                  <PlusIcon width={16} height={16} />
                </button>
                {addOpen && addableTargets.length > 0 && (
                  <div className={styles.addPopover} role="menu">
                    {addableTargets.map((t) => (
                      <button
                        key={targetKey(t.type, t.targetId)}
                        type="button"
                        role="menuitem"
                        className={styles.addRow}
                        onClick={() => handleAddTarget(t)}
                      >
                        <RolePill name={t.name} color={t.color} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {railTargets.map((t) => {
              const tk = targetKey(t.type, t.targetId);
              const active = tk === selectedKey;
              return (
                <button
                  key={tk}
                  type="button"
                  className={`${styles.roleRow} ${active ? styles.roleRowActive : ""}`}
                  onClick={() => handleSelectTarget(t)}
                  aria-pressed={active}
                >
                  <span
                    className={styles.roleDot}
                    aria-hidden="true"
                    style={t.color ? { backgroundColor: t.color } : undefined}
                  />
                  <span>{t.name}</span>
                </button>
              );
            })}
            <span className={styles.rolesHelp} aria-disabled="true">
              Need help with permissions?
            </span>
          </aside>

          <div className={styles.permsList}>
            {groups.map((group, gi) => (
              <section key={group.heading} className={styles.permGroup}>
                <h3 className={styles.permGroupHeading}>{group.heading}</h3>
                {group.rows.map((perm, pi) => {
                  const isLast =
                    pi === group.rows.length - 1 && gi === groups.length - 1;
                  return (
                    <div
                      key={perm.key}
                      className={`${styles.permRow} ${
                        isLast ? styles.permRowLast : ""
                      }`}
                    >
                      <div className={styles.permText}>
                        <span className={styles.permTitle}>{perm.title}</span>
                        <p className={styles.permDesc}>{perm.desc}</p>
                      </div>
                      <TriState
                        value={selectedMatrix?.[perm.key] ?? 0}
                        onChange={(next) => setPerm(perm.key, next)}
                        permTitle={perm.title}
                      />
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </div>
      )}

      {saveError && <p className={styles.saveError}>{saveError}</p>}

      <SettingsSaveBar
        visible={isDirty}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
      />
    </div>
  );
}
