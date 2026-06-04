"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react"; // useEffect retained for Escape handler below.
import { createPortal } from "react-dom";
import { mutate } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar/Avatar";
import { CloseIcon } from "@/components/icons";
import { useFriends } from "@/lib/useFriends";
import base from "@/components/GroupDMCreateModal/GroupDMCreateModal.module.css";
import styles from "./GroupDMInviteModal.module.css";

interface Props {
  /** The group DM the friends are being added to. */
  channelId: number;
  /** Current recipient ids of the group (everyone except the current user) —
   *  used to exclude existing members from the pick-list and to compute the
   *  "You can add N more friends" cap. */
  existingMemberIds: number[];
  onClose: () => void;
}

const MAX_MEMBERS = 10; // me + 9 others

/** Random discord.gg-style invite code (client-side placeholder — group DMs
 *  have no real guild-scoped invite backend). */
function generateInviteCode(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export default function GroupDMInviteModal({
  channelId,
  existingMemberIds,
  onClose,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Friends who aren't already in the group (shared friend-picker hook).
  const { friends: users } = useFriends(existingMemberIds);

  const filtered = useMemo(() => {
    const all = users;
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (u) =>
        (u.display_name ?? "").toLowerCase().includes(q) ||
        (u.username ?? "").toLowerCase().includes(q),
    );
  }, [users, query]);

  // Cap: 10 total members (me + existing recipients) leaves this many seats.
  const remaining = Math.max(
    0,
    MAX_MEMBERS - (existingMemberIds.length + 1) - selectedIds.length,
  );

  const toggle = useCallback(
    (id: number) => {
      setSelectedIds((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        if (remaining === 0) return prev;
        return [...prev, id];
      });
    },
    [remaining],
  );

  // Selected friends, resolved to user objects so we can show their names as
  // removable tokens inside the search box. Order follows selection order.
  const selectedUsers = useMemo(
    () =>
      selectedIds
        .map((id) => users.find((u) => u.user_id === id))
        .filter((u): u is (typeof users)[number] => u != null),
    [selectedIds, users],
  );

  // Backspace on an empty query pops the last selected token (and, because the
  // row checkbox derives from `selectedIds`, unticks that friend in the list).
  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Backspace" && query === "" && selectedIds.length > 0) {
        e.preventDefault();
        setSelectedIds((prev) => prev.slice(0, -1));
      }
    },
    [query, selectedIds],
  );

  const handleAdd = useCallback(async () => {
    if (submitting || selectedIds.length === 0) return;
    setSubmitting(true);
    try {
      await Promise.all(
        selectedIds.map((id) =>
          mutationFetcher(DM_CHANNEL_ENDPOINTS.addRecipient(channelId, id), {
            method: "PUT",
          }),
        ),
      );
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      onClose();
    } catch (err) {
      console.error("Failed to add recipients to group DM", err);
      await mutate(DM_CHANNEL_ENDPOINTS.list);
    } finally {
      setSubmitting(false);
    }
  }, [submitting, selectedIds, channelId, onClose]);

  // NOTE: the invite-link feature below is a non-functional placeholder. Group
  // DMs have no guild and therefore no real invite backend. The existing
  // `/guilds/{guild_id}/invites` endpoint is guild-scoped and can't be used
  // here. The button is rendered disabled with a "Coming soon" label so the
  // UI doesn't mislead users into copying a fake `discord.gg/...` URL. The
  // `generateInviteCode` helper above is intentionally unreferenced — kept so
  // the wiring is one edit away once a DM-scoped invite endpoint lands.
  void generateInviteCode;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className={base.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Add Friends to Group DM"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`${base.modal} ${styles.modalWide}`}>
        <header className={base.header}>
          <h2 className={base.title}>Add Friends to Group DM</h2>
          <button
            type="button"
            className={base.closeBtn}
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon width={20} height={20} />
          </button>
        </header>
        <p className={base.subhead}>
          You can add <strong>{remaining}</strong> more friend
          {remaining === 1 ? "" : "s"}.
        </p>

        {/* Token input (selected friends as removable chips) + Add button. */}
        <div className={styles.searchRow}>
          <div className={styles.tokenInput}>
            {selectedUsers.map((u) => (
              <span key={u.user_id} className={styles.token}>
                <span className={styles.tokenLabel}>
                  {u.display_name ?? u.username}
                </span>
                <button
                  type="button"
                  className={styles.tokenRemove}
                  aria-label={`Remove ${u.display_name ?? u.username}`}
                  onClick={() => toggle(u.user_id)}
                >
                  <CloseIcon width={14} height={14} />
                </button>
              </span>
            ))}
            <input
              type="text"
              className={styles.tokenField}
              placeholder={selectedUsers.length === 0 ? "Search for friends" : ""}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
          </div>
          <button
            type="button"
            className={styles.addBtn}
            onClick={() => void handleAdd()}
            disabled={selectedIds.length === 0 || submitting}
          >
            Add
          </button>
        </div>

        <div className={base.friendList}>
          {filtered.length === 0 ? (
            <div className={base.empty}>No friends found.</div>
          ) : (
            filtered.map((u) => {
              const checked = selectedIds.includes(u.user_id);
              const disabled = !checked && remaining === 0;
              return (
                <button
                  key={u.user_id}
                  type="button"
                  className={`${base.friendRow} ${
                    disabled ? base.friendRowDisabled : ""
                  }`}
                  onClick={() => toggle(u.user_id)}
                  disabled={disabled}
                >
                  <Avatar
                    src={u.avatar_url}
                    alt={u.display_name ?? u.username}
                    seed={u.user_id}
                    size={32}
                  />
                  <span className={base.friendName}>
                    {u.display_name ?? u.username}
                  </span>
                  <span className={base.friendHandle}>{u.username}</span>
                  <span
                    className={`${base.checkbox} ${checked ? base.checkboxOn : ""}`}
                    aria-hidden="true"
                  />
                </button>
              );
            })
          )}
        </div>

        {/* Invite-link footer — placeholder UI. The Create button is rendered
            disabled until a DM-scoped invite backend exists; clicking it does
            nothing so users can't copy a fake `discord.gg/...` link. */}
        <div className={styles.inviteSection}>
          <p className={styles.inviteLabel}>Or, send an invite link to a friend!</p>
          <div className={styles.inviteRow}>
            <input
              type="text"
              className={styles.inviteInput}
              readOnly
              value=""
              placeholder="Invite links coming soon"
              disabled
            />
            <button
              type="button"
              className={styles.createBtn}
              disabled
              title="Group DM invite links aren't supported yet"
            >
              Coming soon
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
