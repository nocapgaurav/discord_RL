"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { mutate } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { DM_CHANNEL_ENDPOINTS } from "@/api/endpoints";
import GroupDMIcon from "@/components/common/GroupDMIcon";
import { CloseIcon, EditIcon, GroupPlaceholderIcon } from "@/components/icons";
import ChangeIconModal from "@/components/GroupDMCreateModal/ChangeIconModal";
import ChooseGifModal from "@/components/GroupDMCreateModal/ChooseGifModal";
import EditImageModal from "@/components/GroupDMCreateModal/EditImageModal";
import base from "@/components/GroupDMCreateModal/GroupDMCreateModal.module.css";
import styles from "./EditGroupModal.module.css";

interface Props {
  channelId: number;
  initialName: string;
  /** Current group icon (raw `channel.icon`), or null for the default glyph. */
  initialIcon: string | null;
  onClose: () => void;
}

export default function EditGroupModal({
  channelId,
  initialName,
  initialIcon,
  onClose,
}: Props) {
  const [name, setName] = useState(initialName);
  // `icon` holds the raw asset (data-URL for images, plain URL for videos);
  // `iconIsVideo` + `iconTransform` mirror the create-modal crop encoding.
  const [icon, setIcon] = useState<string | null>(initialIcon);
  const [iconIsVideo, setIconIsVideo] = useState(false);
  const [iconTransform, setIconTransform] = useState({
    tx: 0,
    ty: 0,
    zoom: 1,
    rotation: 0,
  });
  const [iconDirty, setIconDirty] = useState(false);

  const [changeIconOpen, setChangeIconOpen] = useState(false);
  const [chooseGifOpen, setChooseGifOpen] = useState(false);
  const [editImage, setEditImage] = useState<{ src: string; isVideo: boolean } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      // Encode the video crop transform as a URL fragment (mirrors the create
      // flow); static images already have the crop baked into the data-URL.
      const encodedIcon =
        iconDirty && icon && iconIsVideo
          ? `${icon}#tx=${iconTransform.tx}&ty=${iconTransform.ty}` +
            `&zoom=${iconTransform.zoom}&rotation=${iconTransform.rotation}`
          : icon;
      const body: Record<string, unknown> = { name: name.trim() || initialName };
      // The group-DM PATCH endpoint stores `icon` on `channel.topic` (data-URLs
      // allowed). Only send it when the user actually touched the icon; an
      // explicit `null` removes the custom icon.
      if (iconDirty) body.icon = encodedIcon;
      await mutationFetcher(DM_CHANNEL_ENDPOINTS.updateGroup(channelId), {
        method: "PATCH",
        body,
      });
      await mutate(DM_CHANNEL_ENDPOINTS.list);
      onClose();
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    iconDirty,
    icon,
    iconIsVideo,
    iconTransform,
    name,
    initialName,
    channelId,
    onClose,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !changeIconOpen && !chooseGifOpen && !editImage) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, changeIconOpen, chooseGifOpen, editImage]);

  if (typeof document === "undefined") return null;

  return (
    <>
      {createPortal(
        <div
          className={base.overlay}
          role="dialog"
          aria-modal="true"
          aria-label="Edit Group"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className={base.modal}>
            <header className={base.header}>
              <h2 className={base.title}>Edit Group</h2>
              <button
                type="button"
                className={base.closeBtn}
                aria-label="Close"
                onClick={onClose}
              >
                <CloseIcon width={20} height={20} />
              </button>
            </header>

            <div className={styles.body}>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Change Icon"
                onClick={() => setChangeIconOpen(true)}
              >
                {icon ? (
                  <GroupDMIcon
                    src={icon}
                    alt="Group icon"
                    size={96}
                    className={styles.iconMedia}
                  />
                ) : (
                  // No custom icon → the default two-person silhouette glyph
                  // (matches the create-group modal). Removing a custom icon
                  // reverts to this state.
                  <span className={styles.iconPlaceholder} aria-hidden="true">
                    <GroupPlaceholderIcon width={44} height={44} />
                  </span>
                )}
                <span className={styles.iconPencil} aria-hidden="true">
                  <EditIcon width={14} height={14} />
                </span>
              </button>
              {/* "Remove Icon" only when a custom icon is set — clicking it
                  reverts the preview to the default glyph and enables Save,
                  which persists the removal (`icon: null`). */}
              {icon !== null && (
                <button
                  type="button"
                  className={styles.removeIcon}
                  onClick={() => {
                    setIcon(null);
                    setIconIsVideo(false);
                    setIconDirty(true);
                  }}
                >
                  Remove Icon
                </button>
              )}

              <input
                type="text"
                className={styles.nameInput}
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                placeholder={initialName}
              />
            </div>

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.saveBtn}
                onClick={() => void handleSave()}
                disabled={saving}
              >
                Save
              </button>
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
            setIcon(src);
            setIconIsVideo(isVideo);
            setIconTransform({ tx, ty, zoom, rotation });
            setIconDirty(true);
            setEditImage(null);
          }}
        />
      )}
    </>
  );
}
