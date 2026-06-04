"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Category } from "@/lib/discord";
import { TrashIcon } from "@/components/icons";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import SettingsModalShell from "@/components/common/SettingsModalShell";
import PermissionsContent from "../ChannelSettingsModal/PermissionsContent";
import { ChannelSettingsProvider } from "../ChannelSettingsModal/ChannelSettingsContext";
import styles from "../ChannelSettingsModal/ChannelSettingsModal.module.css";
import CategoryOverviewContent from "./CategoryOverviewContent";

type CategorySettingsSection = "overview" | "permissions";

interface Props {
  category: Category;
  serverId: number;
  isOpen: boolean;
  onClose: () => void;
}

const SECTIONS: { id: CategorySettingsSection; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "permissions", label: "Permissions" },
];

const SECTION_LABELS: Record<CategorySettingsSection, string> = {
  overview: "Overview",
  permissions: "Permissions",
};

/** Category settings — the channel-settings page minus the channel-only tabs.
 *  Overview (name) + Permissions (the shared `PermissionsContent` keyed to this
 *  category). Mirrors `ChannelSettingsModal` chrome via its shared CSS. */
export default function CategorySettingsModal({
  category,
  serverId,
  isOpen,
  onClose,
}: Props) {
  const [activeSection, setActiveSection] =
    useState<CategorySettingsSection>("overview");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dirty, setDirtyState] = useState(false);
  const [shaking, setShaking] = useState(false);
  const { mutate } = useSWRConfig();
  const shakeTimer = useRef<number | null>(null);

  const triggerShake = useCallback(() => {
    setShaking(true);
    if (shakeTimer.current !== null) window.clearTimeout(shakeTimer.current);
    shakeTimer.current = window.setTimeout(() => setShaking(false), 600);
  }, []);

  // Clear a pending shake timer if the modal unmounts mid-animation.
  useEffect(
    () => () => {
      if (shakeTimer.current !== null) window.clearTimeout(shakeTimer.current);
    },
    [],
  );

  const setDirty = useCallback((next: boolean) => {
    setDirtyState((prev) => (prev === next ? prev : next));
  }, []);

  const ctxValue = useMemo(() => ({ shaking, setDirty }), [shaking, setDirty]);

  const requestClose = useCallback(() => {
    if (dirty) {
      triggerShake();
      return;
    }
    onClose();
  }, [dirty, triggerShake, onClose]);

  const requestSectionChange = useCallback(
    (next: CategorySettingsSection) => {
      if (next === activeSection) return;
      if (dirty) {
        triggerShake();
        return;
      }
      setActiveSection(next);
    },
    [activeSection, dirty, triggerShake],
  );

  const requestDeleteOpen = useCallback(() => {
    if (dirty) {
      triggerShake();
      return;
    }
    setDeleteOpen(true);
  }, [dirty, triggerShake]);

  // Reset to Overview every time the modal re-opens (matches Discord).
  useEffect(() => {
    if (isOpen) setActiveSection("overview");
  }, [isOpen]);

  const handleDeleteConfirm = useCallback(async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await mutationFetcher(
        GUILD_ENDPOINTS.category(serverId, category.category_id),
        { method: "DELETE" },
      );
      await Promise.all([
        mutate(GUILD_ENDPOINTS.categories(serverId)),
        mutate(GUILD_ENDPOINTS.channels(serverId)),
      ]);
      setDeleteOpen(false);
      onClose();
    } catch (err) {
      console.error("Failed to delete category", err);
    } finally {
      setDeleting(false);
    }
  }, [deleting, mutate, serverId, category.category_id, onClose]);

  if (!isOpen) return null;

  const sidebar = (
    <div className={styles.sidebarRegion}>
      <nav className={styles.nav} aria-label="Category settings navigation">
        <div className={styles.navHeader}>
          <span className={styles.navHeaderChannel}>{category.name}</span>
          <span className={styles.navHeaderGroup}>Category</span>
        </div>

        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.navItem} ${
              activeSection === item.id ? styles.navItemActive : ""
            }`}
            onClick={() => requestSectionChange(item.id)}
            aria-pressed={activeSection === item.id}
          >
            <span className={styles.navItemLabel}>{item.label}</span>
          </button>
        ))}

        <div className={styles.navDivider} aria-hidden="true" />

        <button
          type="button"
          className={styles.navItemDanger}
          onClick={requestDeleteOpen}
        >
          <span className={styles.navItemLabel}>Delete Category</span>
          <TrashIcon className={styles.navItemTrailing} width={16} height={16} />
        </button>

        <div className={styles.navBottomSpacer} aria-hidden="true" />
      </nav>
    </div>
  );

  return (
    <ChannelSettingsProvider value={ctxValue}>
      <SettingsModalShell
        isOpen={isOpen}
        onClose={requestClose}
        ariaLabel={`${category.name} category settings`}
        variant="fullscreen"
        sidebar={sidebar}
        modalClassName={shaking ? styles.shake : undefined}
      >
        <div className={styles.contentInner}>
          {activeSection === "overview" && (
            <CategoryOverviewContent category={category} />
          )}
          {activeSection === "permissions" && (
            <PermissionsContent
              target={{ kind: "category", id: category.category_id }}
              serverId={serverId}
            />
          )}
          <h2 className={styles.srOnly}>{SECTION_LABELS[activeSection]}</h2>
        </div>

        <ConfirmDialog
          open={deleteOpen}
          title="Delete Category"
          body={
            <span>
              Are you sure you want to delete the{" "}
              <strong>{category.name}</strong> category? This cannot be undone.
            </span>
          }
          cancelLabel="Cancel"
          confirmLabel="Delete Category"
          intent="danger"
          onCancel={() => !deleting && setDeleteOpen(false)}
          onConfirm={handleDeleteConfirm}
        />
      </SettingsModalShell>
    </ChannelSettingsProvider>
  );
}
