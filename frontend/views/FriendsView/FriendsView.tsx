"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import {
  DM_CHANNEL_ENDPOINTS,
  RELATIONSHIP_ENDPOINTS,
  USER_ENDPOINTS,
} from "@/api/endpoints";
import {
  ChatIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  DiscoverIcon,
  DotsVerticalIcon,
  FriendsIcon,
  NewGroupDmIcon,
  SearchIcon,
} from "@/components/icons";
import ActiveNowPanel from "@/components/ActiveNowPanel/ActiveNowPanel";
import Avatar from "@/components/common/Avatar/Avatar";
import Tooltip from "@/components/common/Tooltip";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import MemberContextMenu from "@/components/MemberContextMenu";
import GroupDMCreateModal from "@/components/GroupDMCreateModal";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { useFriendNicknames, resolveDmName } from "@/lib/useFriendNicknames";
import {
  getLastFriendsTab,
  setLastFriendsTab,
  type FriendsTab as Tab,
} from "@/lib/lastFriendsTab";
import UserProfileModal, { type UserSummary } from "./UserProfileModal";
import styles from "./FriendsView.module.css";

interface Relationship {
  user_id1: number;
  user_id2: number;
  status: string;
  action_user_id: number;
  updated_at: string;
  is_friend_of_friend: boolean;
  shares_server: boolean;
}

/** Subset of /api/users/@me/settings used by the Pending tab. */
interface UserSettingsData {
  preferences: Record<string, unknown>;
}

interface FriendRequestSettings {
  everyone: boolean;
  friend_of_friends: boolean;
  server_members: boolean;
}

const DEFAULT_FRIEND_REQ_SETTINGS: FriendRequestSettings = {
  everyone: true,
  friend_of_friends: true,
  server_members: true,
};

function parseFriendRequestSettings(preferences: Record<string, unknown> | undefined): FriendRequestSettings {
  const cs = (preferences?.content_social ?? {}) as Record<string, unknown>;
  const fr = (cs.friend_requests ?? {}) as Record<string, unknown>;
  return {
    everyone:          typeof fr.everyone          === "boolean" ? fr.everyone          : DEFAULT_FRIEND_REQ_SETTINGS.everyone,
    friend_of_friends: typeof fr.friend_of_friends === "boolean" ? fr.friend_of_friends : DEFAULT_FRIEND_REQ_SETTINGS.friend_of_friends,
    server_members:    typeof fr.server_members    === "boolean" ? fr.server_members    : DEFAULT_FRIEND_REQ_SETTINGS.server_members,
  };
}

interface User extends UserSummary {
  status?: string;
}

interface AddFriendResult {
  kind: "success" | "error";
  message: React.ReactNode;
}

type OpenProfileTarget = {
  user: UserSummary;
  pendingDirection: "sent" | "incoming" | null;
};

