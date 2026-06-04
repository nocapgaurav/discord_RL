"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { mutate } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { useEscapeKey } from "@/lib/useEscapeKey";
import { CloseIcon, UploadArrowIcon, EmojiIcon } from "@/components/icons";
import EmojiPicker from "@/components/EmojiPicker";
import Twemoji from "@/components/Twemoji";
import Button from "@/components/common/Button";
import styles from "./AddStickerModal.module.css";

/** The subset of a sticker the edit dialog prefills + updates. */
export interface EditStickerInput {
  sticker_id: number;
  name: string;
  tags: string | null;
  description: string | null;
  asset_url: string;
}

interface Props {
  /** Guild the sticker is uploaded to. */
  serverId: number;
  /** Close the dialog (Never Mind / X / Esc / successful upload). */
  onClose: () => void;
  /**
   * When provided, the dialog runs in **edit** mode: the file can't be changed
   * (it shows the existing asset, read-only), the fields are prefilled, and the
   * primary button PATCHes the row instead of uploading a new sticker.
   */
  editSticker?: EditStickerInput;
}

/** Last path segment of an asset URL — used as the read-only filename in edit mode. */
function assetFileName(assetUrl: string): string {
  const seg = assetUrl.split("/").pop() ?? assetUrl;
  return seg || assetUrl;
}

/** Discord sticker upload constraints. */
const ALLOWED_MIME = ["image/png", "image/apng", "image/jpeg", "image/gif"];
const MAX_BYTES = 512 * 1024; // 512 KB
const NAME_MIN = 2;
const NAME_MAX = 30;

/**
 * "Upload a file" dialog (Server Settings → Stickers → Upload Sticker).
 * Mirrors Discord: file picker + dual-background preview, required related
 * emoji, sticker name, and optional description. Uploads via a single
 * multipart POST that both stores the image and creates the row.
 */
