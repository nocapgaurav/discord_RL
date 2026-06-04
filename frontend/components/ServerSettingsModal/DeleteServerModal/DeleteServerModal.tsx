"use client";

import React, { useEffect, useState } from "react";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import styles from "./DeleteServerModal.module.css";

interface Props {
  open: boolean;
  serverName: string;
  /** True while the DELETE request is in flight. */
  deleting?: boolean;
  onCancel: () => void;
  /** Called only when the typed name exactly matches `serverName`. */
  onConfirm: () => void;
}

/**
 * Delete-server confirmation. Reuses the shared `ConfirmDialog` shell (title /
 * body slot / cancel + danger-confirm / overlay / Esc) and adds Discord's
 * type-the-name-to-confirm guard: the validation error appears ONLY on submit,
 * never live as you type.
 */
export default function DeleteServerModal({
  open,
  serverName,
  deleting = false,
  onCancel,
  onConfirm,
}: Props) {
  const [value, setValue] = useState("");
  const [showError, setShowError] = useState(false);

  // Reset the field + error each time the dialog opens.
  useEffect(() => {
    if (open) {
      setValue("");
      setShowError(false);
    }
  }, [open]);

  const submit = () => {
    if (deleting) return;
    if (value.trim() !== serverName) {
      setShowError(true);
      return;
    }
    onConfirm();
  };

  return (
    <ConfirmDialog
      open={open}
      title={`Delete '${serverName}'`}
      intent="danger"
      confirmLabel={deleting ? "Deleting…" : "Delete Server"}
      onCancel={onCancel}
      onConfirm={submit}
      body={
        <div className={styles.body}>
          <p className={styles.prompt}>
            Are you sure you want to delete{" "}
            <strong className={styles.strong}>{serverName}</strong>? This action cannot be
            undone.
          </p>
          <label className={styles.label} htmlFor="delete-server-name">
            Enter server name
          </label>
          <input
            id="delete-server-name"
            className={styles.input}
            type="text"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (showError) setShowError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            autoComplete="off"
            spellCheck={false}
          />
          {showError && (
            <p className={styles.error} role="alert">
              You didn&apos;t enter the server name correctly
            </p>
          )}
        </div>
      }
    />
  );
}
