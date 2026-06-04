"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { useRouter } from "next/navigation";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { CHANNEL_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import { Channel, VOICE_TYPES, FORUM_TYPES } from "@/lib/discord";
import {
  HashtagIcon,
  VolumeIcon,
  TrashIcon,
} from "@/components/icons";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import SettingsModalShell from "@/components/common/SettingsModalShell";
import OverviewContent from "./OverviewContent";
import ForumOverviewContent from "./ForumOverviewContent";
import PermissionsContent from "./PermissionsContent";
import InvitesContent from "./InvitesContent";
import IntegrationsContent from "./IntegrationsContent";
import { ChannelSettingsProvider } from "./ChannelSettingsContext";
import styles from "./ChannelSettingsModal.module.css";

export type ChannelSettingsSection =
  | "overview"
  | "permissions"
  | "invites"
  | "integrations";

interface Props {
  channelId: number;
  serverId: number;
  isOpen: boolean;
  onClose: () => void;
  /** Forum only: open the Create Tag dialog immediately on the Overview tab. */
  openTagCreatorOnMount?: boolean;
  /** Section to open on first mount (e.g. `permissions` for "Add members or roles"). */
  initialSection?: ChannelSettingsSection;
}

const SECTION_LABELS: Record<ChannelSettingsSection, string> = {
  overview: "Overview",
  permissions: "Permissions",
  invites: "Invites",
  integrations: "Integrations",
};

const SECTIONS: { id: ChannelSettingsSection; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "permissions", label: "Permissions" },
  { id: "invites", label: "Invites" },
  { id: "integrations", label: "Integrations" },
];

export default function ChannelSettingsModal({
  channelId,
  serverId,
  isOpen,
  onClose,
  openTagCreatorOnMount = false,
  initialSection = "overview",
}: Props) {
  const [activeSection, setActiveSection] =
    useState<ChannelSettingsSection>(initialSection);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dirty, setDirtyState] = useState(false);
  const [shaking, setShaking] = useState(false);
  const router = useRouter();
  const { mutate } = useSWRConfig();

  const { data: channel } = useSWR<Channel>(
    isOpen ? CHANNEL_ENDPOINTS.detail(channelId) : null,
    fetcher,
  );

  const triggerShake = useCallback(() => {
    setShaking(true);
    window.setTimeout(() => setShaking(false), 600);
  }, []);

  const setDirty = useCallback((next: boolean) => {
    setDirtyState((prev) => (prev === next ? prev : next));
  }, []);

  const ctxValue = useMemo(
    () => ({ shaking, setDirty }),
    [shaking, setDirty],
  );

  const requestClose = useCallback(() => {
    if (dirty) {
      triggerShake();
      return;
    }
    onClose();
  }, [dirty, triggerShake, onClose]);

  const requestSectionChange = useCallback(
    (next: ChannelSettingsSection) => {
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

  // Reset to Overview every time the modal re-opens — matches Discord's behavior.
  useEffect(() => {
    if (isOpen) setActiveSection(initialSection);
  }, [isOpen, initialSection]);

  const handleDeleteConfirm = useCallback(async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await mutationFetcher(CHANNEL_ENDPOINTS.delete(channelId), {
        method: "DELETE",
      });
      await mutate(GUILD_ENDPOINTS.channels(serverId));
      setDeleteOpen(false);
      onClose();
      router.push(`/channels/${serverId}`);
    } finally {
      setDeleting(false);
    }
  }, [deleting, mutate, channelId, serverId, onClose, router]);

  if (!isOpen) return null;

  const isVoice = channel != null && VOICE_TYPES.has(channel.type);
  const ChannelIcon = isVoice ? VolumeIcon : HashtagIcon;
  const channelName = channel?.name ?? "";
  const groupLabel = isVoice ? "Voice Channels" : "Text Channels";

  // Sidebar mirrors ServerSettings' shape — same `.nav` / `.navItem` /
  // `.navItemActive` / `.navItemDanger` / `.navDivider` rhythm — with a
  // channel-icon-prefixed header in place of ServerSettings' server name.
  const sidebar = (
    <div className={styles.sidebarRegion}>
      <nav className={styles.nav} aria-label="Channel settings navigation">
        <div className={styles.navHeader}>
          <ChannelIcon
            className={styles.navHeaderIcon}
            width={16}
            height={16}
          />
          <span className={styles.navHeaderChannel}>{channelName}</span>
          <span className={styles.navHeaderGroup}>{groupLabel}</span>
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
          <span className={styles.navItemLabel}>Delete Channel</span>
          <TrashIcon
            className={styles.navItemTrailing}
            width={16}
            height={16}
          />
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
        ariaLabel={`${channelName} channel settings`}
        variant="fullscreen"
        sidebar={sidebar}
        modalClassName={shaking ? styles.shake : undefined}
      >
        <div className={styles.contentInner}>
          {channel && activeSection === "overview" &&
            (FORUM_TYPES.has(channel.type) ? (
              <ForumOverviewContent
                channel={channel}
                openTagCreatorOnMount={openTagCreatorOnMount}
              />
            ) : (
              <OverviewContent channel={channel} />
            ))}
          {channel && activeSection === "permissions" && (
            <PermissionsContent
              target={{ kind: "channel", id: channelId }}
              serverId={serverId}
              categoryId={channel.category_id}
            />
          )}
          {channel && activeSection === "invites" && (
            <InvitesContent channelId={channelId} />
          )}
          {channel && activeSection === "integrations" && (
            <IntegrationsContent channel={channel} />
          )}
          <h2 className={styles.srOnly}>{SECTION_LABELS[activeSection]}</h2>
        </div>

        <ConfirmDialog
          open={deleteOpen}
          title="Delete Channel"
          body={
            <span>
              Are you sure you want to delete{" "}
              <strong>#{channelName}</strong>? This cannot be undone.
            </span>
          }
          cancelLabel="Cancel"
          confirmLabel="Delete Channel"
          intent="danger"
          onCancel={() => !deleting && setDeleteOpen(false)}
          onConfirm={handleDeleteConfirm}
        />
      </SettingsModalShell>
    </ChannelSettingsProvider>
  );
}
