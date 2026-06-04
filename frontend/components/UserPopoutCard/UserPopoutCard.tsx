"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  GUILD_ENDPOINTS,
  DM_CHANNEL_ENDPOINTS,
  MESSAGE_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import Avatar from "@/components/common/Avatar/Avatar";
import Tooltip from "@/components/common/Tooltip/Tooltip";
import EmojiPicker from "@/components/EmojiPicker";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import BlockDialog from "@/views/FriendsView/BlockDialog";
import IgnoreDialog from "@/views/FriendsView/IgnoreDialog";
import ReportDialog from "@/views/FriendsView/ReportDialog";
import UserProfileModal, { type UserSummary } from "@/views/FriendsView/UserProfileModal";
import UserSettingsModal from "@/components/UserSettingsModal";
import SetStatusModal from "@/components/SetStatusModal";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { useBlockedUsers, useIgnoredUsers, invalidateBlockState } from "@/lib/useBlockedUsers";
import { defaultAvatarColor } from "@/lib/defaultAvatar";
import { statusLabel, statusDotClass } from "@/lib/statusColor";
import { inviteUserToGuild } from "@/lib/invite";
import type { Role } from "@/lib/discord";
import {
  AddNoteIcon,
  BlockIcon,
  EmojiIcon,
  EyeSlashIcon,
  InvitePersonIcon,
  PendingFriendIcon,
  MoreIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/icons";
import styles from "./UserPopoutCard.module.css";

/** localStorage flag — once set, the "Show Profile?" confirm is skipped for all
 *  ignored users (Discord's "Don't show this again"). */
const SHOW_IGNORED_PROFILE_DISMISS_KEY = "discord:show-ignored-profile-confirm-dismissed-v3";

interface MemberRole {
  role_id: number;
  name: string;
  color: number;
  position: number;
}

interface GuildMember {
  user_id: number;
  roles?: MemberRole[];
  /** Per-server nickname — shown as the popout's primary name in a guild. */
  nickname?: string | null;
  /** Per-server pronouns — shown after the username (e.g. "_user • he/her"). */
  pronouns?: string | null;
  /** Per-server bio — shown in the card body. */
  bio?: string | null;
}

interface Guild {
  guild_id?: number;
  server_id?: number;
  id?: number;
  name: string;
}

interface MutualServer {
  server_id: number;
  name: string;
  icon_url: string | null;
}

interface MutualFriend {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  status: string;
}

type ProfileTab = "activity" | "mutualFriends" | "mutualServers";

interface Relationship {
  user_id1: number;
  user_id2: number;
  status: string;
  action_user_id: number;
}

type DialogMode = "block" | "ignore" | "report" | null;

interface Props {
  /** Click-target rect; the card positions itself relative to this. */
  anchorRect: DOMRect;
  user: UserSummary;
  /** Present → server-member context: show the Roles area + enable add/remove. */
  guildId?: number;
  onClose: () => void;
}

const CARD_WIDTH = 340;
const MARGIN = 8;

function roleColorHex(color: number): string {
  if (!color) return "#99aab5"; // default grey for an uncolored role
  return `#${(color & 0xffffff).toString(16).padStart(6, "0")}`;
}

/**
 * Discord-style compact user-profile POPOUT card. Opens from a chat author
 * avatar / name or a server member-list row. Mirrors the reference: banner
 * (user color) with three round action buttons (Mod View — disabled, Add
 * Friend, More), avatar straddling the banner, name + add-note glyph,
 * username, Mutual Servers row, a Roles area (server context only) with an
 * Add-role picker, and a light "Message @username" composer with an emoji
 * popup. Portaled to body, anchored to the click target, closes on
 * outside-click / Escape.
 */
export default function UserPopoutCard({ anchorRect, user, guildId, onClose }: Props) {
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const roleAddBtnRef = useRef<HTMLButtonElement>(null);

  const [moreMenu, setMoreMenu] = useState<{ x: number; y: number } | null>(null);
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [fullProfileOpen, setFullProfileOpen] = useState(false);
  const [profileTab, setProfileTab] = useState<ProfileTab>("activity");
  const [focusNoteOnOpen, setFocusNoteOnOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [rolePicker, setRolePicker] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  // Self-variant extra modals.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);

  const { userId: currentUserId } = useCurrentUser();
  const isSelf = currentUserId !== undefined && currentUserId === user.user_id;

  // Blocked / ignored profile gate: if this user is blocked or ignored, the card
  // opens blurred with a "Show Profile?" overlay until the viewer confirms.
  // Block wins over ignore. Blocked ALWAYS confirms; ignored can be permanently
  // dismissed via "Don't show this again".
  const { blockedIds } = useBlockedUsers();
  const { ignoredIds } = useIgnoredUsers();
  const isBlockedUser = !isSelf && blockedIds.has(user.user_id);
  const isIgnoredUser = !isSelf && !isBlockedUser && ignoredIds.has(user.user_id);
  const moderationKind: "blocked" | "ignored" | null = isBlockedUser
    ? "blocked"
    : isIgnoredUser
      ? "ignored"
      : null;
  const [profileRevealed, setProfileRevealed] = useState(false);
  const dismissedConfirm =
    typeof window !== "undefined" &&
    window.localStorage.getItem(SHOW_IGNORED_PROFILE_DISMISS_KEY) === "1";
  const showProfileGate =
    !profileRevealed &&
    (moderationKind === "blocked" ||
      (moderationKind === "ignored" && !dismissedConfirm));
  const dismissIgnoreConfirm = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SHOW_IGNORED_PROFILE_DISMISS_KEY, "1");
    }
    setProfileRevealed(true);
  }, []);

  const displayName = user.display_name ?? user.username;
  const status = user.status ?? "offline";
  const dotClass = statusDotClass[status] ?? "dotOffline";
  const bannerBg = user.banner_color ?? defaultAvatarColor(user.user_id);

  // Active custom status (self only) — drives the Add-Status pill vs. bubble.
  const { data: customStatus } = useSWR<{ text: string | null; emoji: string | null }>(
    isSelf ? USER_ENDPOINTS.customStatus : null,
    fetcher,
  );

  // Server-member detail (roles) — only fetched in guild context.
  const { data: member } = useSWR<GuildMember>(
    guildId ? GUILD_ENDPOINTS.memberById(guildId, user.user_id) : null,
    fetcher,
  );

  // Account-level profile — used as the fallback for pronouns/bio when this
  // user has no per-server override (Discord: per-server overrides global).
  const { data: accountProfile } = useSWR<{
    pronouns?: string | null;
    bio?: string | null;
  }>(USER_ENDPOINTS.byId(user.user_id), fetcher);
  const effectivePronouns = member?.pronouns ?? accountProfile?.pronouns ?? null;
  const effectiveBio = member?.bio ?? accountProfile?.bio ?? null;
  // Guild role catalog for the Add-role picker (lazy: only when picker opens).
  const { data: allRoles } = useSWR<Role[]>(
    guildId && rolePicker ? GUILD_ENDPOINTS.roles(guildId) : null,
    fetcher,
  );
  // Servers for the "Invite to Server" submenu (lazy: only when More opens).
  const { data: guilds } = useSWR<Guild[]>(
    moreMenu ? GUILD_ENDPOINTS.list : null,
    fetcher,
  );
  // Mutual servers (other-user only) — shows the count row in DM + server.
  const { data: mutualServers } = useSWR<MutualServer[]>(
    !isSelf ? USER_ENDPOINTS.mutualServers(user.user_id) : null,
    fetcher,
  );
  const mutualServerCount = mutualServers?.length ?? 0;
  // Mutual friends (other-user only) — shows the count + facepile in the row.
  const { data: mutualFriends } = useSWR<MutualFriend[]>(
    !isSelf ? USER_ENDPOINTS.mutualFriends(user.user_id) : null,
    fetcher,
  );
  const mutualFriendCount = mutualFriends?.length ?? 0;
  const openProfileTab = useCallback((t: ProfileTab) => {
    setProfileTab(t);
    setFullProfileOpen(true);
  }, []);
  // Relationship state with this user — drives the Add-Friend button's
  // "Outgoing Friend Request" pending variant.
  const { data: relationships } = useSWR<Relationship[]>(
    !isSelf ? RELATIONSHIP_ENDPOINTS.list : null,
    fetcher,
  );
  const rel = useMemo(
    () =>
      (relationships ?? []).find(
        (r) => r.user_id1 === user.user_id || r.user_id2 === user.user_id,
      ),
    [relationships, user.user_id],
  );
  const isOutgoingPending =
    rel?.status === "pending" && rel.action_user_id === currentUserId;
  const isFriend = rel?.status === "accepted";

  const roles = useMemo<MemberRole[]>(
    () => (member?.roles ?? []).slice().sort((a, b) => b.position - a.position),
    [member],
  );
  const assignedIds = useMemo(() => new Set(roles.map((r) => r.role_id)), [roles]);
  const unassignedRoles = useMemo(
    () =>
      (allRoles ?? [])
        // Exclude already-assigned roles AND the default @everyone role —
        // @everyone is implicit and can never be assigned/removed.
        .filter((r) => !assignedIds.has(r.role_id) && !r.is_default)
        .sort((a, b) => b.position - a.position),
    [allRoles, assignedIds],
  );

  // Outside-click + Escape. Ignore clicks inside the card itself; the menu,
  // dialogs, emoji picker, and full modal are portaled to body and own their
  // own dismissal, so a click in those shouldn't close the card underneath.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (cardRef.current?.contains(t)) return;
      // The role-members popout owns toggling this card open/closed; let its
      // own row handler decide, don't close from underneath it here.
      if ((t as HTMLElement).closest?.("[data-role-popout]")) return;
      // A member row owns the open/close toggle via its own onClick. If we closed
      // here on mousedown, the row's subsequent click would just reopen the card —
      // so the toggle could never turn it off. Let the row handler decide instead.
      if ((t as HTMLElement).closest?.("[data-member-id]")) return;
      // Any open portaled child swallows the click via its own handler; only
      // a true backdrop click (no child open) should close the card.
      if (
        moreMenu ||
        dialogMode ||
        emojiOpen ||
        rolePicker ||
        fullProfileOpen ||
        settingsOpen ||
        statusOpen
      )
        return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (emojiOpen) return setEmojiOpen(false);
      if (rolePicker) return setRolePicker(null);
      if (moreMenu) return setMoreMenu(null);
      if (dialogMode) return setDialogMode(null);
      if (fullProfileOpen) return setFullProfileOpen(false);
      if (settingsOpen || statusOpen) return; // those modals own their Escape
      onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, moreMenu, dialogMode, emojiOpen, rolePicker, fullProfileOpen, settingsOpen, statusOpen]);

  // Horizontal placement is fixed by the anchor (right of it, flipping left on
  // overflow). The vertical position is clamped to the viewport using the
  // card's MEASURED height — the card's height varies (roles, mutual servers,
  // the "You ignored them" row, async data), so a fixed estimate would let a
  // tall card clip off the bottom.
  const left = useMemo(() => {
    const fitsRight = anchorRect.right + MARGIN + CARD_WIDTH <= window.innerWidth - MARGIN;
    return fitsRight
      ? anchorRect.right + MARGIN
      : Math.max(MARGIN, anchorRect.left - CARD_WIDTH - MARGIN);
  }, [anchorRect]);
  const [top, setTop] = useState(() =>
    Math.max(MARGIN, Math.min(anchorRect.top, window.innerHeight - 360 - MARGIN)),
  );
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reclamp = () => {
      const h = el.getBoundingClientRect().height;
      const next = Math.max(MARGIN, Math.min(anchorRect.top, window.innerHeight - h - MARGIN));
      setTop((prev) => (Math.abs(prev - next) < 1 ? prev : next));
    };
    reclamp();
    // Re-clamp when the card's content (and thus height) changes after mount.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(reclamp) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [anchorRect]);
  const cardStyle = useMemo<React.CSSProperties>(
    () => ({ position: "fixed", left, top, width: CARD_WIDTH, zIndex: 1000 }),
    [left, top],
  );

  const handleUnignore = useCallback(async () => {
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unignore(user.user_id), { method: "DELETE" });
      void mutate(RELATIONSHIP_ENDPOINTS.ignoresList);
      window.dispatchEvent(
        new CustomEvent("discord:relationship-toast", {
          detail: { text: `${displayName} unignored` },
        }),
      );
    } catch {
      /* best-effort; SWR reconciles */
    }
  }, [user.user_id, displayName]);

  const handleUnblock = useCallback(async () => {
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unblock(user.user_id), { method: "DELETE" });
      invalidateBlockState();
      window.dispatchEvent(
        new CustomEvent("discord:relationship-toast", {
          detail: { text: `${displayName} unblocked` },
        }),
      );
    } catch {
      /* best-effort; SWR reconciles */
    }
  }, [user.user_id, displayName]);

  const handleAddFriend = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.add(user.user_id), { method: "PUT" });
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch {
      /* best-effort; SWR reconciles */
    } finally {
      setBusy(false);
    }
  }, [busy, user.user_id]);

  const assignRole = useCallback(
    async (roleId: number) => {
      if (!guildId) return;
      try {
        await mutationFetcher(GUILD_ENDPOINTS.memberRole(guildId, user.user_id, roleId), {
          method: "PUT",
        });
        await Promise.all([
          mutate(GUILD_ENDPOINTS.memberById(guildId, user.user_id)),
          // Refresh the roster for this guild — both the unscoped list and every
          // channel-scoped (`?channel_id=`) member panel, since assigning /
          // removing a role can change who can view a channel.
          mutate(
            (key) =>
              typeof key === "string" &&
              key.startsWith(GUILD_ENDPOINTS.members(guildId)),
          ),
        ]);
        setRolePicker(null);
      } catch {
        // best-effort; keep the picker open so the user can retry
      }
    },
    [guildId, user.user_id],
  );

  const removeRole = useCallback(
    async (roleId: number) => {
      if (!guildId) return;
      try {
        await mutationFetcher(GUILD_ENDPOINTS.memberRole(guildId, user.user_id, roleId), {
          method: "DELETE",
        });
        await Promise.all([
          mutate(GUILD_ENDPOINTS.memberById(guildId, user.user_id)),
          // Refresh the roster for this guild — both the unscoped list and every
          // channel-scoped (`?channel_id=`) member panel, since assigning /
          // removing a role can change who can view a channel.
          mutate(
            (key) =>
              typeof key === "string" &&
              key.startsWith(GUILD_ENDPOINTS.members(guildId)),
          ),
        ]);
      } catch {
        // best-effort; SWR revalidation reconciles on next fetch
      }
    },
    [guildId, user.user_id],
  );

  const clearCustomStatus = useCallback(async () => {
    try {
      await mutationFetcher(USER_ENDPOINTS.customStatus, {
        method: "PUT",
        body: { text: null, emoji: null, expires_at: null },
      });
      await mutate(USER_ENDPOINTS.customStatus);
    } catch {
      // best-effort
    }
  }, []);

  const sendMessage = useCallback(async () => {
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);
    try {
      const ch = await mutationFetcher<{ channel_id: number }>(DM_CHANNEL_ENDPOINTS.create, {
        method: "POST",
        body: { recipient_id: user.user_id },
      });
      await mutationFetcher(MESSAGE_ENDPOINTS.create(ch.channel_id), {
        method: "POST",
        body: { content },
      });
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      onClose();
      // `?profile=1` tells DMChatView to open the right-side profile pane.
      router.push(`/channels/@me/${ch.channel_id}?profile=1`);
    } catch {
      /* keep the card open so the user can retry */
    } finally {
      setBusy(false);
    }
  }, [draft, busy, user.user_id, onClose, router]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      <div ref={cardRef} data-user-popout className={styles.card} style={cardStyle} role="dialog" aria-label={`${displayName} profile`}>
        <div className={showProfileGate ? styles.contentBlurred : undefined}>
        <div className={styles.banner} style={{ backgroundColor: bannerBg }}>
          {!isSelf && (
            <div className={styles.bannerActions}>
              {!isFriend &&
                (isOutgoingPending ? (
                  <Tooltip label="Outgoing Friend Request" position="top" noFlip>
                    <button
                      type="button"
                      className={styles.bannerActionBtn}
                      aria-label="Outgoing Friend Request"
                    >
                      <PendingFriendIcon width={16} height={16} />
                    </button>
                  </Tooltip>
                ) : (
                  <Tooltip label="Add Friend" position="top" noFlip>
                    <button
                      type="button"
                      className={styles.bannerActionBtn}
                      aria-label="Add Friend"
                      onClick={() => void handleAddFriend()}
                    >
                      <InvitePersonIcon width={16} height={16} />
                    </button>
                  </Tooltip>
                ))}
              <Tooltip label="More" position="top" noFlip disabled={moreMenu !== null}>
                <button
                  ref={moreBtnRef}
                  type="button"
                  className={styles.bannerActionBtn}
                  aria-label="More"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setMoreMenu({ x: r.left, y: r.bottom + 4 });
                  }}
                >
                  <MoreIcon width={16} height={16} />
                </button>
              </Tooltip>
            </div>
          )}
        </div>

        <button
          type="button"
          className={styles.avatarWrap}
          onClick={() => openProfileTab("activity")}
          aria-label={`View ${displayName}'s full profile`}
        >
          <Avatar src={user.avatar_url} alt={displayName} size={72} seed={user.user_id} />
          <span className={styles.avatarOverlay} aria-hidden="true" />
          <Tooltip label={statusLabel(status)} position="top">
            <span
              className={`${styles.statusDot} ${styles[dotClass] ?? ""}`}
              role="img"
              aria-label={statusLabel(status)}
            />
          </Tooltip>
        </button>

        {/* Self-variant: an Add-Status thought-cloud pill straddling the
            banner edge (replaces the action buttons). */}
        {isSelf && !customStatus?.text && (
          <button
            type="button"
            className={styles.addStatus}
            onClick={() => setStatusOpen(true)}
          >
            <PlusIcon width={14} height={14} />
            <span>Add Status</span>
          </button>
        )}
        {isSelf && customStatus?.text && (
          <div className={styles.statusBubble} aria-label="Custom status">
            <span className={styles.statusBubbleText}>
              {customStatus.emoji && <span>{customStatus.emoji}</span>}
              <span>{customStatus.text}</span>
            </span>
            <div className={styles.statusBubbleActions}>
              <Tooltip label="Edit">
                <button
                  type="button"
                  className={styles.statusBubbleAction}
                  aria-label="Edit status"
                  onClick={() => setStatusOpen(true)}
                >
                  <PencilIcon width={14} height={14} />
                </button>
              </Tooltip>
              <Tooltip label="Clear">
                <button
                  type="button"
                  className={styles.statusBubbleAction}
                  aria-label="Clear status"
                  onClick={() => void clearCustomStatus()}
                >
                  <TrashIcon width={14} height={14} />
                </button>
              </Tooltip>
            </div>
          </div>
        )}

        <div className={styles.body}>
          <div className={styles.nameRow}>
            <span className={styles.displayName}>{member?.nickname ?? displayName}</span>
            <Tooltip label="Add Note (only visible to you)">
              <button
                type="button"
                className={styles.noteBtn}
                aria-label="Add Note"
                onClick={() => {
                  setFocusNoteOnOpen(true);
                  openProfileTab("activity");
                }}
              >
                <AddNoteIcon width={16} height={16} />
              </button>
            </Tooltip>
          </div>
          <div className={styles.username}>
            {user.username}
            {effectivePronouns ? ` • ${effectivePronouns}` : ""}
          </div>

          {effectiveBio && <div className={styles.bio}>{effectiveBio}</div>}

          {moderationKind === "blocked" && (
            <div className={styles.ignoredNotice}>
              <span className={styles.ignoredText}>You blocked them</span>
              <span className={styles.ignoredDot} aria-hidden="true">•</span>
              <button type="button" className={styles.unignoreBtn} onClick={() => void handleUnblock()}>
                Unblock
              </button>
            </div>
          )}
          {moderationKind === "ignored" && (
            <div className={styles.ignoredNotice}>
              <span className={styles.ignoredText}>You ignored them</span>
              <span className={styles.ignoredDot} aria-hidden="true">•</span>
              <button type="button" className={styles.unignoreBtn} onClick={() => void handleUnignore()}>
                Unignore
              </button>
            </div>
          )}

          {!isSelf && (mutualFriendCount > 0 || mutualServerCount > 0) && (
            <div className={styles.mutualRow}>
              {mutualFriendCount > 0 && (
                <div className={styles.mutualFacepile} aria-hidden="true">
                  {(mutualFriends ?? []).slice(0, 3).map((f) => (
                    <Avatar
                      key={f.user_id}
                      src={f.avatar_url}
                      alt={f.display_name ?? f.username}
                      size={16}
                      seed={f.user_id}
                      className={styles.mutualFaceAvatar}
                    />
                  ))}
                </div>
              )}
              {mutualFriendCount > 0 && (
                <button
                  type="button"
                  className={styles.mutualSegment}
                  onClick={() => openProfileTab("mutualFriends")}
                >
                  {mutualFriendCount} Mutual Friend{mutualFriendCount === 1 ? "" : "s"}
                </button>
              )}
              {mutualFriendCount > 0 && mutualServerCount > 0 && (
                <span className={styles.mutualDot} aria-hidden="true">•</span>
              )}
              {mutualServerCount > 0 && (
                <button
                  type="button"
                  className={styles.mutualSegment}
                  onClick={() => openProfileTab("mutualServers")}
                >
                  {mutualServerCount} Mutual Server{mutualServerCount === 1 ? "" : "s"}
                </button>
              )}
            </div>
          )}

          {guildId && (
            <section className={styles.rolesSection}>
              <h3 className={styles.rolesHead}>Roles</h3>
              <div className={styles.roleChips}>
                {roles.map((r) => (
                  <span key={r.role_id} className={styles.roleChip}>
                    <button
                      type="button"
                      className={styles.roleChipRemove}
                      aria-label={`Remove ${r.name}`}
                      onClick={() => void removeRole(r.role_id)}
                    >
                      <span
                        className={styles.roleDot}
                        style={{ backgroundColor: roleColorHex(r.color) }}
                      />
                      <span className={styles.roleChipX} aria-hidden="true">×</span>
                    </button>
                    <span className={styles.roleName}>{r.name}</span>
                  </span>
                ))}
                <Tooltip label="Add role">
                  <button
                    ref={roleAddBtnRef}
                    type="button"
                    className={styles.roleAddBtn}
                    aria-label="Add role"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setRolePicker({ x: r.left, y: r.bottom + 4 });
                    }}
                  >
                    <PlusIcon width={14} height={14} />
                  </button>
                </Tooltip>
              </div>
            </section>
          )}

          {isSelf ? (
            <button
              type="button"
              className={styles.editProfileBtn}
              onClick={() => setSettingsOpen(true)}
            >
              <PencilIcon width={18} height={18} />
              <span>Edit Profile</span>
            </button>
          ) : (
            <div className={styles.composer}>
              <input
                type="text"
                className={styles.composerInput}
                placeholder={`Message @${displayName}`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
              />
              <button
                type="button"
                className={styles.emojiBtn}
                aria-label="Emoji"
                onClick={() => setEmojiOpen((v) => !v)}
              >
                <EmojiIcon width={22} height={22} />
              </button>
            </div>
          )}
        </div>
        </div>
        {showProfileGate && (
          <div className={styles.ignoreConfirm}>
            <div className={styles.confirmAvatarWrap}>
              <Avatar src={user.avatar_url} alt={displayName} size={64} seed={user.user_id} />
              <span className={styles.confirmBadge} aria-hidden="true">
                {moderationKind === "blocked" ? (
                  <BlockIcon width={22} height={22} />
                ) : (
                  <EyeSlashIcon width={22} height={22} />
                )}
              </span>
            </div>
            <h2 className={styles.confirmTitle}>Show Profile?</h2>
            <p className={styles.confirmBody}>
              You {moderationKind === "blocked" ? "blocked" : "ignored"}{" "}
              <strong>{displayName}</strong>, so just making sure. They won&apos;t be notified, and
              will still be {moderationKind === "blocked" ? "blocked" : "ignored"}
            </p>
            <button
              type="button"
              className={styles.confirmPrimary}
              onClick={() => setProfileRevealed(true)}
            >
              Yes, show profile
            </button>
            {/* Blocking always confirms — only the softer "ignore" gate offers a
                permanent dismiss. */}
            {moderationKind === "ignored" && (
              <button
                type="button"
                className={styles.confirmDismiss}
                onClick={dismissIgnoreConfirm}
              >
                Don&apos;t show this again
              </button>
            )}
          </div>
        )}
      </div>

      {moreMenu && (
        <ContextMenu
          x={moreMenu.x}
          y={moreMenu.y}
          onClose={() => setMoreMenu(null)}
          items={
            [
              { label: "View Full Profile", onClick: () => openProfileTab("activity") },
              {
                label: "Invite to Server",
                submenu: (guilds ?? []).map((g) => ({
                  label: g.name,
                  // Create an invite for this guild, post it into the target
                  // user's DM (renders as an invite-embed card), then open
                  // that DM — Discord's "Invite to Server" behaviour.
                  onClick: () => {
                    const serverId = g.server_id ?? g.guild_id ?? g.id;
                    if (serverId == null) return;
                    void (async () => {
                      try {
                        const { dmChannelId } = await inviteUserToGuild(
                          serverId,
                          user.user_id,
                        );
                        // Navigate immediately; revalidate the DM list in the
                        // background so it doesn't block the transition.
                        void mutate(DM_CHANNEL_ENDPOINTS.list);
                        onClose();
                        router.push(`/channels/@me/${dmChannelId}`);
                      } catch {
                        /* best-effort — leave the popout open on failure. */
                      }
                    })();
                  },
                })),
              },
              // Block / ignore toggles — blocked → Unblock; ignored → Unignore +
              // Block; neither → Ignore + Block. Matches the member / message menus.
              ...(isBlockedUser
                ? [
                    {
                      label: "Unblock",
                      separator: true,
                      onClick: () => void handleUnblock(),
                    },
                  ]
                : [
                    {
                      label: isIgnoredUser ? "Unignore" : "Ignore",
                      separator: true,
                      onClick: () =>
                        isIgnoredUser ? void handleUnignore() : setDialogMode("ignore"),
                    },
                    {
                      label: "Block",
                      danger: true,
                      onClick: () => setDialogMode("block"),
                    },
                  ]),
              { label: "Report User Profile", danger: true, onClick: () => setDialogMode("report") },
            ] satisfies MenuItem[]
          }
        />
      )}

      {rolePicker && (
        <ContextMenu
          x={rolePicker.x}
          y={rolePicker.y}
          onClose={() => setRolePicker(null)}
          items={
            unassignedRoles.length > 0
              ? unassignedRoles.map((r) => ({
                  label: r.name,
                  onClick: () => void assignRole(r.role_id),
                }))
              : [{ label: "No roles to add", onClick: () => {}, disabled: true }]
          }
        />
      )}

      {emojiOpen && (
        <EmojiPicker
          onSelect={(char) => {
            setDraft((d) => d + char);
            setEmojiOpen(false);
          }}
          onClose={() => setEmojiOpen(false)}
          style={{
            position: "fixed",
            left: Math.max(MARGIN, (cardStyle.left as number)),
            bottom: Math.max(MARGIN, window.innerHeight - (cardStyle.top as number) - 360 + 8),
            zIndex: 1002,
          }}
        />
      )}

      <BlockDialog
        open={dialogMode === "block"}
        user={user}
        onCancel={() => setDialogMode(null)}
        onSwitchToIgnore={() => setDialogMode("ignore")}
        onConfirm={() => setDialogMode(null)}
      />
      <IgnoreDialog
        open={dialogMode === "ignore"}
        user={user}
        onCancel={() => setDialogMode(null)}
        onSwitchToBlock={() => setDialogMode("block")}
        onConfirm={() => setDialogMode(null)}
      />
      <ReportDialog
        open={dialogMode === "report"}
        user={user}
        onClose={() => setDialogMode(null)}
        onSwitchToIgnore={() => setDialogMode("ignore")}
        onSwitchToBlock={() => setDialogMode("block")}
      />

      {fullProfileOpen && (
        <UserProfileModal
          user={user}
          focusNoteOnOpen={focusNoteOnOpen}
          initialTab={profileTab}
          onClose={() => {
            setFullProfileOpen(false);
            setFocusNoteOnOpen(false);
          }}
        />
      )}

      {isSelf && (
        <UserSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      )}
      {isSelf && statusOpen && (
        <SetStatusModal
          isOpen
          onClose={() => setStatusOpen(false)}
          user={{
            user_id: user.user_id,
            username: user.username,
            display_name: user.display_name,
            avatar_url: user.avatar_url,
            banner_color: user.banner_color ?? null,
            status: user.status ?? "offline",
          }}
        />
      )}
    </>,
    document.body,
  );
}