export default function AddStickerModal({ serverId, onClose, editSticker }: Props) {
  const isEdit = editSticker != null;
  const [file, setFile] = useState<File | null>(null);
  // In edit mode the preview starts from the existing asset (the file is fixed).
  const [previewUrl, setPreviewUrl] = useState<string>(editSticker?.asset_url ?? "");
  const [relatedEmoji, setRelatedEmoji] = useState<string>(editSticker?.tags ?? "");
  const [name, setName] = useState(editSticker?.name ?? "");
  const [description, setDescription] = useState(editSticker?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerStyle, setPickerStyle] = useState<React.CSSProperties | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiFieldRef = useRef<HTMLButtonElement>(null);

  useEscapeKey(() => {
    if (pickerStyle) setPickerStyle(null);
    else if (!saving) onClose();
  });

  // Build the preview object URL inside an effect (StrictMode-safe — see
  // AddEmojiModal): the URL only reaches the DOM after the owning mount, so
  // the dev double-invoke can't revoke a still-referenced URL.
  useEffect(() => {
    if (!file) {
      // Edit mode has no picked file — keep the existing asset preview.
      setPreviewUrl(editSticker?.asset_url ?? "");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, editSticker?.asset_url]);

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!picked) return;
    const type = picked.type.toLowerCase();
    if (!ALLOWED_MIME.includes(type) && !picked.name.toLowerCase().endsWith(".apng")) {
      setError("File should be APNG, JPG, PNG, or GIF.");
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError("File is too large. Stickers must be 512KB or smaller.");
      return;
    }
    setError(null);
    setFile(picked);
  }

  function openEmojiPicker() {
    const rect = emojiFieldRef.current?.getBoundingClientRect();
    if (rect) {
      setPickerStyle({ position: "fixed", top: rect.bottom + 8, left: rect.left });
    } else {
      setPickerStyle({});
    }
  }

  const nameValid = name.trim().length >= NAME_MIN && name.trim().length <= NAME_MAX;
  // The file is required for a new upload but fixed (and omitted) when editing.
  const canSubmit = (isEdit || !!file) && nameValid && !!relatedEmoji && !saving;

  async function onSubmit() {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      if (isEdit && editSticker) {
        // Edit mode: PATCH the metadata only — the asset itself is immutable.
        await mutationFetcher(GUILD_ENDPOINTS.sticker(serverId, editSticker.sticker_id), {
          method: "PATCH",
          body: {
            name: name.trim(),
            tags: relatedEmoji,
            description: description.trim().length >= 2 ? description.trim() : "",
          },
        });
      } else {
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        fd.append("name", name.trim());
        fd.append("tags", relatedEmoji);
        if (description.trim().length >= 2) fd.append("description", description.trim());
        await mutationFetcher(GUILD_ENDPOINTS.stickerUpload(serverId), {
          method: "POST",
          body: fd,
        });
      }
      await mutate(GUILD_ENDPOINTS.stickers(serverId));
      onClose();
    } catch (err) {
      const verb = isEdit ? "update" : "upload";
      setError(err instanceof Error ? `Couldn't ${verb}: ${err.message}` : `Couldn't ${verb} sticker.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-sticker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className={styles.modal}>
        {/* ── Header ─────────────────────────────────────────────── */}
        <header className={styles.header}>
          <div className={styles.headerRow}>
            <h1 id="upload-sticker-title" className={styles.title}>Upload a file</h1>
            <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
              <CloseIcon width={20} height={20} />
            </button>
          </div>
          <p className={styles.subtitle}>File should be APNG, JPG, PNG, or GIF (512KB max)</p>
        </header>

        <div className={styles.body}>
          {/* ── Preview ──────────────────────────────────────────── */}
          <div className={styles.field}>
            <span className={styles.label}>Preview</span>
            <div className={styles.previewRow}>
              <div className={styles.previewPaneDark}>
                {previewUrl && (
                  <Image src={previewUrl} alt="" width={160} height={160} className={styles.previewImg} unoptimized />
                )}
              </div>
              <div className={styles.previewPaneLight}>
                {previewUrl && (
                  <Image src={previewUrl} alt="" width={160} height={160} className={styles.previewImg} unoptimized />
                )}
              </div>
            </div>
          </div>

          {/* ── File ─────────────────────────────────────────────── */}
          <div className={styles.field}>
            <span className={styles.label}>
              {isEdit ? (
                <>File <span className={styles.fileLockedNote}>(This cannot be edited)</span></>
              ) : (
                "File"
              )}{" "}
              <span className={styles.required}>*</span>
            </span>
            {isEdit && editSticker ? (
              <div className={`${styles.fileRow} ${styles.fileRowLocked}`} aria-disabled="true">
                <span className={styles.fileNameLocked}>{assetFileName(editSticker.asset_url)}</span>
              </div>
            ) : (
              <div className={styles.fileRow}>
                <UploadArrowIcon className={styles.fileIcon} width={18} height={18} />
                <span className={styles.fileName}>{file ? file.name : "No file selected"}</span>
                <button type="button" className={styles.browseBtn} onClick={() => fileInputRef.current?.click()}>
                  Browse
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/apng,image/jpeg,image/gif,.apng"
                  hidden
                  onChange={onPickFile}
                />
              </div>
            )}
          </div>

          {/* ── Related Emoji ────────────────────────────────────── */}
          <div className={styles.field}>
            <span className={styles.label}>
              Related Emoji <span className={styles.required}>*</span>
            </span>
            <button
              ref={emojiFieldRef}
              type="button"
              className={styles.emojiField}
              onClick={openEmojiPicker}
            >
              {relatedEmoji ? (
                <Twemoji char={relatedEmoji} size={20} />
              ) : (
                <EmojiIcon className={styles.emojiPlaceholderIcon} width={20} height={20} />
              )}
              <span className={relatedEmoji ? styles.emojiValue : styles.emojiPlaceholder}>
                {relatedEmoji ? relatedEmoji : "Click to select"}
              </span>
            </button>
          </div>

          {/* ── Sticker Name ─────────────────────────────────────── */}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="sticker-name">
              Sticker Name <span className={styles.required}>*</span>
            </label>
            <input
              id="sticker-name"
              className={styles.input}
              type="text"
              placeholder="ex: cat hug"
              value={name}
              maxLength={NAME_MAX}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {/* ── Description ──────────────────────────────────────── */}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="sticker-desc">Description</label>
            <textarea
              id="sticker-desc"
              className={styles.textarea}
              placeholder="See our Help Center for tips on writing sticker descriptions."
              value={description}
              maxLength={100}
              onChange={(e) => setDescription(e.target.value)}
            />
            <p className={styles.helper}>
              You can add a description, sometimes called alt-text, to your stickers so they&apos;re
              accessible to even more people, including those who are blind or visually impaired. Good
              descriptions are concise, but present what&apos;s in your stickers accurately enough to
              understand their context. Descriptions are optional but must be more than 1 character.
            </p>
          </div>

          {error && <div className={styles.error} role="alert">{error}</div>}
        </div>

        {/* ── Footer ───────────────────────────────────────────── */}
        <footer className={styles.footer}>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Never Mind</Button>
          <Button variant="primary" onClick={onSubmit} disabled={!canSubmit}>
            {isEdit ? (saving ? "Updating…" : "Update") : saving ? "Uploading…" : "Upload"}
          </Button>
        </footer>
      </div>

      {pickerStyle && (
        <EmojiPicker
          style={pickerStyle}
          onSelect={(char) => {
            setRelatedEmoji(char);
            setPickerStyle(null);
          }}
          onClose={() => setPickerStyle(null)}
        />
      )}
    </div>
  );
}
