"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import useSWR, { mutate } from "swr";
import Button from "@/components/common/Button";
import Avatar from "@/components/common/Avatar";
import { EditIcon, TrashIcon } from "@/components/icons";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { emojiSlotsForBoostLevel } from "@/lib/boostTiers";
import type { Guild } from "./ServerSettingsModal";
import EditEmojiModal from "./EditEmojiModal";
import AddEmojiModal from "./AddEmojiModal";
import shell from "./ServerSettingsModal.module.css";
import styles from "./EmojiSection.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

interface ExpressionUploader {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface Emoji {
  emoji_id: number;
  server_id: number;
  name: string;
  image_url: string;
  is_animated: number;
  uploader_id: number | null;
  uploader: ExpressionUploader | null;
  available: number;
  created_at: string;
}

export default function EmojiSection({ guild, serverId }: Props) {
  const { data, isLoading } = useSWR<Emoji[]>(
    GUILD_ENDPOINTS.emojis(serverId),
    fetcher,
  );

  const emojis = data ?? [];
  const totalSlots = emojiSlotsForBoostLevel(guild.boost_level);
  const slotsAvailable = Math.max(0, totalSlots - emojis.length);
  const [editingEmoji, setEditingEmoji] = useState<Emoji | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function onUploadClick() {
    fileInputRef.current?.click();
  }
  function onFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file later
    if (file) setPendingFile(file);
  }

