"use client";

import React, { useMemo, useRef, useState } from "react";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  GUILD_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import Avatar from "@/components/common/Avatar/Avatar";
import Tooltip from "@/components/common/Tooltip/Tooltip";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import BlockDialog from "@/views/FriendsView/BlockDialog";
import IgnoreDialog from "@/views/FriendsView/IgnoreDialog";
import ReportDialog from "@/views/FriendsView/ReportDialog";
import { useCurrentUser } from "@/lib/useCurrentUser";
import {
  useBlockedUsers,
  useIgnoredUsers,
  invalidateBlockState,
} from "@/lib/useBlockedUsers";
import {
  AddNoteIcon,
  BlockIcon,
  ChevronRightIcon,
  FriendsIcon,
  InvitePersonIcon,
  MoreIcon,
  PendingFriendIcon,
} from "@/components/icons";
import type { UserSummary } from "@/views/FriendsView/UserProfileModal";
import { parseUtc } from "@/lib/time";
import styles from "./UserProfilePane.module.css";

interface MutualServer {
  server_id: number;
  name: string;
}
interface MutualFriend {
  user_id: number;
}
interface Relationship {
  user_id1: number;
  user_id2: number;
  status: string;
  action_user_id: number;
}
interface Guild {
  server_id: number;
  name: string;
}

type DialogMode = "block" | "ignore" | "report" | null;

interface Props {
  user: UserSummary;
  /** Open the full popup `UserProfileModal`. Wired to the avatar, the
   *  add-note glyph next to the name, and the "View Full Profile" footer
   *  button. The optional `opts.focusNote` flag tells the parent to mount
   *  the modal with the note textarea pre-focused (the Add-Note glyph path). */
  onViewFullProfile: (opts?: { focusNote?: boolean }) => void;
  onClose: () => void;
  /** When true the user has blocked this person — the pane opens on a
   *  "Show Profile?" confirmation gate before revealing the normal content. */
  isBlocked?: boolean;
}

const DOT_CLASS: Record<string, string> = {
  online: "dotOnline",
  idle: "dotIdle",
  dnd: "dotDnd",
  invisible: "dotOffline",
  offline: "dotOffline",
};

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

/**
 * 340px right-side profile inspector that slides in beside the chat feed.
 * Mirrors Discord's compact-profile pane: banner with action pills, avatar
 * straddling the banner edge, name + username, Member Since / Mutual Servers
 * / Mutual Friends cards, and a "View Full Profile" footer button.
 *
 * Three controls hand off to the full popup modal via `onViewFullProfile`:
 *   - the avatar (clickable),
 *   - the small Add Note glyph next to the display name,
 *   - the footer "View Full Profile" button.
 */
