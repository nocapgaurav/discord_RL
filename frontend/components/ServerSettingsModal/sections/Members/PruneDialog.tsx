"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, MEMBER_ENDPOINTS, ROLE_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon } from "@/components/icons";
import Radio from "@/components/common/Radio";
import type { Role } from "@/lib/discord";
import RoleTokenSelect from "./RoleTokenSelect";
import styles from "./PruneDialog.module.css";

interface Props {
  open: boolean;
  guildId: number;
  onClose: () => void;
  /** Called after a successful prune so the caller can revalidate the list. */
  onPruned: () => void;
}

const LAST_SEEN_OPTIONS = [
  { value: 7, label: "more than 7 days ago" },
  { value: 30, label: "more than 30 days ago" },
];

/**
 * "Prune Members" dialog — removes inactive members (last seen > N days) who are
 * roleless or hold only the selected roles. Shows a live count from the prune
 * dry-run endpoint; "Prune" executes immediately (no second confirm).
 */
export default function PruneDialog({ open, guildId, onClose, onPruned }: Props) {
  const [days, setDays] = useState(7);
  const [roleIds, setRoleIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const { data: guild } = useSWR<{ name: string }>(
    open ? GUILD_ENDPOINTS.detail(guildId) : null,
    fetcher,
  );
  const { data: rolesData } = useSWR<Role[]>(open ? ROLE_ENDPOINTS.list(guildId) : null, fetcher);
  const { data: countData } = useSWR<{ pruned: number }>(
    open ? MEMBER_ENDPOINTS.prune(guildId, days, roleIds) : null,
    fetcher,
  );
  const count = countData?.pruned ?? 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Reset transient state each time the dialog opens.
  useEffect(() => {
    if (open) {
      setDays(7);
      setRoleIds([]);
    }
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const handlePrune = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await mutationFetcher(MEMBER_ENDPOINTS.prune(guildId, days, roleIds), { method: "POST" });
      onPruned();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className={styles.overlay} onMouseDown={onClose} role="presentation">
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="prune-title"
      >
        <header className={styles.header}>
          <h1 id="prune-title" className={styles.title}>
            Prune Members—{guild?.name ?? "Server"}
          </h1>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <main className={styles.body}>
          <span className={styles.label}>Last Seen</span>
          <div className={styles.radioGroup} role="radiogroup" aria-label="Last seen">
            {LAST_SEEN_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={days === opt.value}
                className={styles.radioRow}
                onClick={() => setDays(opt.value)}
              >
                <Radio checked={days === opt.value} />
                <span className={styles.radioLabel}>{opt.label}</span>
              </button>
            ))}
          </div>

          <span className={styles.label}>Also include members with these roles</span>
          <RoleTokenSelect roles={rolesData ?? []} selectedIds={roleIds} onChange={setRoleIds} />

          <p className={styles.helper}>
            Pruning will kick{" "}
            <strong>
              {count} {count === 1 ? "member" : "members"}
            </strong>{" "}
            who have not been seen on Discord in <strong>{days} days</strong> and are assigned to
            just the roles you&apos;ve selected. Members who are not assigned to any roles are still
            included. They can rejoin the server using a new invite.
          </p>
        </main>

        <footer className={styles.footer}>
          <button type="button" className={styles.cancel} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={styles.prune} onClick={handlePrune} disabled={busy}>
            Prune
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
