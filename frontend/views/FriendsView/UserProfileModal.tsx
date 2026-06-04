"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { parseUtc } from "@/lib/time";
import {
  DM_CHANNEL_ENDPOINTS,
  GUILD_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import {
  CloseIcon,
  DotsIcon,
  FriendsIcon,
  InvitePersonIcon,
  PendingFriendIcon,
} from "@/components/icons";
import Avatar from "@/components/common/Avatar/Avatar";
import Tooltip from "@/components/common/Tooltip";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { defaultAvatarColor } from "@/lib/defaultAvatar";
import { inviteUserToGuild } from "@/lib/invite";
import BlockDialog from "./BlockDialog";
import IgnoreDialog from "./IgnoreDialog";
import ReportDialog from "./ReportDialog";
import styles from "./UserProfileModal.module.css";

interface Guild {
  server_id: number;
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

interface Relationship {
  user_id1: number;
  user_id2: number;
  status: string;
  action_user_id: number;
}

/** Discord's guild acronym for the no-icon fallback tile — first letter of each
 *  whitespace-separated word (e.g. "LUDO GANG" → "LG"). */
function guildInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 4)
    .toUpperCase();
}

export interface UserSummary {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_url?: string | null;
  banner_color?: string | null;
  account_created_at?: string;
  bio?: string | null;
  /** Presence for the status dot overlay. Optional — defaults to offline. */
  status?: string;
}

const STATUS_DOT_CLASS: Record<string, string> = {
  online: "dotOnline",
  idle: "dotIdle",
  dnd: "dotDnd",
  invisible: "dotOffline",
  offline: "dotOffline",
};

interface Props {
  user: UserSummary;
  /** If the relationship with this user is pending, which side initiated it.
   *  `null` / undefined means there is no pending request to act on. */
  pendingDirection?: "sent" | "incoming" | null;
  onClose: () => void;
  /** When true, auto-focus the personal-note textarea on mount. Used by the
   *  UserProfilePane's Add-Note glyph: clicking it opens this modal with the
   *  note input already active so the user can start typing immediately. */
  focusNoteOnOpen?: boolean;
  /** Which tab to open on mount. Defaults to "activity". The UserPopoutCard's
   *  "N Mutual Friends • N Mutual Servers" row opens the modal directly on the
   *  corresponding tab. */
  initialTab?: Tab;
}

type Tab = "activity" | "mutualFriends" | "mutualServers";

const TAB_ORDER: Tab[] = ["activity", "mutualFriends", "mutualServers"];