  return (
    <main className={shell.main} data-server-id={serverId} data-guild-name={guild.name}>
      <div className={`${shell.mainColumn} ${styles.column}`}>
        {/* Heading */}
        <div className={shell.headingBlock}>
          <h2 className={shell.sectionHeading}>Emoji</h2>
          <p className={shell.sectionDesc}>
            Add up to {totalSlots} custom emoji that anyone can use in this server. Animated GIF
            emoji may be used by members with Discord Nitro.
          </p>
        </div>

        {/* Upload block */}
        <div className={styles.uploadBlock}>
          <Button variant="primary" onClick={onUploadClick}>Upload Emoji</Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/apng"
            hidden
            onChange={onFilePicked}
          />
          <p className={styles.uploadHelper}>
            If you want to upload multiple emojis or skip the editor, drag and drop the file(s) onto
            this page. The emojis will be named using the file name.
          </p>
        </div>

        {/* Emoji table */}
        <section className={styles.tableSection} aria-label="Emoji">
          <div className={styles.tableHeader}>
            <h3 className={styles.tableTitle}>Emoji</h3>
            <p className={styles.tableSlots}>{slotsAvailable} slots available</p>
          </div>

          <div className={styles.table} role="table" aria-label="Emoji">
            <div className={styles.tableHeadRow} role="row">
              <div className={`${styles.cell} ${styles.cellImage}`} role="columnheader">
                <span className={styles.columnLabel}>Image</span>
              </div>
              <div className={`${styles.cell} ${styles.cellName}`} role="columnheader">
                <span className={styles.columnLabel}>Name</span>
              </div>
              <div className={`${styles.cell} ${styles.cellUploader}`} role="columnheader">
                <span className={styles.columnLabel}>Uploaded By</span>
              </div>
              <div className={`${styles.cell} ${styles.cellActions}`} role="columnheader" />
            </div>

            <div className={styles.tableBody} role="rowgroup">
              {isLoading && emojis.length === 0 ? (
                <div className={styles.emptyState} role="row">
                  <span>Loading…</span>
                </div>
              ) : emojis.length === 0 ? (
                <div className={styles.emptyState} role="row">
                  <span>No emojis yet.</span>
                </div>
              ) : (
                emojis.map((emoji) => (
                  <div key={emoji.emoji_id} className={styles.row} role="row">
                    <div className={`${styles.cell} ${styles.cellImage}`} role="cell">
                      <div className={styles.emojiThumb}>
                        <Image
                          src={emoji.image_url}
                          alt={emoji.name}
                          width={32}
                          height={32}
                          className={styles.emojiImg}
                          unoptimized={emoji.is_animated === 1}
                        />
                      </div>
                    </div>
                    <div className={`${styles.cell} ${styles.cellName}`} role="cell">
                      <NameCell emoji={emoji} serverId={serverId} />
                    </div>
                    <div className={`${styles.cell} ${styles.cellUploader}`} role="cell">
                      <div className={styles.uploader}>
                        {emoji.uploader ? (
                          <>
                            <Avatar
                              src={emoji.uploader.avatar_url}
                              alt={emoji.uploader.display_name ?? emoji.uploader.username}
                              size={24}
                              seed={emoji.uploader.user_id}
                            />
                            <span className={styles.uploaderName}>
                              {emoji.uploader.username}
                            </span>
                          </>
                        ) : (
                          <span className={styles.uploaderName}>—</span>
                        )}
                      </div>
                    </div>
                    <div className={`${styles.cell} ${styles.cellActions}`} role="cell">
                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label="Edit Emoji"
                          onClick={() => setEditingEmoji(emoji)}
                        >
                          <EditIcon width={16} height={16} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconButton} ${styles.iconButtonDanger}`}
                          aria-label="Delete Emoji"
                        >
                          <TrashIcon width={16} height={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {editingEmoji && (
        <EditEmojiModal
          emoji={editingEmoji}
          serverId={serverId}
          onClose={() => setEditingEmoji(null)}
        />
      )}
      {pendingFile && (
        <AddEmojiModal
          file={pendingFile}
          defaultServerId={serverId}
          onClose={() => setPendingFile(null)}
        />
      )}
    </main>
  );
}

/**
 * Inline-editable emoji name. Renders as a hoverable pill showing
 * `:shortcode:`; click → text input scoped to the same pill (colons stay as
 * decorative siblings). Enter / blur commits via PATCH; Escape cancels.
 *
 * Validation matches Discord's shortcode rules: 2–32 chars, letters / digits /
 * underscores. Invalid trims revert silently rather than blocking the user
 * from clicking away. The pencil-icon Edit dialog still owns image edits.
 */
const NAME_PATTERN = /^[A-Za-z0-9_]{2,32}$/;

function NameCell({ emoji, serverId }: { emoji: Emoji; serverId: number }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(emoji.name);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Re-sync the draft when the row's name changes externally (e.g. via the
  // Edit dialog) and we're not in the middle of editing this row.
  useEffect(() => {
    if (!editing) setDraft(emoji.name);
  }, [emoji.name, editing]);

  // Focus the input and collapse the selection to a single caret. Without the
  // explicit setSelectionRange, browsers select the full text by default when
  // an input is programmatically focused on mount — we want a regular cursor,
  // not a blue full-text highlight.
  useEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [editing]);

  function beginEdit() {
    setDraft(emoji.name);
    setEditing(true);
  }

  function cancel() {
    setDraft(emoji.name);
    setEditing(false);
  }

  async function commit() {
    if (saving) return;
    const next = draft.trim();
    if (next === emoji.name) {
      setEditing(false);
      return;
    }
    if (!NAME_PATTERN.test(next)) {
      // Invalid — drop the change rather than trap the user in edit mode.
      cancel();
      return;
    }
    setSaving(true);
    try {
      await mutationFetcher(GUILD_ENDPOINTS.emoji(serverId, emoji.emoji_id), {
        method: "PATCH",
        body: { name: next },
      });
      await mutate(GUILD_ENDPOINTS.emojis(serverId));
      setEditing(false);
    } catch {
      cancel();
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        className={styles.namePill}
        onClick={beginEdit}
        aria-label={`Edit emoji name ${emoji.name}`}
      >
        <span className={styles.nameText}>:{emoji.name}:</span>
      </button>
    );
  }

  return (
    <span className={`${styles.namePill} ${styles.namePillEditing}`}>
      <span className={styles.colon} aria-hidden="true">:</span>
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        maxLength={32}
        disabled={saving}
        className={styles.nameInput}
        // Size the input to its content so the pill stays snug — clamped to
        // a sensible minimum so it doesn't collapse while typing.
        style={{ width: `${Math.max(draft.length, 2) + 1}ch` }}
        aria-label="Emoji name"
      />
      <span className={styles.colon} aria-hidden="true">:</span>
    </span>
  );
}
