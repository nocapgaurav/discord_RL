"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Image from "next/image";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS, QUICK_SWITCHER_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar/Avatar";
import GroupAvatar from "@/components/common/GroupAvatar";
import { CloseIcon, EditIcon, GroupPlaceholderIcon } from "@/components/icons";
import { useFriends, type FriendRow } from "@/lib/useFriends";
import ChangeIconModal from "./ChangeIconModal";
import ChooseGifModal from "./ChooseGifModal";
import EditImageModal from "./EditImageModal";
import AddFriendToDmModal from "./AddFriendToDmModal";
import styles from "./GroupDMCreateModal.module.css";

/** A `user` result from the unified search — only the fields we render. */
interface UserSearchResult {
  type: string;
  user_id: number | null;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

interface Props {
  /** If passed (e.g. when opened from a 1:1 DM), pre-selects that user. */
  initialMemberId?: number;
  /** Modal heading — varies by entry point (e.g. "New Message" from the DM rail +). */
  title?: string;
  /** Submit button label — varies by entry point (e.g. "Create Message"). */
  submitLabel?: string;
  onClose: () => void;
}

const MAX_RECIPIENTS = 9; // me + 9 = 10-person group cap

export default function GroupDMCreateModal({
  initialMemberId,
  title = "Create New Group DM",
  submitLabel = "Create Group Message",
  onClose,
}: Props) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<number[]>(() =>
    initialMemberId !== undefined ? [initialMemberId] : [],
  );
  const [query, setQuery] = useState("");
  const [groupName, setGroupName] = useState("");
  const [iconAsset, setIconAsset] = useState<string | null>(null);
  const [iconIsVideo, setIconIsVideo] = useState(false);
  const [iconTransform, setIconTransform] = useState({ tx: 0, ty: 0, zoom: 1, rotation: 0 });
  const [changeIconOpen, setChangeIconOpen] = useState(false);
  const [chooseGifOpen, setChooseGifOpen] = useState(false);
  const [editImage, setEditImage] = useState<{ src: string; isVideo: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Accepted friends, hydrated to user rows (shared friend-picker hook).
  const { friends: users } = useFriends();

  const usersByID = useMemo(() => {
    const map = new Map<number, FriendRow>();
    for (const u of users ?? []) map.set(u.user_id, u);
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const all = users ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (u) =>
        (u.display_name ?? "").toLowerCase().includes(q) ||
        (u.username ?? "").toLowerCase().includes(q),
    );
  }, [users, query]);

  // Non-friend users matching the search — group DMs can only include accepted
  // friends, so these can't be selected; clicking one opens the "Add Friends to
  // DM" gate (send-friend-request). Only queried while the user is searching.
  const trimmedQuery = query.trim();
  const { data: searchResp } = useSWR<{ results: UserSearchResult[] }>(
    trimmedQuery.length > 0
      ? QUICK_SWITCHER_ENDPOINTS.search(trimmedQuery, "user", [])
      : null,
    fetcher,
  );
  const nonFriendResults = useMemo(() => {
    if (trimmedQuery.length === 0) return [];
    const friendIds = new Set((users ?? []).map((u) => u.user_id));
    return (searchResp?.results ?? []).filter(
      (r) => r.type === "user" && r.user_id != null && !friendIds.has(r.user_id),
    );
  }, [searchResp, users, trimmedQuery]);

  // The non-friend the user tapped — drives the "Add Friends to DM" gate modal.
  const [addFriendTarget, setAddFriendTarget] = useState<string | null>(null);

  const remaining = Math.max(0, MAX_RECIPIENTS - selectedIds.length);
  const autoName = useMemo(
    () =>
      selectedIds
        .map((id) => {
          const u = usersByID.get(id);
          return u ? u.display_name ?? u.username : "";
        })
        .filter(Boolean)
        .join(", "),
    [selectedIds, usersByID],
  );

