"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { Category } from "@/lib/discord";
import { CloseIcon, LockIcon } from "@/components/icons";
import styles from "./CreateCategoryModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  serverId: number;
}

/**
 * Discord "Create Category" dialog. POSTs to `/api/guilds/{id}/categories` and
 * revalidates the category list so the new collapsible group appears in the
 * sidebar.
 */
export default function CreateCategoryModal({ isOpen, onClose, serverId }: Props) {
  const { mutate } = useSWRConfig();

  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setIsPrivate(false);
      setSubmitting(false);
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    if (!submitting) onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const trimmed = name.trim();
  const canCreate = trimmed.length >= 1 && !submitting;

  async function handleCreate() {
    if (!canCreate) return;
    setSubmitting(true);
    try {
      await mutationFetcher<Category>(GUILD_ENDPOINTS.createCategory(serverId), {
        method: "POST",
        body: { name: trimmed },
      });
      await mutate(GUILD_ENDPOINTS.categories(serverId));
      onClose();
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={handleClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h1 className={styles.title}>Create Category</h1>
          <button className={styles.close} aria-label="Close" onClick={handleClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>

        <div className={styles.body}>
          <label className={styles.sectionLabel} htmlFor="category-name">
            Category Name
          </label>
          <input
            id="category-name"
            className={styles.input}
            value={name}
            placeholder="New Category"
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
          />

          <div className={styles.privateRow}>
            <LockIcon width={24} height={24} className={styles.privateIcon} />
            <div className={styles.privateText}>
              <span className={styles.privateTitle}>Private Category</span>
              <span className={styles.privateDesc}>
                By making a category private, only select members and roles will be
                able to view this category. Linked channels in this category will
                automatically match to this setting.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPrivate}
              aria-label="Private Category"
              className={`${styles.switch} ${isPrivate ? styles.switchOn : ""}`}
              onClick={() => setIsPrivate((v) => !v)}
            >
              <span className={styles.switchKnob} />
            </button>
          </div>
        </div>

        <div className={styles.footer}>
          <button className={styles.cancel} onClick={handleClose} disabled={submitting}>
            Cancel
          </button>
          <button className={styles.create} onClick={handleCreate} disabled={!canCreate}>
            {submitting ? "Creating…" : "Create Category"}
          </button>
        </div>
      </div>
    </div>
  );
}