export default function FriendsView() {
  const { userId: currentUserId } = useCurrentUser();
  const searchParams = useSearchParams();
  // A ?tab=pending deep-link (Inbox's "View Friend Requests") wins; otherwise
  // restore the last opened tab so returning to Friends — including after
  // closing the active DM — lands on where the user left off (defaults to
  // "Online", Discord's default).
  const initialTab: Tab =
    searchParams.get("tab") === "pending" ? "pending" : getLastFriendsTab();
  const [tab, setTab] = useState<Tab>(initialTab);
  // Persist every tab switch so the next visit restores it.
  useEffect(() => {
    setLastFriendsTab(tab);
  }, [tab]);
  // Keep tab in sync with URL changes while the component stays mounted.
  // A deep-link to ?tab=pending (e.g. from the Inbox "View Friend Requests"
  // button) must still work even if FriendsView is already mounted from a
  // prior navigation.
  useEffect(() => {
    const urlTab = searchParams.get("tab");
    if (urlTab === "pending") {
      setTab("pending");
    }
  }, [searchParams]);
  const [username, setUsername] = useState("");
  const [result, setResult] = useState<AddFriendResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorModalMessage, setErrorModalMessage] = useState<string | null>(null);
  const [openUser, setOpenUser] = useState<OpenProfileTarget | null>(null);
  const [groupDmOpen, setGroupDmOpen] = useState(false);

  const { data: rels } = useSWR<Relationship[]>(RELATIONSHIP_ENDPOINTS.list, fetcher);
  const { data: userSettings } = useSWR<UserSettingsData>(USER_ENDPOINTS.settings, fetcher);
  const friendReqSettings = useMemo(
    () => parseFriendRequestSettings(userSettings?.preferences),
    [userSettings],
  );

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = username.trim().toLowerCase();
    if (!trimmed || submitting) return;
    if (!/^[a-z0-9._]{2,32}$/.test(trimmed)) {
      setResult({
        kind: "error",
        message: "Hm, didn't work. Double check that the username is correct.",
      });
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.addByUsername, {
        method: "POST",
        body: { username: trimmed },
      });
      setResult({
        kind: "success",
        message: (
          <>
            Success! Your friend request to <strong>{trimmed}</strong> was sent.
          </>
        ),
      });
      setUsername("");
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch (err) {
      const detail =
        (err as { detail?: string } | undefined)?.detail ??
        "Hm, didn't work. Double check that the username is correct.";
      setResult({ kind: "error", message: detail });
      setErrorModalMessage(detail);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.wrapper}>
      {/* ── Top bar ── */}
      <header className={styles.topBar}>
        <FriendsIcon className={styles.tbIcon} width={24} height={24} />
        <span className={styles.tbTitle}>Friends</span>
        <span className={styles.tbDot} aria-hidden="true" />

        <nav className={styles.tabs}>
          <button
            className={`${styles.tab} ${tab === "online" ? styles.tabActive : ""}`}
            onClick={() => setTab("online")}
          >
            Online
          </button>
          <button
            className={`${styles.tab} ${tab === "all" ? styles.tabActive : ""}`}
            onClick={() => setTab("all")}
          >
            All
          </button>
          <button
            className={`${styles.tab} ${tab === "pending" ? styles.tabActive : ""}`}
            onClick={() => setTab("pending")}
          >
            Pending
          </button>
          <button
            className={`${styles.addFriendTab} ${tab === "addFriend" ? styles.addFriendTabActive : ""}`}
            onClick={() => setTab("addFriend")}
          >
            Add Friend
          </button>
        </nav>

        <div className={styles.tbRight}>
          <Tooltip label="New Group DM" position="bottom">
            <button
              type="button"
              className={styles.tbAction}
              aria-label="New Group DM"
              onClick={() => setGroupDmOpen(true)}
            >
              <NewGroupDmIcon width={24} height={24} />
            </button>
          </Tooltip>
        </div>
      </header>

      {/* ── Body ── */}
      <div className={styles.body}>
        <main className={styles.main}>
          {tab === "addFriend" && (
            <AddFriendContent
              username={username}
              setUsername={setUsername}
              onSubmit={handleSend}
              result={result}
              submitting={submitting}
            />
          )}
          {tab === "pending" && currentUserId !== undefined && (
            <PendingContent
              relationships={rels ?? []}
              currentUserId={currentUserId}
              friendReqSettings={friendReqSettings}
              onOpenProfile={(user, pendingDirection) =>
                setOpenUser({ user, pendingDirection })
              }
            />
          )}
          {(tab === "all" || tab === "online") && currentUserId !== undefined && (
            <AllContent
              relationships={rels ?? []}
              currentUserId={currentUserId}
              filter={tab === "online" ? "online" : "all"}
              onOpenProfile={(user) => setOpenUser({ user, pendingDirection: null })}
            />
          )}
        </main>

        <ActiveNowPanel />
      </div>

      {openUser && (
        <UserProfileModal
          user={openUser.user}
          pendingDirection={openUser.pendingDirection}
          onClose={() => setOpenUser(null)}
        />
      )}

      <ConfirmDialog
        open={errorModalMessage !== null}
        title="Friend request failed"
        body={errorModalMessage ?? ""}
        confirmLabel="Okay"
        hideCancel
        onConfirm={() => setErrorModalMessage(null)}
        onCancel={() => setErrorModalMessage(null)}
      />

      {groupDmOpen && <GroupDMCreateModal onClose={() => setGroupDmOpen(false)} />}
    </div>
  );
}

/* ── Add Friend content ─────────────────────────────────────────────────── */
interface AddFriendProps {
  username: string;
  setUsername: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  result: AddFriendResult | null;
  submitting: boolean;
}