  // First two selected friends form the diagonal facepile shown in the icon
  // bubble when no custom icon has been picked.
  const facepileParticipants = useMemo(
    () =>
      selectedIds.slice(0, 2).map((id) => {
        const u = usersByID.get(id);
        return {
          userId: id,
          avatarUrl: u?.avatar_url ?? null,
          displayName: u?.display_name ?? u?.username ?? null,
        };
      }),
    [selectedIds, usersByID],
  );

  const toggle = useCallback((id: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_RECIPIENTS) return prev;
      return [...prev, id];
    });
  }, []);

  const removePill = useCallback((id: number) => {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submitting || selectedIds.length === 0) return;
    setSubmitting(true);
    try {
      // 1:1 path uses the documented `recipient_id` shape. Multi-recipient
      // posts `recipient_ids` + `name` + `icon`. When the user leaves the
      // name blank, fall back to the comma-joined participant list.
      const typed = groupName.trim();
      const finalName = typed.length > 0 ? typed : autoName || null;

      // Static images already have the crop rasterized into the PNG data
      // URL by EditImageModal. For videos the editor returns the raw URL
      // (animation must be preserved), so we encode the user's transform
      // as a URL fragment — `GroupDMIcon` parses it at render time and
      // reproduces the editor's crop on the rendered avatar.
      const encodedIcon =
        iconAsset && iconIsVideo
          ? `${iconAsset}#tx=${iconTransform.tx}&ty=${iconTransform.ty}` +
            `&zoom=${iconTransform.zoom}&rotation=${iconTransform.rotation}`
          : iconAsset;
      const body: Record<string, unknown> =
        selectedIds.length === 1
          ? { recipient_id: selectedIds[0] }
          : {
              recipient_ids: selectedIds,
              name: finalName,
              icon: encodedIcon,
            };
      const created = await mutationFetcher<{ channel_id: number }>(
        DM_CHANNEL_ENDPOINTS.create,
        { method: "POST", body },
      );
      // Refresh the DM sidebar so the new group DM shows up immediately.
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      onClose();
      router.push(`/channels/@me/${created.channel_id}`);
    } finally {
      setSubmitting(false);
    }
  }, [
    submitting,
    selectedIds,
    groupName,
    autoName,
    iconAsset,
    iconIsVideo,
    iconTransform,
    router,
    onClose,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !changeIconOpen && !chooseGifOpen && !editImage) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, changeIconOpen, chooseGifOpen, editImage]);

  if (typeof document === "undefined") return null;

  return (
    <>
      {createPortal(
        <div
          className={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className={styles.modal}>
            <header className={styles.header}>
              <h2 className={styles.title}>{title}</h2>
              <button
                type="button"
                className={styles.closeBtn}
                aria-label="Close"
                onClick={onClose}
              >
                <CloseIcon width={20} height={20} />
              </button>
            </header>
            <p className={styles.subhead}>
              You can add <strong>{remaining}</strong> more friend
              {remaining === 1 ? "" : "s"}.
            </p>

            {/* Selected friends shown as pills + search input below. */}
            <div className={styles.pillsRow}>
              {selectedIds.map((id) => {
                const u = usersByID.get(id);
                if (!u) return null;
                const label = u.display_name ?? u.username;
                return (
                  <span key={id} className={styles.pill}>
                    {label}
                    <button
                      type="button"
                      className={styles.pillRemove}
                      aria-label={`Remove ${label}`}
                      onClick={() => removePill(id)}
                    >
                      <CloseIcon width={14} height={14} />
                    </button>
                  </span>
                );
              })}
              <input
                type="text"
                className={styles.searchInput}
                placeholder={selectedIds.length === 0 ? "Search for friends" : ""}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div className={styles.friendList}>
              {filtered.length === 0 && nonFriendResults.length === 0 ? (
                <div className={styles.empty}>No friends found.</div>
              ) : (
                filtered.map((u) => {
                  const checked = selectedIds.includes(u.user_id);
                  const disabled = !checked && remaining === 0;
                  return (
                    <button
                      key={u.user_id}
                      type="button"
                      className={`${styles.friendRow} ${
                        disabled ? styles.friendRowDisabled : ""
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
                      <span className={styles.friendName}>
                        {u.display_name ?? u.username}
                      </span>
                      <span className={styles.friendHandle}>{u.username}</span>
                      <span
                        className={`${styles.checkbox} ${
                          checked ? styles.checkboxOn : ""
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })
              )}
              {/* Non-friend matches — group DMs require friendship, so tapping
                  one opens the "Add Friends to DM" gate instead of selecting. */}
              {nonFriendResults.map((r) => (
                <button
                  key={`nf-${r.user_id}`}
                  type="button"
                  className={styles.friendRow}
                  onClick={() => setAddFriendTarget(r.username ?? "")}
                >
                  <Avatar
                    src={r.avatar_url}
                    alt={r.display_name ?? r.username ?? "User"}
                    seed={r.user_id ?? 0}
                    size={32}
                  />
                  <span className={styles.friendName}>
                    {r.display_name ?? r.username}
                  </span>
                  <span className={styles.friendHandle}>{r.username}</span>
                  <span className={styles.notFriendTag}>Not your friend</span>
                </button>
              ))}
            </div>

            <div className={styles.footer}>
              <div className={styles.groupNameRow}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Change Icon"
                  onClick={() => setChangeIconOpen(true)}
                >
                  {iconAsset ? (
                    iconIsVideo ? (
                      <span className={styles.iconVideoStage}>
                        <span className={styles.iconVideoScale}>
                          <video
                            className={styles.iconVideoMedia}
                            src={iconAsset}
                            autoPlay
                            loop
                            muted
                            playsInline
                            style={{
                              transform: `translate(${iconTransform.tx}px, ${iconTransform.ty}px) scale(${iconTransform.zoom}) rotate(${iconTransform.rotation}deg)`,
                            }}
                          />
                        </span>
                      </span>
                    ) : (
                      <Image
                        className={styles.iconImg}
                        src={iconAsset}
                        alt=""
                        width={48}
                        height={48}
                        unoptimized
                      />
                    )
                  ) : facepileParticipants.length > 0 ? (
                    <GroupAvatar participants={facepileParticipants} size={48} />
                  ) : (
                    <span className={styles.iconPlaceholder} aria-hidden="true">
                      <GroupPlaceholderIcon width={22} height={22} />
                    </span>
                  )}
                  <span className={styles.iconPencil} aria-hidden="true">
                    <EditIcon width={12} height={12} />
                  </span>
                </button>
                <div className={styles.groupNameField}>
                  <span className={styles.groupNameLabel}>
                    Group Name (optional)
                  </span>
                  <input
                    type="text"
                    className={styles.groupNameInput}
                    value={groupName}
                    maxLength={100}
                    placeholder={autoName}
                    onChange={(e) => setGroupName(e.target.value)}
                  />
                </div>
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={onClose}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={styles.submitBtn}
                  onClick={() => void handleSubmit()}
                  disabled={selectedIds.length === 0 || submitting}
                >
                  {submitLabel}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {changeIconOpen && (
        <ChangeIconModal
          onClose={() => setChangeIconOpen(false)}
          onPickImage={(dataUrl) => {
            setChangeIconOpen(false);
            setEditImage({ src: dataUrl, isVideo: false });
          }}
          onOpenGifPicker={() => {
            setChangeIconOpen(false);
            setChooseGifOpen(true);
          }}
        />
      )}
      {chooseGifOpen && (
        <ChooseGifModal
          onClose={() => setChooseGifOpen(false)}
          onPick={(asset, isVideo) => {
            setChooseGifOpen(false);
            setEditImage({ src: asset, isVideo });
          }}
        />
      )}
      {editImage && (
        <EditImageModal
          src={editImage.src}
          isVideo={editImage.isVideo}
          onClose={() => setEditImage(null)}
          onApply={({ src, isVideo, tx, ty, zoom, rotation }) => {
            setIconAsset(src);
            setIconIsVideo(isVideo);
            setIconTransform({ tx, ty, zoom, rotation });
            setEditImage(null);
          }}
        />
      )}
      {addFriendTarget !== null && (
        <AddFriendToDmModal
          username={addFriendTarget}
          onClose={() => setAddFriendTarget(null)}
        />
      )}
    </>
  );
}
