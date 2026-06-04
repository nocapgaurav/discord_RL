"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BoostIcon,
  InviteToServerIcon,
  ServerSettingsGearIcon,
  CreateChannelIcon,
  CreateCategoryIcon,
  CreateEventIcon,
  ActiveThreadsIcon,
  AppDirectoryIcon,
  NotificationSettingsBellIcon,
  PrivacySettingsShieldIcon,
  EditPerServerProfileIcon,
  MenuCheckIcon,
} from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import {
  useGuildNotifications,
  setGuildNotifLevel,
  setGuildNotifFlag,
  setHideMutedChannels,
  GUILD_NOTIF_LEVELS,
  NOTIF_FLAGS,
} from "@/lib/guildNotifications";
import ContextMenu, { type MenuItem as ContextMenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import styles from "./ServerActionsMenu.module.css";

interface Props {
  serverId: number;
  /**
   * Logical open state. `true` plays the enter animation, `false` plays the
   * exit animation (the parent keeps this mounted for the exit via
   * `useDelayedUnmount`).
   */
  open: boolean;
  /**
   * The header button that toggles this menu. Excluded from the outside-click
   * handler so clicking it while open closes (via its own onClick toggle)
   * instead of close-then-reopen racing.
   */
  triggerRef?: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Open Server Settings, optionally at a specific section id. */
  onOpenSettings: (section?: string) => void;
  onCreateChannel: () => void;
  onCreateCategory: () => void;
  /** Open the Invite to Server modal. */
  onInvite: () => void;
  /** Open the All Active Threads modal. */
  onActiveThreads: () => void;
  /** Show "Create Channel" / "Create Category" — needs Manage Channels. */
  canManageChannels: boolean;
  /** Show "Invite to Server" — needs Create Invite. */
  canInvite: boolean;
  /**
   * Show "Server Settings" — true if the user can open ANY settings section
   * (manage server / roles / kick / ban / expressions / audit log). Owners &
   * admins always pass via the parent's `has()` short-circuit.
   */
  canOpenSettings: boolean;
  /** Show "Active Threads" — needs Manage Threads (owner/admin pass). */
  canManageThreads: boolean;
}

/**
 * Server-name dropdown (opens when the server header name is clicked).
 *
 * Wired rows: Invite to Server, Server Settings, Create Channel / Category,
 * Active Threads (opens the All Active Threads modal), Notification Settings
 * (hover flyout — reuses the generic ContextMenu), Privacy Settings + Edit
 * Per-server Profile (open Server Settings → server profile), and the persisted
 * Hide Muted Channels toggle. Server Boost / Create Event / App Directory are
 * present for fidelity but disabled (no backing feature). Permission-gated rows
 * (invite / settings / create) hide for members who lack the capability.
 */
export default function ServerActionsMenu({
  serverId,
  open,
  triggerRef,
  onClose,
  onOpenSettings,
  onCreateChannel,
  onCreateCategory,
  onInvite,
  onActiveThreads,
  canManageChannels,
  canInvite,
  canOpenSettings,
  canManageThreads,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const notif = useGuildNotifications(serverId);
  // Notification Settings hover flyout — anchored to the row's viewport rect.
  const [notifAnchor, setNotifAnchor] = useState<DOMRect | null>(null);
  const notifCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Close on Escape (shared hook) + outside click. The flyout (a ContextMenu)
  // renders as a DOM descendant of `menuRef`, so clicking inside it doesn't
  // trip this outside-click handler.
  useEscapeKey(onClose);
  useEffect(() => {
    function handlePointer(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef?.current?.contains(target)) return; // toggle button handles itself
      if (menuRef.current && !menuRef.current.contains(target)) onClose();
    }
    document.addEventListener("mousedown", handlePointer);
    return () => document.removeEventListener("mousedown", handlePointer);
  }, [onClose, triggerRef]);

  // Clean up the flyout grace timer on unmount.
  useEffect(() => {
    return () => {
      if (notifCloseTimer.current) clearTimeout(notifCloseTimer.current);
    };
  }, []);

  const cancelNotifClose = () => {
    if (notifCloseTimer.current) {
      clearTimeout(notifCloseTimer.current);
      notifCloseTimer.current = null;
    }
  };
  const openNotif = (el: HTMLElement) => {
    cancelNotifClose();
    setNotifAnchor(el.getBoundingClientRect());
  };
  const scheduleNotifClose = () => {
    if (notifCloseTimer.current) clearTimeout(notifCloseTimer.current);
    notifCloseTimer.current = setTimeout(() => setNotifAnchor(null), 150);
  };

  // Notification Settings flyout content — identical to the server-rail
  // right-click menu (level radios + suppress-flag checkboxes), wired to the
  // same persisted store.
  const notifItems: ContextMenuItem[] = [
    ...GUILD_NOTIF_LEVELS.map((lvl) => ({
      label: lvl.label,
      radio: { selected: notif.level === lvl.value },
      onClick: () => {
        void setGuildNotifLevel(serverId, lvl.value);
        onClose();
      },
    })),
    ...NOTIF_FLAGS.map((f, i) => ({
      label: f.label,
      separator: i === 0,
      keepOpen: true,
      trailingNode: (
        <input type="checkbox" checked={notif[f.flag]} readOnly aria-label={f.label} />
      ),
      onClick: () => {
        void setGuildNotifFlag(serverId, f.flag, !notif[f.flag]);
      },
    })),
  ];

  return (
    <div
      ref={menuRef}
      className={`${styles.menu} ${open ? styles.menuOpen : styles.menuClosing}`}
      role="menu"
      aria-label="Server options"
    >
      {/* Group 1 — promoted Server Boost row (distinct bg, disabled) */}
      <div className={styles.group}>
        <button type="button" className={styles.boostRow} role="menuitem" disabled>
          <span className={styles.boostLabel}>Server Boost</span>
          <span className={styles.iconBox}>
            <BoostIcon width={20} height={20} />
          </span>
        </button>
      </div>

      <div className={styles.divider} aria-hidden="true" />

      {/* Group 2 — server management. Invite / Settings / Create rows are
          hidden for members lacking the matching permission. Create Event /
          App Directory are disabled (no backing feature). */}
      <div className={styles.group}>
        {canInvite && (
          <MenuItem
            label="Invite to Server"
            icon={<InviteToServerIcon />}
            onClick={() => {
              onClose();
              onInvite();
            }}
          />
        )}
        {canOpenSettings && (
          <MenuItem label="Server Settings" icon={<ServerSettingsGearIcon />} onClick={() => { onClose(); onOpenSettings(); }} />
        )}
        {canManageChannels && (
          <MenuItem label="Create Channel" icon={<CreateChannelIcon />} onClick={() => { onClose(); onCreateChannel(); }} />
        )}
        {canManageChannels && (
          <MenuItem label="Create Category" icon={<CreateCategoryIcon />} onClick={() => { onClose(); onCreateCategory(); }} />
        )}
        <MenuItem label="Create Event" icon={<CreateEventIcon />} disabled />
        {canManageThreads && (
          <MenuItem
            label="Active Threads"
            icon={<ActiveThreadsIcon />}
            onClick={() => {
              onClose();
              onActiveThreads();
            }}
          />
        )}
        <MenuItem label="App Directory" icon={<AppDirectoryIcon />} disabled />
      </div>

      <div className={styles.divider} aria-hidden="true" />

      {/* Group 3 — settings. Notification Settings opens a hover flyout. */}
      <div className={styles.group}>
        <div
          className={styles.flyoutAnchor}
          onMouseEnter={(e) => openNotif(e.currentTarget)}
          onMouseLeave={scheduleNotifClose}
        >
          <button
            type="button"
            className={styles.item}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={notifAnchor != null}
          >
            <span className={styles.itemLabel}>Notification Settings</span>
            <span className={styles.iconBox}>
              <NotificationSettingsBellIcon />
            </span>
          </button>
        </div>
        <MenuItem
          label="Privacy Settings"
          icon={<PrivacySettingsShieldIcon />}
          onClick={() => {
            onClose();
            onOpenSettings("server-profile");
          }}
        />
      </div>

      <div className={styles.divider} aria-hidden="true" />

      {/* Group 4 — per-server profile + hide-muted toggle (persisted) */}
      <div className={styles.group}>
        <MenuItem
          label="Edit Per-server Profile"
          icon={<EditPerServerProfileIcon />}
          onClick={() => {
            onClose();
            onOpenSettings("server-profile");
          }}
        />
        <button
          type="button"
          className={styles.item}
          role="menuitemcheckbox"
          aria-checked={notif.hideMutedChannels}
          onClick={() => void setHideMutedChannels(serverId, !notif.hideMutedChannels)}
        >
          <span className={styles.itemLabel}>Hide Muted Channels</span>
          <span className={styles.iconBox}>
            <span className={`${styles.checkbox} ${notif.hideMutedChannels ? styles.checkboxChecked : ""}`}>
              {notif.hideMutedChannels && (
                <MenuCheckIcon className={styles.checkboxMark} width={18} height={18} />
              )}
            </span>
          </span>
        </button>
      </div>

      {notifAnchor && (
        <ContextMenu
          x={notifAnchor.right + 8}
          y={notifAnchor.top - 8}
          items={notifItems}
          onClose={() => setNotifAnchor(null)}
          minWidth={220}
          onMouseEnter={cancelNotifClose}
          onMouseLeave={scheduleNotifClose}
        />
      )}
    </div>
  );
}

function MenuItem({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={styles.item}
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
    >
      <span className={styles.itemLabel}>{label}</span>
      <span className={styles.iconBox}>{icon}</span>
    </button>
  );
}