function AddFriendContent({ username, setUsername, onSubmit, result, submitting }: AddFriendProps) {
  const isSuccess = result?.kind === "success";
  const isError = result?.kind === "error";
  const rowClassName = `${styles.inputRow} ${isSuccess ? styles.inputRowSuccess : ""} ${
    isError ? styles.inputRowError : ""
  }`;

  return (
    <>
      <div className={styles.addFriendBox}>
        <div className={styles.addFriendHeader}>
          <h2 className={styles.addFriendTitle}>Add Friend</h2>
          <p className={styles.addFriendSub}>You can add friends with their Discord username.</p>
        </div>

        <form className={rowClassName} onSubmit={onSubmit}>
          <input
            className={styles.friendInput}
            type="text"
            placeholder="Enter a username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={submitting}
          />
          <button
            type="submit"
            className={styles.sendBtn}
            disabled={!username.trim() || submitting}
          >
            Send Friend Request
          </button>

          <div className={styles.addFriendMascot} aria-hidden="true">
            <Image
              src="/images/friends/wumpus.svg"
              alt=""
              width={90}
              height={75}
              priority
            />
          </div>
        </form>
      </div>

      {result && (
        <p
          className={`${styles.feedback} ${
            isSuccess ? styles.feedbackSuccess : styles.feedbackError
          }`}
        >
          {result.message}
        </p>
      )}

      {/* Divider */}
      <div className={styles.otherSection}>
        <div className={styles.otherDivider} />
        <h3 className={styles.otherTitle}>Other Places to Make Friends</h3>
        <p className={styles.otherDesc}>
          Don&apos;t have a username on hand? Check out our list of public servers that includes
          everything from gaming to cooking, music, anime and more.
        </p>

        <button type="button" className={styles.discoverCard}>
          <div className={styles.discoverIconBox}>
            <DiscoverIcon width={24} height={24} color="white" />
          </div>
          <span className={styles.discoverCardLabel}>
            Explore Discoverable Servers
          </span>
          <div className={styles.discoverChevron}>
            <ChevronDownIcon width={20} height={20} />
          </div>
        </button>
      </div>
    </>
  );
}

/* ── Pending content ────────────────────────────────────────────────────── */
interface PendingProps {
  relationships: Relationship[];
  currentUserId: number;
  friendReqSettings: FriendRequestSettings;
  onOpenProfile: (u: UserSummary, direction: "sent" | "incoming") => void;
}

function PendingContent({ relationships, currentUserId, friendReqSettings, onOpenProfile }: PendingProps) {
  const [query, setQuery] = useState("");

  const { sentIds, incomingIds, allIds } = useMemo(() => {
    const sent: number[] = [];
    const incoming: number[] = [];
    for (const r of relationships) {
      if (r.status !== "pending") continue;
      const other = r.user_id1 === currentUserId ? r.user_id2 : r.user_id1;
      if (r.action_user_id === currentUserId) {
        sent.push(other);
        continue;
      }
      // Incoming request — honor Content & Social → Friend Requests toggles.
      const allowed =
        friendReqSettings.everyone ||
        (friendReqSettings.friend_of_friends && r.is_friend_of_friend) ||
        (friendReqSettings.server_members    && r.shares_server);
      if (allowed) incoming.push(other);
    }
    return { sentIds: sent, incomingIds: incoming, allIds: [...incoming, ...sent] };
  }, [relationships, currentUserId, friendReqSettings]);

  const { data: users } = useSWR<User[]>(
    allIds.length > 0 ? USER_ENDPOINTS.byIds(allIds) : null,
    fetcher,
  );

  const userById = useMemo(() => {
    const map = new Map<number, User>();
    for (const u of users ?? []) map.set(u.user_id, u);
    return map;
  }, [users]);

  return (
    <div className={styles.pendingWrap}>
      <div className={styles.searchRow}>
        <input
          className={styles.searchInput}
          type="text"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <SearchIcon className={styles.searchIcon} width={16} height={16} />
      </div>

      {incomingIds.length === 0 && sentIds.length === 0 ? (
        <div className={styles.emptyList}>There are no pending friend requests. Here&apos;s Wumpus for now.</div>
      ) : (
        <>
          {incomingIds.length > 0 && (
            <PendingSection
              label="Received"
              userIds={incomingIds}
              userById={userById}
              query={query}
              direction="incoming"
              onOpenProfile={onOpenProfile}
            />
          )}
          {sentIds.length > 0 && (
            <PendingSection
              label="Sent"
              userIds={sentIds}
              userById={userById}
              query={query}
              direction="sent"
              onOpenProfile={onOpenProfile}
            />
          )}
        </>
      )}
    </div>
  );
}

