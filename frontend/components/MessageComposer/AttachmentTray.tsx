"use client";

import React, { useState } from "react";
import Image from "next/image";
import { UploadedAttachment, isImageAttachment } from "@/lib/discord";
import { SpoilerIcon, EditIcon, TrashIcon, FileIcon, CloseIcon } from "@/components/icons";
import styles from "./AttachmentTray.module.css";

interface Props {
  attachments: UploadedAttachment[];
  onChange: (next: UploadedAttachment[]) => void;
}

/**
 * Composer staging grid. Each pending upload renders as a preview card with
 * per-item controls: mark-as-spoiler (eye), edit (filename / alt text / spoiler),
 * and delete. Images show a thumbnail; everything else shows a file glyph.
 */
export default function AttachmentTray({ attachments, onChange }: Props) {
  const [editing, setEditing] = useState<number | null>(null);

  function update(index: number, patch: Partial<UploadedAttachment>) {
    onChange(attachments.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  function remove(index: number) {
    onChange(attachments.filter((_, i) => i !== index));
  }

  return (
    <div className={styles.tray}>
      {attachments.map((a, i) => (
        <div key={a.file_url} className={styles.card}>
          <div className={styles.preview}>
            {isImageAttachment(a) ? (
              <Image
                src={a.file_url}
                alt={a.description ?? a.file_name ?? "attachment"}
                fill
                sizes="216px"
                className={`${styles.thumb} ${a.is_spoiler ? styles.spoilered : ""}`}
                unoptimized
              />
            ) : (
              <div className={styles.fileGlyph}>
                <FileIcon width={40} height={40} />
              </div>
            )}

            {a.is_spoiler && <span className={styles.spoilerBadge}>SPOILER</span>}

            <div className={styles.toolbar}>
              <button
                type="button"
                className={`${styles.toolBtn} ${a.is_spoiler ? styles.toolBtnOn : ""}`}
                aria-label={a.is_spoiler ? "Remove spoiler" : "Mark as spoiler"}
                title={a.is_spoiler ? "Remove spoiler" : "Mark as spoiler"}
                onClick={() => update(i, { is_spoiler: !a.is_spoiler })}
              >
                <SpoilerIcon width={18} height={18} />
              </button>
              <button
                type="button"
                className={styles.toolBtn}
                aria-label="Edit attachment"
                title="Edit"
                onClick={() => setEditing(i)}
              >
                <EditIcon width={18} height={18} />
              </button>
              <button
                type="button"
                className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
                aria-label="Remove attachment"
                title="Remove"
                onClick={() => remove(i)}
              >
                <TrashIcon width={18} height={18} />
              </button>
            </div>
          </div>
          <span className={styles.caption} title={a.file_name ?? undefined}>
            {a.file_name}
          </span>
        </div>
      ))}

      {editing !== null && attachments[editing] && (
        <EditDialog
          attachment={attachments[editing]}
          onSave={(patch) => {
            update(editing, patch);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

interface EditDialogProps {
  attachment: UploadedAttachment;
  onSave: (patch: Partial<UploadedAttachment>) => void;
  onClose: () => void;
}

function EditDialog({ attachment, onSave, onClose }: EditDialogProps) {
  const [fileName, setFileName] = useState(attachment.file_name ?? "");
  const [description, setDescription] = useState(attachment.description ?? "");
  const [isSpoiler, setIsSpoiler] = useState(Boolean(attachment.is_spoiler));

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <span className={styles.modalTitle}>Edit attachment</span>
          <button className={styles.modalClose} aria-label="Close" onClick={onClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </div>

        <div className={styles.modalBody}>
          <label className={styles.label} htmlFor="att-name">
            Filename
          </label>
          <input
            id="att-name"
            className={styles.field}
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
          />

          <label className={styles.label} htmlFor="att-desc">
            Description (alt text)
          </label>
          <textarea
            id="att-desc"
            className={styles.textarea}
            placeholder="Add a description to help people using screen readers"
            value={description}
            maxLength={1024}
            onChange={(e) => setDescription(e.target.value)}
          />

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={isSpoiler}
              onChange={(e) => setIsSpoiler(e.target.checked)}
            />
            <span>Mark as spoiler</span>
          </label>
        </div>

        <div className={styles.modalFooter}>
          <button className={styles.cancelBtn} onClick={onClose}>
            Cancel
          </button>
          <button
            className={styles.saveBtn}
            onClick={() =>
              onSave({
                file_name: fileName.trim() || attachment.file_name,
                description: description.trim() || null,
                is_spoiler: isSpoiler,
              })
            }
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