export default function UserProfilePane({
  user,
  onViewFullProfile,
  onClose: _onClose,
  isBlocked = false,
}: Props) {
  // `_onClose` retained in the API for future ESC handling but unused in the
  // pane chrome today — the parent owns the pane-toggle.
  void _onClose;

  const displayName = user.display_name ?? user.username ?? "Unknown";
  const status = user.status ?? "offline";
  const dotClass = DOT_CLASS[status] ?? "dotOffline";
  const bannerColor = user.banner_color ?? "#5c64f4";

  const { userId: currentUserId } = useCurrentUser();
  // Live block/ignore state so the More menu renders Unblock / Unignore toggles
  // and the gate / notice update immediately after unblockUser() succeeds.
  // Fall back to the prop while blockedIds is still loading to avoid flicker.
  const { blockedIds, isLoading: blockedIdsLoading } = useBlockedUsers();
  const { ignoredIds } = useIgnoredUsers();
  const isUserBlocked = blockedIds.has(user.user_id);
  const isUserIgnored = ignoredIds.has(user.user_id);
  // Drives the "Show Profile?" gate and "You blocked them" notice.
  // Uses live state once loaded; falls back to the prop during initial load.
  const blockedForUi = blockedIdsLoading ? isBlocked : isUserBlocked;
  const [moreMenu, setMoreMenu] = useState<{ x: number; y: number } | null>(null);
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [busy, setBusy] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);

  // Mutual servers + friends — drives the count rows (replaces hardcoded "0").
  const { data: mutualServers } = useSWR<MutualServer[]>(
    USER_ENDPOINTS.mutualServers(user.user_id),
    fetcher,
  );
  const { data: mutualFriends } = useSWR<MutualFriend[]>(
    USER_ENDPOINTS.mutualFriends(user.user_id),
    fetcher,
  );
  const mutualServerCount = mutualServers?.length ?? 0;
  const mutualFriendCount = mutualFriends?.length ?? 0;

  // Account-level pronouns for the full profile (the pane is not guild-scoped,
  // so it shows the user's global pronouns next to their username).
  const { data: accountProfile } = useSWR<{ pronouns?: string | null }>(
    USER_ENDPOINTS.byId(user.user_id),
    fetcher,
  );
  const pronouns = accountProfile?.pronouns ?? null;

  // Relationship with this user → Add Friend / Outgoing Request / Friend state.
  const { data: relationships } = useSWR<Relationship[]>(
    RELATIONSHIP_ENDPOINTS.list,
    fetcher,
  );
  const rel = useMemo(
    () =>
      (relationships ?? []).find(
        (r) => r.user_id1 === user.user_id || r.user_id2 === user.user_id,
      ),
    [relationships, user.user_id],
  );
  const isFriend = rel?.status === "accepted";
  const isOutgoingPending =
    rel?.status === "pending" && rel.action_user_id === currentUserId;
  // Incoming request: pending, and the OTHER person made the last action.
  const isIncomingPending =
    rel?.status === "pending" && rel.action_user_id !== currentUserId;

  // Guilds for the "Invite to Server" submenu (lazy: only when More opens).
  const { data: guilds } = useSWR<Guild[]>(
    moreMenu ? GUILD_ENDPOINTS.list : null,
    fetcher,
  );

  async function addFriend() {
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
  }

  // Decline an incoming request — DELETE drops the pending relationship row.
  async function ignoreRequest() {
    if (busy) return;
    setBusy(true);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.remove(user.user_id), {
        method: "DELETE",
      });
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch {
      /* best-effort; SWR reconciles */
    } finally {
      setBusy(false);
    }
  }

  // Unblock / unignore — DELETE the relationship, then refresh every cache that
  // derives from it so the toggle flips back everywhere consistently.
  async function unblockUser() {
    if (busy) return;
    setBusy(true);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unblock(user.user_id), {
        method: "DELETE",
      });
      invalidateBlockState();
    } catch {
      /* best-effort; SWR reconciles */
    } finally {
      setBusy(false);
    }
  }
  async function unignoreUser() {
    if (busy) return;
    setBusy(true);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.unignore(user.user_id), {
        method: "DELETE",
      });
      // Ignores are message-rendering-only (used by useIgnoredUsers for message
      // suppression) — they are not block relationships, so we intentionally
      // only refresh ignoresList here and do NOT call invalidateBlockState or
      // refresh DM_CHANNEL_ENDPOINTS.list (those are block-specific caches).
      void mutate(RELATIONSHIP_ENDPOINTS.ignoresList);
    } catch {
      /* best-effort; SWR reconciles */
    } finally {
      setBusy(false);
    }
  }

  // Blocked users open on a confirmation gate; the real profile renders blurred
  // behind the gate until confirmed.
  const [revealed, setRevealed] = React.useState(false);
  // Re-arm the gate when the pane is reused for a different user (the prop can
  // change without a remount).
  React.useEffect(() => {
    setRevealed(false);
  }, [user.user_id]);
  const showGate = blockedForUi && !revealed;

  return (
    <aside className={styles.pane} aria-label={`${displayName} profile`}>
      {/* While the gate is up the blurred profile is hidden from AT + made
          non-interactive (inert) so its controls aren't tabbable / announced. */}
      <div
        className={showGate ? styles.contentBlurred : undefined}
        aria-hidden={showGate || undefined}
        inert={showGate || undefined}
      >
      <div className={styles.bannerWrap}>
        <div
          className={styles.banner}
          style={{ backgroundColor: bannerColor }}
        />
        <div className={styles.bannerActions}>
          {!isFriend &&
            !isIncomingPending &&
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
                  disabled={busy}
                  onClick={() => void addFriend()}
                >
                  <InvitePersonIcon width={16} height={16} />
                </button>
              </Tooltip>
            ))}
          {isFriend && (
            <Tooltip label="Friend" position="top" noFlip>
              <button
                type="button"
                className={styles.bannerActionBtn}
                aria-label="Friend"
              >
                <FriendsIcon width={16} height={16} />
              </button>
            </Tooltip>
          )}
          <Tooltip label="More" position="top" noFlip disabled={moreMenu !== null}>
            <button
              ref={moreBtnRef}
              type="button"
              className={styles.bannerActionBtn}
              aria-label="More"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setMoreMenu({ x: r.right, y: r.bottom + 4 });
              }}
            >
              <MoreIcon width={16} height={16} />
            </button>
          </Tooltip>
        </div>
        <button
          type="button"
          className={styles.avatarWrap}
          onClick={() => onViewFullProfile()}
          aria-label={`View ${displayName}'s full profile`}
        >
          <Avatar
            src={user.avatar_url}
            alt={displayName}
            seed={user.user_id}
            size={80}
          />
          <span
            className={`${styles.statusDot} ${styles[dotClass] ?? ""}`}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.nameBlock}>
          <div className={styles.nameRow}>
            <span className={styles.displayName}>{displayName}</span>
            <Tooltip label="Add Note (only visible to you)">
              <button
                type="button"
                className={styles.noteBtn}
                onClick={() => onViewFullProfile({ focusNote: true })}
                aria-label="Add Note (only visible to you)"
              >
                <AddNoteIcon width={16} height={16} />
              </button>
            </Tooltip>
          </div>
          <div className={styles.username}>
            {user.username}
            {pronouns ? ` • ${pronouns}` : ""}
          </div>
        </div>

        {isIncomingPending && (
          <section className={styles.requestCard}>
            <p className={styles.requestText}>
              <strong>{displayName}</strong> sent you a friend request.
            </p>
            <div className={styles.requestActions}>
              <button
                type="button"
                className={styles.requestAccept}
                disabled={busy}
                onClick={() => void addFriend()}
              >
                Accept
              </button>
              <button
                type="button"
                className={styles.requestIgnore}
                disabled={busy}
                onClick={() => void ignoreRequest()}
              >
                Ignore
              </button>
            </div>
          </section>
        )}

        {user.bio && <p className={styles.bio}>{user.bio}</p>}

        {blockedForUi && <div className={styles.blockedNotice}>You blocked them</div>}

        <section className={styles.card}>
          <h3 className={styles.cardHead}>Member Since</h3>
          <div className={styles.cardValue}>
            {formatMemberSince(user.account_created_at)}
          </div>
        </section>

        <button
          type="button"
          className={styles.mutualRow}
          onClick={() => onViewFullProfile()}
        >
          <span>Mutual Servers — {mutualServerCount}</span>
          <ChevronRightIcon
            className={styles.mutualRowChevron}
            width={20}
            height={20}
          />
        </button>

        <button
          type="button"
          className={styles.mutualRow}
          onClick={() => onViewFullProfile()}
        >
          <span>Mutual Friends — {mutualFriendCount}</span>
          <ChevronRightIcon
            className={styles.mutualRowChevron}
            width={20}
            height={20}
          />
        </button>
      </div>

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.fullProfileBtn}
          onClick={() => onViewFullProfile()}
        >
          View Full Profile
        </button>
      </div>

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
                  // Invite-to-guild from a DM isn't wired on the backend yet;
                  // the submenu lists the user's guilds so the shape matches.
                  onClick: () => setMoreMenu(null),
                })),
              },
              // Block / ignore toggles — blocked → Unblock; ignored → Unignore +
              // Block; neither → Ignore + Block. Matches the member / message menus.
              ...(isUserBlocked
                ? [
                    {
                      label: "Unblock",
                      separator: true,
                      onClick: () => {
                        setMoreMenu(null);
                        void unblockUser();
                      },
                    },
                  ]
                : [
                    {
                      label: isUserIgnored ? "Unignore" : "Ignore",
                      separator: true,
                      onClick: () => {
                        if (isUserIgnored) {
                          setMoreMenu(null);
                          void unignoreUser();
                        } else {
                          setDialogMode("ignore");
                        }
                      },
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
      </div>

      {showGate && (
        <div className={styles.blockedGate}>
          <div className={styles.blockedAvatarWrap}>
            <Avatar src={user.avatar_url} alt={displayName} seed={user.user_id} size={80} />
            <span className={styles.blockedBadge} aria-hidden="true">
              <BlockIcon width={18} height={18} />
            </span>
          </div>
          <h2 className={styles.blockedGateTitle}>Show Profile?</h2>
          <p className={styles.blockedGateText}>
            You blocked <strong>{displayName}</strong>, so just making sure. They won&apos;t be
            notified, and will still be blocked
          </p>
          <button
            type="button"
            className={styles.blockedGateBtn}
            onClick={() => setRevealed(true)}
          >
            Yes, show profile
          </button>
        </div>
      )}
    </aside>
  );
}