interface PendingSectionProps {
  label: string;
  userIds: number[];
  userById: Map<number, User>;
  query: string;
  direction: "sent" | "incoming";
  onOpenProfile: (u: UserSummary, direction: "sent" | "incoming") => void;
}

function PendingSection({ label, userIds, userById, query, direction, onOpenProfile }: PendingSectionProps) {
  return (
    <>
      <div className={styles.sectionHeading}>
        {label} — {userIds.length}
      </div>
      <ul className={styles.pendingList}>
        {userIds.map((id) => {
          const user = userById.get(id);
          if (!user) return null;
          return (
            <PendingRow
              key={id}
              user={user}
              query={query}
              direction={direction}
              onOpenProfile={onOpenProfile}
            />
          );
        })}
      </ul>
    </>
  );
}

interface PendingRowProps {
  user: User;
  query: string;
  direction: "sent" | "incoming";
  onOpenProfile: (u: UserSummary, direction: "sent" | "incoming") => void;
}

function PendingRow({ user, query, direction, onOpenProfile }: PendingRowProps) {
  const { nicknames } = useFriendNicknames();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const userId = user.user_id;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const nick = nicknames.get(userId);
    return (
      user.username.toLowerCase().includes(q) ||
      (user.display_name?.toLowerCase().includes(q) ?? false) ||
      (nick?.toLowerCase().includes(q) ?? false)
    );
  }, [user, query, nicknames, userId]);

  if (!matches) return null;

  const displayName = resolveDmName(user, nicknames, user.username);

  async function handleCancel(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.remove(userId), { method: "DELETE" });
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch {
      // best-effort — SWR revalidate will reconcile
    }
  }

  function handleAcceptClick(e: React.MouseEvent) {
    e.stopPropagation();
    setConfirmOpen(true);
  }

  async function handleAcceptConfirm() {
    setConfirmOpen(false);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.add(userId), { method: "PUT" });
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch {
      // best-effort — SWR revalidate will reconcile
    }
  }

  return (
    <li
      className={styles.pendingRow}
      onClick={() => onOpenProfile(user, direction)}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        // Only open profile when the row itself has focus — Enter/Space on a
        // nested Accept/Ignore button must not bubble up and trigger this too.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenProfile(user, direction);
        }
      }}
    >
      <Avatar src={user.avatar_url} alt={displayName} size={32} seed={user.user_id} />
      <div className={styles.pendingMeta}>
        <div className={styles.pendingName}>
          {displayName}
        </div>
        <div className={styles.pendingSub}>{user.username}</div>
      </div>
      <div className={styles.pendingActions}>
        {direction === "incoming" && (
          <>
            <Tooltip label="Accept">
              <button
                type="button"
                className={styles.acceptBtn}
                onClick={handleAcceptClick}
                aria-label="Accept friend request"
              >
                <CheckIcon width={20} height={20} />
              </button>
            </Tooltip>
            <ConfirmDialog
              open={confirmOpen}
              title="Accept friend request?"
              body="This may be someone you don't know. You don't share any mutual friends or small mutual servers with them."
              cancelLabel="Cancel"
              confirmLabel="Accept"
              intent="primary"
              onConfirm={handleAcceptConfirm}
              onCancel={() => setConfirmOpen(false)}
            />
          </>
        )}
        <Tooltip label={direction === "sent" ? "Cancel" : "Ignore"}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={handleCancel}
            aria-label={direction === "sent" ? "Cancel friend request" : "Ignore friend request"}
          >
            <CloseIcon width={20} height={20} />
          </button>
        </Tooltip>
      </div>
      {menu && (
        <MemberContextMenu
          userId={userId}
          name={displayName}
          username={user.username}
          displayName={user.display_name}
          isSelf={false}
          variant="friend"
          hideAddFriendNickname
          isPending
          avatarUrl={user.avatar_url}
          status={user.status}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
        />
      )}
    </li>
  );
}

