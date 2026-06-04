"use client";

import React, { useEffect, useState } from "react";
import { mutationFetcher } from "@/lib/fetcher";
import { FORUM_ENDPOINTS } from "@/api/endpoints";
import type { ForumTag } from "@/lib/discord";
import { CloseIcon, SmileyIcon } from "@/components/icons";
import EmojiPicker from "@/components/EmojiPicker";
import Twemoji from "@/components/Twemoji";
import styles from "./ForumTagModal.module.css";

interface Props {
  forumId: number;
  /** When set, the modal opens in Edit mode pre-filled with this tag. */
  tag?: ForumTag | null;
  onClose: () => void;
  /** Called after a successful create / update / delete so the parent can
   *  revalidate the tag list. */
  onSaved: () => void | Promise<void>;
}

const TAG_NAME_MAX = 20;

/**
 * Discord's Create Tag / Edit Tag dialog for forum channels. Emoji-prefixed
 * name input (≤20 chars) + "Only allow moderators to apply tag" toggle. Create
 * mode shows Cancel / Save; Edit mode adds a left-aligned red Remove Tag.
 * Persists via the existing `/channels/{forum_id}/tags` endpoints.
 */
export default function ForumTagModal({ forumId, tag, onClose, onSaved }: Props) {
  const isEdit = tag != null;
  const [name, setName] = useState(tag?.name ?? "");
  const [emoji, setEmoji] = useState<string>(tag?.emoji ?? "");
  const [moderated, setModerated] = useState<boolean>(
    isEdit ? Boolean(tag?.moderated) : true,
  );
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const canSave = name.trim().length > 0 && !busy;

  const handleSave = async () => {
    if (!canSave) return;
    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        emoji: emoji || null,
        moderated,
      };
      if (isEdit) {
        await mutationFetcher(FORUM_ENDPOINTS.tag(forumId, tag.tag_id), {
          method: "PATCH",
          body,
        });
      } else {
        await mutationFetcher(FORUM_ENDPOINTS.tags(forumId), {
          method: "POST",
          body,
        });
      }
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!isEdit || busy) return;
    setBusy(true);
    try {
      await mutationFetcher(FORUM_ENDPOINTS.tag(forumId, tag.tag_id), {
        method: "DELETE",
      });
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{isEdit ? "Edit Tag" : "Create Tag"}</h1>
            <button
              type="button"
              className={styles.close}
              aria-label="Close"
              onClick={onClose}
            >
              <CloseIcon width={20} height={20} />
            </button>
          </div>
          <p className={styles.subtitle}>
            Create a tag to help people organise their posts into subcategories.
            Maximum 20 characters.
          </p>
        </header>

        <main className={styles.main}>
          <div className={styles.inputRow}>
            <div className={styles.emojiPickerWrap}>
              <button
                type="button"
                className={styles.emojiButton}
                aria-label="Add Emoji"
                onClick={() => setEmojiOpen((v) => !v)}
              >
                {emoji ? (
                  <Twemoji char={emoji} size={18} />
                ) : (
                  <SmileyIcon width={18} height={18} />
                )}
              </button>
              {emojiOpen && (
                <EmojiPicker
                  onSelect={(char) => {
                    setEmoji(char);
                    setEmojiOpen(false);
                  }}
                  onClose={() => setEmojiOpen(false)}
                  style={{ position: "absolute", top: 44, left: 0 }}
                />
              )}
            </div>
            <input
              type="text"
              className={styles.input}
              placeholder="Relationships, Advice, Art, Gear, Health, Recipes"
              value={name}
              maxLength={TAG_NAME_MAX}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSave();
              }}
            />
            {emoji && (
              <button
                type="button"
                className={styles.clearEmoji}
                aria-label="Remove emoji"
                onClick={() => setEmoji("")}
              >
                <CloseIcon width={16} height={16} />
              </button>
            )}
          </div>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={moderated}
              onChange={(e) => setModerated(e.target.checked)}
            />
            <span>Only allow moderators to apply tag</span>
          </label>
        </main>

        <footer className={styles.footer}>
          {isEdit && (
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => void handleRemove()}
              disabled={busy}
            >
              Remove Tag
            </button>
          )}
          <div className={styles.footerRight}>
            <button type="button" className={styles.cancelButton} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.saveButton}
              onClick={() => void handleSave()}
              disabled={!canSave}
            >
              Save
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
