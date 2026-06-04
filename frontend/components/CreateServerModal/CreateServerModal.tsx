"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import { Guild } from "@/lib/discord";
import { CloseIcon, PlusIcon, CameraIcon } from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import styles from "./CreateServerModal.module.css";

interface User {
  user_id: number;
  username: string;
  display_name: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Single-step "Customize Your Server" dialog. Opens from the "Add a Server"
 * button in the server rail; on Create it POSTs to `/api/guilds`, revalidates
 * the guild list, and navigates to the new server's first channel.
 */
export default function CreateServerModal({ isOpen, onClose }: Props) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { data: me } = useSWR<User>(isOpen ? USER_ENDPOINTS.me : null, fetcher);

  const [name, setName] = useState("");
  const [hasEditedName, setHasEditedName] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Seed the default name ("<display name>'s server") when the modal opens, but
  // never clobber a name the user has already started typing.
  useEffect(() => {
    if (isOpen && !hasEditedName) {
      const owner = me?.display_name ?? me?.username ?? "My";
      setName(`${owner}'s server`);
    }
  }, [isOpen, me, hasEditedName]);

  // Reset the edit flag each time the modal closes so the next open re-seeds.
  useEffect(() => {
    if (!isOpen) setHasEditedName(false);
  }, [isOpen]);

  const handleClose = useCallback(() => {
    if (!submitting) onClose();
  }, [submitting, onClose]);

  useEscapeKey(handleClose, isOpen);

  if (!isOpen) return null;

  const trimmed = name.trim();
  const canCreate = trimmed.length >= 2 && !submitting;

  async function handleCreate() {
    if (!canCreate) return;
    setSubmitting(true);
    try {
      const guild = await mutationFetcher<Guild>(GUILD_ENDPOINTS.create, {
        method: "POST",
        body: { name: trimmed },
      });
      await mutate(GUILD_ENDPOINTS.list);
      onClose();
      router.push(`/channels/${guild.server_id}`);
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={handleClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <button className={styles.close} aria-label="Close" onClick={handleClose}>
          <CloseIcon width={24} height={24} />
        </button>

        <div className={styles.body}>
          <h1 className={styles.title}>Customize Your Server</h1>
          <p className={styles.subtitle}>
            Give your new server a personality with a name and an icon. You can
            always change it later.
          </p>

          <div className={styles.uploadWrap}>
            <button type="button" className={styles.uploadCircle} aria-label="Upload icon">
              <CameraIcon width={40} height={40} className={styles.cameraIcon} />
              <span className={styles.uploadLabel}>UPLOAD</span>
            </button>
            <span className={styles.uploadBadge} aria-hidden="true">
              <PlusIcon width={16} height={16} />
            </span>
          </div>

          <label className={styles.fieldLabel} htmlFor="server-name">
            Server Name
          </label>
          <input
            id="server-name"
            className={styles.input}
            value={name}
            onChange={(e) => {
              setHasEditedName(true);
              setName(e.target.value);
            }}
            maxLength={100}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
          />

          <p className={styles.terms}>
            By creating a server, you agree to Discord&apos;s{" "}
            <span className={styles.link}>Community Guidelines</span>.
          </p>
        </div>

        <div className={styles.footer}>
          <button className={styles.back} onClick={handleClose} disabled={submitting}>
            Back
          </button>
          <button
            className={styles.create}
            onClick={handleCreate}
            disabled={!canCreate}
          >
            {submitting ? "Creating…" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}