function formatMemberSince(iso?: string): string {
  if (!iso) return "—";
  const d = parseUtc(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

type DialogMode = "block" | "ignore" | "report" | null;

export default function UserProfileModal({
  user,
  pendingDirection = null,
  onClose,
  focusNoteOnOpen = false,
  initialTab = "activity",
}: Props) {
  const router = useRouter();
  const { userId: currentUserId } = useCurrentUser();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [submitting, setSubmitting] = useState(false);
  const [moreMenu, setMoreMenu] = useState<{ x: number; y: number } | null>(null);
  // Separate "Remove Friend" popup anchored to the friend-state icon button.
  const [friendMenu, setFriendMenu] = useState<{ x: number; y: number } | null>(null);
  const friendMenuClosedAtRef = useRef<number>(0);
  const noteRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Auto-focus the personal-note textarea when the caller asked for it
  // (e.g. UserProfilePane's "Add Note" glyph). `focusNoteOnOpen` is set by
  // the parent at mount and never toggles back to true within a single
  // modal lifetime — the modal is destroyed + recreated each open — so
  // listing it in deps is safe and re-runs only on the first render.
  React.useEffect(() => {
    if (!focusNoteOnOpen) return undefined;
    // Defer a tick so the modal's mount animation doesn't fight the focus.
    const handle = window.setTimeout(() => {
      noteRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(handle);
  }, [focusNoteOnOpen]);
  /** Timestamp (ms) of the most recent menu close — used so a click on the
   *  trigger that just closed the menu via ContextMenu's outside-mousedown
   *  handler doesn't immediately re-open it. */
  const moreMenuClosedAtRef = useRef<number>(0);
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const { data: guilds } = useSWR<Guild[]>(
    moreMenu !== null ? GUILD_ENDPOINTS.list : null,
    fetcher,
  );

  // Mutual servers + friends — fetched on mount so the tab labels can show
  // their counts (Discord renders "N Mutual Servers" / "N Mutual Friends").
  const { data: mutualServers } = useSWR<MutualServer[]>(
    USER_ENDPOINTS.mutualServers(user.user_id),
    fetcher,
  );
  const { data: mutualFriends } = useSWR<MutualFriend[]>(
    USER_ENDPOINTS.mutualFriends(user.user_id),
    fetcher,
  );

  // Relationship with this user → friend-state icon button (Add Friend /
  // Outgoing Friend Request / Friend). Prefer the explicit `pendingDirection`
  // prop when the caller passed it; otherwise derive from the relationships list.
  const { data: relationships } = useSWR<Relationship[]>(
    RELATIONSHIP_ENDPOINTS.list,
    fetcher,
  );
  const rel = React.useMemo(
    () =>
      (relationships ?? []).find(
        (r) => r.user_id1 === user.user_id || r.user_id2 === user.user_id,
      ),
    [relationships, user.user_id],
  );
  const isFriend = rel?.status === "accepted";
  const isOutgoingPending =
    pendingDirection === "sent" ||
    (pendingDirection == null &&
      rel?.status === "pending" &&
      rel.action_user_id === currentUserId);
  const isIncomingPending =
    pendingDirection === "incoming" ||
    (pendingDirection == null &&
      rel?.status === "pending" &&
      rel.action_user_id === user.user_id);

  // Per-viewer personal note — server-side, scoped to the current user via
  // the relationships note API. Keyed by the target's user_id.
  //
  // SWR holds the committed value from the server; `noteDraft` is the live
  // textarea value. Enter (without Shift) commits the draft and blurs the
  // field; blur also commits as a safety net so unsaved typing isn't lost
  // when the user clicks elsewhere. Shift+Enter inserts a newline as expected
  // for multi-line notes. Empty value PUTs an empty string, which the backend
  // upsert treats as a clear.
  const noteKey = RELATIONSHIP_ENDPOINTS.note(user.user_id);
  const { data: noteData } = useSWR<{ note: string }>(noteKey, fetcher);
  const [noteDraft, setNoteDraft] = useState("");
  // `dirty` is set true the moment the user types, and cleared after a
  // successful commit. The sync-from-SWR effect below respects this flag so
  // an SWR revalidation that fires mid-edit cannot overwrite the draft.
  const [isNoteDirty, setIsNoteDirty] = useState(false);
  // Live-synced ref so commitNote can compare the *current* draft to the
  // value it committed, without closing over a stale noteDraft. Closes the
  // race where a user types during the in-flight PUT/revalidate.
  const noteDraftRef = useRef("");
  noteDraftRef.current = noteDraft;
  useEffect(() => {
    if (isNoteDirty) return;
    setNoteDraft(noteData?.note ?? "");
  }, [noteData?.note, isNoteDirty]);
  async function commitNote(value: string) {
    await mutationFetcher(noteKey, { method: "PUT", body: { note: value } });
    await mutate(noteKey);
    // Only clear dirty if the user hasn't typed since this commit started.
    // Otherwise leave it true so the next blur still commits the new draft.
    if (noteDraftRef.current === value) setIsNoteDirty(false);
  }
  function handleNoteChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setNoteDraft(e.target.value);
    setIsNoteDirty(true);
  }
  function handleNoteKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter just blurs — the textarea's onBlur handler is the single
    // source of commits, which avoids the duplicate PUT we'd get if Enter
    // also called commitNote explicitly.
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.blur();
    }
  }

  const displayName = user.display_name ?? user.username;
  const friendCount = mutualFriends?.length ?? 0;
  const serverCount = mutualServers?.length ?? 0;
  const tabLabels: Record<Tab, string> = {
    activity: "Activity",
    mutualFriends:
      friendCount > 0 ? `${friendCount} Mutual Friends` : "No Mutual Friends",
    mutualServers:
      serverCount > 0 ? `${serverCount} Mutual Servers` : "No Mutual Servers",
  };

  function openServer(serverId: number) {
    onClose();
    router.push(`/channels/${serverId}`);
  }
  const bannerBg = user.banner_color ?? defaultAvatarColor(user.user_id);
  const statusDotClass =
    STATUS_DOT_CLASS[user.status ?? "offline"] ?? STATUS_DOT_CLASS.offline;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function runRequestAction(
    url: string,
    method: "PUT" | "DELETE",
  ): Promise<void> {
    if (submitting) return;
    setSubmitting(true);
    try {
      await mutationFetcher(url, { method });
      void mutate(RELATIONSHIP_ENDPOINTS.list);
      onClose();
    } catch {
      // best-effort — SWR revalidation will reconcile
    } finally {
      setSubmitting(false);
    }
  }
  const handleAccept = () =>
    runRequestAction(RELATIONSHIP_ENDPOINTS.add(user.user_id), "PUT");
  const handleCancelOrIgnore = () =>
    runRequestAction(RELATIONSHIP_ENDPOINTS.remove(user.user_id), "DELETE");

  async function openDmWith(recipientId: number = user.user_id) {
    try {
      const ch = await mutationFetcher<{ channel_id: number }>(
        DM_CHANNEL_ENDPOINTS.create,
        { method: "POST", body: { recipient_id: recipientId } },
      );
      // Await the revalidation so the destination DMChatView sees the new
      // channel in SWR's cache on first render (otherwise it briefly flashes
      // "Conversation not found." while the background fetch completes).
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      onClose();
      router.push(`/channels/@me/${ch.channel_id}`);
    } catch {
      // Best-effort — keep the modal open so the user can retry.
    }
  }

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => {
        // Only close on a backdrop click — NOT on events bubbled through
        // the React tree from portal-rendered children (ContextMenu /
        // Block/Ignore/Report dialogs all live in document.body).
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close"
        >
          <CloseIcon width={16} height={16} />
        </button>

        {/* ── Left column: inner profile card holding banner + info ── */}
        <div className={styles.leftCol}>
          <div className={styles.profileCard}>
          <div className={styles.banner} style={{ backgroundColor: bannerBg }} />
          <div className={styles.avatarWrap}>
            <Avatar
              src={user.avatar_url}
              alt={displayName}
              size={140}
              seed={user.user_id}
              className={styles.avatar}
            />
            <span
              className={`${styles.statusDot} ${styles[statusDotClass]}`}
              aria-hidden="true"
            />
          </div>

          <div className={styles.namesBlock}>
            <h2 className={styles.displayName}>{displayName}</h2>
            <div className={styles.username}>{user.username}</div>
          </div>

          {pendingDirection === "incoming" && (
            <div className={styles.requestBlock}>
              <p className={styles.requestText}>
                <strong>{displayName}</strong> sent you a friend request.
              </p>
              <div className={styles.requestActions}>
                <button
                  type="button"
                  className={styles.requestAccept}
                  onClick={handleAccept}
                  disabled={submitting}
                >
                  Accept
                </button>
                <button
                  type="button"
                  className={styles.requestIgnore}
                  onClick={handleCancelOrIgnore}
                  disabled={submitting}
                >
                  Ignore
                </button>
              </div>
            </div>
          )}
          {pendingDirection === "sent" && (
            <div className={styles.requestBlock}>
              <p className={styles.requestText}>
                You sent <strong>{displayName}</strong> a friend request.
              </p>
              <div className={styles.requestActions}>
                <button
                  type="button"
                  className={styles.requestIgnore}
                  onClick={handleCancelOrIgnore}
                  disabled={submitting}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.messageBtn}
              onClick={() => void openDmWith()}
            >
              <span className={styles.messageIcon} aria-hidden="true">💬</span>
              Message
            </button>

            {/* Friend-state icon button: Friend (→ Remove Friend menu) /
                Outgoing Friend Request / Add Friend. */}
            {isFriend ? (
              <Tooltip label="Friend" position="top" noFlip disabled={friendMenu !== null}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Friend"
                  onClick={(e) => {
                    if (
                      friendMenu === null &&
                      performance.now() - friendMenuClosedAtRef.current < 300
                    ) {
                      return;
                    }
                    if (friendMenu !== null) {
                      setFriendMenu(null);
                      friendMenuClosedAtRef.current = performance.now();
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    setFriendMenu({ x: rect.left, y: rect.bottom + 4 });
                  }}
                >
                  <FriendsIcon width={20} height={20} />
                </button>
              </Tooltip>
            ) : isOutgoingPending ? (
              <Tooltip label="Outgoing Friend Request" position="top" noFlip>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Outgoing Friend Request"
                  disabled
                >
                  <PendingFriendIcon width={20} height={20} />
                </button>
              </Tooltip>
            ) : isIncomingPending ? (
              <Tooltip label="Accept Friend Request" position="top" noFlip>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Accept Friend Request"
                  disabled={submitting}
                  onClick={handleAccept}
                >
                  <InvitePersonIcon width={20} height={20} />
                </button>
              </Tooltip>
            ) : (
              <Tooltip label="Add Friend" position="top" noFlip>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Add Friend"
                  disabled={submitting}
                  onClick={handleAccept}
                >
                  <InvitePersonIcon width={20} height={20} />
                </button>
              </Tooltip>
            )}

            <Tooltip label="More" disabled={moreMenu !== null}>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="More"
                onClick={(e) => {
                  // ContextMenu's outside-mousedown handler runs before this
                  // click and closes the menu. If we just closed (<300ms ago)
                  // via that path, treat this click as the second click of a
                  // toggle and DON'T re-open.
                  if (
                    moreMenu === null &&
                    performance.now() - moreMenuClosedAtRef.current < 300
                  ) {
                    return;
                  }
                  if (moreMenu !== null) {
                    setMoreMenu(null);
                    moreMenuClosedAtRef.current = performance.now();
                    return;
                  }
                  const rect = (
                    e.currentTarget as HTMLButtonElement
                  ).getBoundingClientRect();
                  setMoreMenu({ x: rect.right, y: rect.bottom + 4 });
                }}
              >
                <DotsIcon />
              </button>
            </Tooltip>
          </div>

          <div className={styles.metaBlock}>
            <div className={styles.metaLabel}>Member Since</div>
            <div className={styles.metaValue}>{formatMemberSince(user.account_created_at)}</div>
          </div>

          <div className={styles.metaBlock}>
            <div className={styles.metaLabel}>Note (only visible to you)</div>
            <textarea
              ref={noteRef}
              className={styles.noteInput}
              placeholder="Click to add a note"
              value={noteDraft}
              onChange={handleNoteChange}
              onKeyDown={handleNoteKeyDown}
              onBlur={() => void commitNote(noteDraft)}
              maxLength={256}
              rows={3}
            />
          </div>
          </div>
        </div>

        {/* ── Right column: tabs + content ── */}
        <div className={styles.rightCol}>
          <div className={styles.tabBar} role="tablist">
            {TAB_ORDER.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={`${styles.tab} ${tab === t ? styles.tabActive : ""}`}
                onClick={() => setTab(t)}
              >
                {tabLabels[t]}
              </button>
            ))}
          </div>

          <div
            className={`${styles.tabPanel} ${
              (tab === "mutualFriends" && friendCount > 0) ||
              (tab === "mutualServers" && serverCount > 0)
                ? styles.tabPanelList
                : ""
            }`}
          >
            {tab === "activity" && (
              <EmptyState
                title={`${displayName} doesn't have any activity to share here`}
                description="They're in stealth mode 🥷 ask them about their ninja training techniques"
                ctaLabel="Message"
                onCtaClick={() => void openDmWith()}
              />
            )}
            {tab === "mutualFriends" &&
              (friendCount > 0 ? (
                <div className={styles.mutualList}>
                  {(mutualFriends ?? []).map((f) => (
                    <button
                      key={f.user_id}
                      type="button"
                      className={styles.mutualRow}
                      onClick={() => void openDmWith(f.user_id)}
                    >
                      <Avatar
                        src={f.avatar_url}
                        alt={f.display_name ?? f.username}
                        size={32}
                        seed={f.user_id}
                        className={styles.mutualGuildIcon}
                      />
                      <span className={styles.mutualName}>
                        {f.display_name ?? f.username}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="You don't have any friends in common"
                  description="Your friend networks are like separate galaxies - time for them to collide!"
                />
              ))}
            {tab === "mutualServers" &&
              (serverCount > 0 ? (
                <div className={styles.mutualList}>
                  {(mutualServers ?? []).map((s) => (
                    <button
                      key={s.server_id}
                      type="button"
                      className={styles.mutualRow}
                      onClick={() => openServer(s.server_id)}
                    >
                      {s.icon_url ? (
                        <Image
                          src={s.icon_url}
                          alt={s.name}
                          width={32}
                          height={32}
                          className={styles.mutualGuildIcon}
                        />
                      ) : (
                        <span
                          className={`${styles.mutualGuildIcon} ${styles.mutualGuildIconFallback}`}
                          aria-hidden="true"
                        >
                          {guildInitials(s.name)}
                        </span>
                      )}
                      <span className={styles.mutualName}>{s.name}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="You don't have any servers in common"
                  description="Join the same servers to unlock shared emotes and more VC channels to hang in"
                />
              ))}
          </div>
        </div>
      </div>

      {/* ── More-options dropdown (Invite / Ignore / Block / Report) ─────── */}
      {friendMenu && (
        <ContextMenu
          x={friendMenu.x}
          y={friendMenu.y}
          onClose={() => setFriendMenu(null)}
          items={
            [
              {
                label: "Remove Friend",
                onClick: handleCancelOrIgnore,
              },
            ] satisfies MenuItem[]
          }
        />
      )}

      {moreMenu && (
        <ContextMenu
          x={moreMenu.x}
          y={moreMenu.y}
          onClose={() => setMoreMenu(null)}
          items={
            [
              {
                label: "Invite to Server",
                submenu: (guilds ?? []).map((g) => ({
                  label: g.name,
                  // Create an invite for this guild and post it into the
                  // target user's DM (renders as an invite-embed card), then
                  // open that DM — like Discord's "Invite to Server".
                  onClick: () => {
                    void (async () => {
                      try {
                        const { dmChannelId } = await inviteUserToGuild(
                          g.server_id,
                          user.user_id,
                        );
                        // Navigate immediately; revalidate the DM list in the
                        // background so it doesn't block the transition.
                        void mutate(DM_CHANNEL_ENDPOINTS.list);
                        onClose();
                        router.push(`/channels/@me/${dmChannelId}`);
                      } catch {
                        /* best-effort — leave the modal open on failure. */
                      }
                    })();
                  },
                })),
              },
              {
                label: "Ignore",
                separator: true,
                onClick: () => setDialogMode("ignore"),
              },
              {
                label: "Block",
                danger: true,
                onClick: () => setDialogMode("block"),
              },
              {
                label: "Report User Profile",
                danger: true,
                onClick: () => setDialogMode("report"),
              },
            ] satisfies MenuItem[]
          }
        />
      )}

      <BlockDialog
        open={dialogMode === "block"}
        user={user}
        onCancel={() => setDialogMode(null)}
        onSwitchToIgnore={() => setDialogMode("ignore")}
        onConfirm={() => {
          // Design-only confirm — Block / Ignore dialogs exist for visual
          // completeness only. No API call is intentional. If wiring up,
          // RELATIONSHIP_ENDPOINTS.block(user.user_id) hits the backend.
          setDialogMode(null);
        }}
      />
      <IgnoreDialog
        open={dialogMode === "ignore"}
        user={user}
        onCancel={() => setDialogMode(null)}
        onSwitchToBlock={() => setDialogMode("block")}
        onConfirm={() => {
          // Design-only confirm — see BlockDialog above. The backend ignore
          // endpoint exists (RELATIONSHIP_ENDPOINTS.ignore) but is not
          // wired by design for this iteration.
          setDialogMode(null);
        }}
      />
      <ReportDialog
        open={dialogMode === "report"}
        user={user}
        onClose={() => setDialogMode(null)}
        onSwitchToIgnore={() => setDialogMode("ignore")}
        onSwitchToBlock={() => setDialogMode("block")}
      />
    </div>
  );
}

interface EmptyProps {
  title: string;
  description: string;
  ctaLabel?: string;
  onCtaClick?: () => void;
}

function EmptyState({ title, description, ctaLabel, onCtaClick }: EmptyProps) {
  return (
    <div className={styles.emptyState}>
      <div className={styles.emptyTitle}>{title}</div>
      <div className={styles.emptyDesc}>{description}</div>
      {ctaLabel && (
        <button type="button" className={styles.emptyCta} onClick={onCtaClick}>
          <span className={styles.messageIcon} aria-hidden="true">💬</span>
          {ctaLabel}
        </button>
      )}
    </div>
  );
}

