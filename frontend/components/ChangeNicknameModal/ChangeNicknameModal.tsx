"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, MEMBER_ENDPOINTS } from "@/api/endpoints";
import { invalidateFriendNicknames } from "@/lib/useFriendNicknames";
import { CloseIcon } from "@/components/icons";
import styles from "./ChangeNicknameModal.module.css";

interface Props {
  guildId: number;
  userId: number;
  /** Current server nickname — seeds the input. Pass undefined when the member
   *  has no nickname set (modal opens empty, save writes a fresh nickname). */
  currentNickname?: string;
  onClose: () => void;
}

/**
 * "Change Nickname" modal — sets a guild member's server-wide nickname via
 * `PATCH /guilds/{id}/members/{userId}`. Mirrors Discord's dialog including the
 * "visible to everyone on this server" warning. Saving an empty value clears
 * the nickname (member reverts to their display name). The caller gates this
 * modal behind the `manage_nicknames` (others) / `change_nickname` (self)
 * permission, matching the backend's checks.
 */
export default function ChangeNicknameModal({
  guildId,
  userId,
  currentNickname,
  onClose,
}: Props) {
  const { mutate } = useSWRConfig();
  const [value, setValue] = useState(currentNickname ?? "");
  const [dirty, setDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!dirty) setValue(currentNickname ?? "");
  }, [currentNickname, dirty]);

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

  async function handleSave() {
    if (submitting) return;
    setSubmitting(true);
    try {
      // Empty string clears the nickname; backend accepts null to reset.
      const next = value.trim();
      await mutationFetcher(MEMBER_ENDPOINTS.update(guildId, userId), {
        method: "PATCH",
        body: { nickname: next.length > 0 ? next : null },
      });
      await Promise.all([
        mutate(GUILD_ENDPOINTS.members(guildId)),
        mutate(MEMBER_ENDPOINTS.detail(guildId, userId)),
      ]);
      // The server nickname also feeds the DM header's "AKA" label (the PATCH
      // links this guild as the source server), so refresh the nickname caches.
      invalidateFriendNicknames(userId);
      onClose();
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={handleClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h1 className={styles.title}>Change Nickname</h1>
          <button className={styles.close} aria-label="Close" onClick={handleClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>

        <div className={styles.body}>
          <div className={styles.warning}>
            Nicknames are visible to everyone on this server. Do not change them
            unless you are enforcing a naming system or clearing a bad nickname.
          </div>

          <label className={styles.sectionLabel} htmlFor="server-nickname">
            Nickname
          </label>
          <input
            id="server-nickname"
            className={styles.input}
            value={value}
            placeholder={currentNickname}
            maxLength={32}
            autoFocus
            onChange={(e) => {
                setDirty(true);
                setValue(e.target.value);
              }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSave();
            }}
          />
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