/* ── All (accepted friends) content ──────────────────────────────────────── */
/** Maps a backend presence string → user-facing label + CSS class token. */
const STATUS_META: Record<string, { label: string; dotClass: string }> = {
  online: { label: "Online", dotClass: "dotOnline" },
  idle: { label: "Idle", dotClass: "dotIdle" },
  dnd: { label: "Do Not Disturb", dotClass: "dotDnd" },
  invisible: { label: "Offline", dotClass: "dotOffline" }, // invisible → offline-to-others
  offline: { label: "Offline", dotClass: "dotOffline" },
};
function statusMeta(s?: string) {
  return STATUS_META[s ?? "offline"] ?? STATUS_META.offline;
}

interface AllProps {
  relationships: Relationship[];
  currentUserId: number;
  /** "all" shows every accepted friend; "online" filters to non-offline only. */
  filter: "all" | "online";
  onOpenProfile: (u: UserSummary) => void;
}

function AllContent({
  relationships,
  currentUserId,
  filter,
  onOpenProfile,
}: AllProps) {
  const router = useRouter();
  // Private friend nicknames overlay each friend's name on the Friends list,
  // matching the DM surfaces (Discord shows the nickname everywhere it shows
  // the friend).
  const { nicknames } = useFriendNicknames();
  const [query, setQuery] = useState("");
  const [friendMenu, setFriendMenu] = useState<{
    user: User;
    x: number;
    y: number;
  } | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState<User | null>(null);
  const [removing, setRemoving] = useState(false);

  const friendIds = useMemo(() => {
    const ids: number[] = [];
    for (const r of relationships) {
      if (r.status !== "accepted") continue;
      const other = r.user_id1 === currentUserId ? r.user_id2 : r.user_id1;
      ids.push(other);
    }
    return ids;
  }, [relationships, currentUserId]);

  const { data: users } = useSWR<User[]>(
    friendIds.length > 0 ? USER_ENDPOINTS.byIds(friendIds) : null,
    fetcher,
  );

  // `byIds` sorts the ids for cache stability, so the response is in user_id
  // order. Reorder it to match `friendIds`, which preserves the relationships
  // list order (most-recently-updated first — newly-accepted friends bubble
  // to the top).
  const orderedUsers = useMemo(() => {
    if (!users) return [];
    const byId = new Map(users.map((u) => [u.user_id, u]));
    return friendIds
      .map((id) => byId.get(id))
      .filter((u): u is User => u !== undefined);
  }, [users, friendIds]);

  const visibleUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orderedUsers.filter((u) => {
      if (filter === "online") {
        // Show anyone with a real presence — "invisible" appears as offline.
        const s = u.status ?? "offline";
        if (s === "offline" || s === "invisible") return false;
      }
      if (!q) return true;
      const nick = nicknames.get(u.user_id);
      return (
        u.username.toLowerCase().includes(q) ||
        (u.display_name?.toLowerCase().includes(q) ?? false) ||
        (nick?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [orderedUsers, query, filter, nicknames]);

  async function openDmWith(user: User) {
    let ch: { channel_id: number };
    try {
      ch = await mutationFetcher<{ channel_id: number }>(
        DM_CHANNEL_ENDPOINTS.create,
        { method: "POST", body: { recipient_id: user.user_id } },
      );
    } catch {
      // Channel creation itself failed — UserProfileModal opening is the
      // fallback. Don't navigate.
      return;
    }
    // Best-effort cache pre-warm so DMChatView's first render reads the
    // freshly-included channel from SWR's cache, avoiding a flash of
    // "Conversation not found." Wrapped in its own try/catch so a transient
    // revalidation error doesn't strand the user on the Friends page —
    // the channel already exists server-side, navigation must still happen.
    try {
      await mutate(DM_CHANNEL_ENDPOINTS.list);
    } catch {
      // Swallow — navigation must proceed regardless.
    }
    router.push(`/channels/@me/${ch.channel_id}`);
  }

  async function confirmRemoveFriend() {
    const target = removeConfirm;
    if (!target || removing) return;
    setRemoving(true);
    try {
      await mutationFetcher(RELATIONSHIP_ENDPOINTS.remove(target.user_id), {
        method: "DELETE",
      });
      void mutate(RELATIONSHIP_ENDPOINTS.list);
    } catch {
      // Best-effort — SWR revalidation reconciles.
    } finally {
      setRemoving(false);
      setRemoveConfirm(null);
    }
  }

  if (friendIds.length === 0) {
    return (
      <div className={styles.emptyList}>
        No friends yet. Add one above!
      </div>
    );
  }

  const heading =
    filter === "online"
      ? `Online — ${visibleUsers.length}`
      : `All friends — ${friendIds.length}`;

  return (
    <div className={styles.pendingWrap}>
      <div className={styles.searchRow}>
        <input
          className={styles.searchInput}
          type="text"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <SearchIcon className={styles.searchIcon} width={16} height={16} />
      </div>

      <div className={styles.sectionHeading}>{heading}</div>
      <ul className={styles.allList}>
        {visibleUsers.map((user) => {
          const displayName = resolveDmName(user, nicknames, user.username);
          const meta = statusMeta(user.status);
          return (
            <li
              key={user.user_id}
              className={styles.allRow}
              onClick={() => openDmWith(user)}
              onContextMenu={(e) => {
                e.preventDefault();
                setFriendMenu({ user, x: e.clientX, y: e.clientY });
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                // Only open the DM when the row itself has focus — Enter/Space
                // on the nested Message or More button must not bubble up and
                // trigger this too (would open the DM behind the context menu).
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openDmWith(user);
                }
              }}
            >
              <div className={styles.allAvatarWrap}>
                <Avatar src={user.avatar_url} alt={displayName} size={32} seed={user.user_id} />
                <span
                  className={`${styles.statusDot} ${styles[meta.dotClass]}`}
                  aria-hidden="true"
                />
              </div>
              <div className={styles.allMeta}>
                <div className={styles.allName}>
                  {displayName}
                  <span className={styles.allUsername}>{user.username}</span>
                </div>
                <div className={styles.allSub}>{meta.label}</div>
              </div>
              <div className={styles.allActions} onClick={(e) => e.stopPropagation()}>
                <Tooltip label="Message">
                  <button
                    type="button"
                    className={styles.allActionBtn}
                    aria-label={`Message ${displayName}`}
                    onClick={() => openDmWith(user)}
                  >
                    <ChatIcon width={20} height={20} />
                  </button>
                </Tooltip>
                <Tooltip label="More">
                  <button
                    type="button"
                    className={styles.allActionBtn}
                    aria-label="More"
                    onClick={(e) => {
                      const rect = (
                        e.currentTarget as HTMLButtonElement
                      ).getBoundingClientRect();
                      // Anchor below the button, aligned to its right edge.
                      setFriendMenu({
                        user,
                        x: rect.right,
                        y: rect.bottom + 4,
                      });
                    }}
                  >
                    <DotsVerticalIcon width={20} height={20} />
                  </button>
                </Tooltip>
              </div>
            </li>
          );
        })}
      </ul>

      {friendMenu && (
        <MemberContextMenu
          userId={friendMenu.user.user_id}
          name={resolveDmName(friendMenu.user, nicknames, friendMenu.user.username)}
          username={friendMenu.user.username}
          displayName={friendMenu.user.display_name}
          isSelf={false}
          variant="friend"
          avatarUrl={friendMenu.user.avatar_url}
          status={friendMenu.user.status}
          x={friendMenu.x}
          y={friendMenu.y}
          onClose={() => setFriendMenu(null)}
          onRemoveFriendOverride={() => setRemoveConfirm(friendMenu.user)}
        />
      )}

      <ConfirmDialog
        open={removeConfirm !== null}
        title={`Remove '${removeConfirm?.display_name ?? removeConfirm?.username ?? ""}'`}
        body={
          <>
            Are you sure you want to permanently remove{" "}
            <strong>
              {removeConfirm?.display_name ?? removeConfirm?.username ?? "this user"}
            </strong>{" "}
            from your friends?
          </>
        }
        confirmLabel="Remove Friend"
        cancelLabel="Cancel"
        intent="danger"
        onConfirm={confirmRemoveFriend}
        onCancel={() => setRemoveConfirm(null)}
      />
    </div>
  );
}
