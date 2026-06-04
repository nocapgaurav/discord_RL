"use client";

import React, { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { RELATIONSHIP_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import { invalidateFriendNicknames } from "@/lib/useFriendNicknames";
import { CloseIcon } from "@/components/icons";
import styles from "./AddFriendNicknameModal.module.css";

interface Props {
  /** Target user id (whose private nickname is being edited). */
  userId: number;
  /** Fallback name used only until the target user's real identity loads. The
   *  placeholder always resolves to the user's plain display/user name (fetched
   *  by `userId`) — never a server nickname the caller might have passed. */
  defaultName: string;
  onClose: () => void;
}

interface NicknameResponse {
  nickname: string | null;
}

/** Minimal user shape for resolving the plain placeholder name. */
interface TargetUser {
  display_name: string | null;
  username: string | null;
}

/**
 * "Add Friend Nickname" modal — sets the current user's private nickname for
 * another user (visible only to the author in their DMs). Mirrors Discord's
 * dialog: a single text field seeded from `GET /users/@me/nicknames/{id}`,
 * a "Reset Friend Nickname" link (DELETE), and Cancel / Save.
 */
export default function AddFriendNicknameModal({
  userId,
  defaultName,
  onClose,
}: Props) {
  const key = RELATIONSHIP_ENDPOINTS.nickname(userId);
  const { data } = useSWR<NicknameResponse>(key, fetcher);
  // The placeholder is the target's PLAIN name (display name → username), never a
  // server nickname — fetched by id so it's correct regardless of what the caller
  // passed as `defaultName` (which may itself be a server nickname).
  const { data: user } = useSWR<TargetUser>(USER_ENDPOINTS.byId(userId), fetcher);
  const placeholderName = user?.display_name ?? user?.username ?? defaultName;

  const [value, setValue] = useState("");
  const [isPristine, setIsPristine] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // "Change Friend's Nickname" once one is set; "Add Friend's Nickname" otherwise.
  const hasNickname = (data?.nickname ?? "").length > 0;
  const heading = hasNickname ? "Change Friend's Nickname" : "Add Friend's Nickname";

  // Seed the field from the FRIEND nickname only (never the server nickname).
  // Guard behind isPristine so a late SWR fetch or revalidation never clobbers
  // text the user has already started typing.
  useEffect(() => {
    if (isPristine && data) setValue(data.nickname ?? "");
  }, [data, isPristine]);

  const handleClose = useCallback(() => {
    if (!submitting) onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleClose]);

  const trimmed = value.trim();

  async function handleSave() {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (trimmed.length === 0) {
        // Empty box on Save clears the nickname (DELETE) — this is what the
        // "Reset Friend Nickname" link sets up: it empties the box, then Save
        // commits the removal. No-op-safe when nothing was set.
        await mutationFetcher(key, { method: "DELETE" });
      } else {
        await mutationFetcher(key, { method: "PUT", body: { nickname: trimmed.slice(0, 32) } });
      }
      invalidateFriendNicknames(userId);
      onClose();
    } catch {
      setSubmitting(false);
    }
  }

  // "Reset Friend Nickname" only clears the textbox locally — no network call.
  // The removal is committed when the user clicks Save (empty box → DELETE).
  // Mark dirty so a concurrent SWR revalidation doesn't re-fill the box.
  function handleReset() {
    if (submitting) return;
    setIsPristine(false);
    setValue("");
  }

  return (
    <div className={styles.overlay} onMouseDown={handleClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h1 className={styles.title}>{heading}</h1>
          <button className={styles.close} aria-label="Close" onClick={handleClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>

        <div className={styles.body}>
          <p className={styles.desc}>
            Find a friend faster with a personal nickname. It will only be
            visible to you in your direct messages.
          </p>

          <label className={styles.sectionLabel} htmlFor="friend-nickname">
            Friend Nickname
          </label>
          <input
            id="friend-nickname"
            className={styles.input}
            value={value}
            placeholder={placeholderName}
            maxLength={32}
            autoFocus
            onChange={(e) => {
              setIsPristine(false);
              setValue(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSave();
            }}
          />

          <button type="button" className={styles.resetLink} onClick={handleReset}>
            Reset Friend Nickname
          </button>
        </div>

        <div className={styles.footer}>
          <button className={styles.cancel} onClick={handleClose} disabled={submitting}>
            Cancel
          </button>
          <button className={styles.save} onClick={handleSave} disabled={submitting}>
            {submitting ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
