"use client";

import React, { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { useReadState } from "@/lib/unread";
import { useCurrentUser } from "@/lib/useCurrentUser";
import {
  useGuildNotifications,
  applyGuildMute,
  clearGuildMute,
  setGuildNotifLevel,
  setHideMutedChannels,
  setGuildNotifFlag,
  MUTE_OPTIONS,
  GUILD_NOTIF_LEVELS,
  GUILD_NOTIF_LABEL,
  NOTIF_FLAGS,
} from "@/lib/guildNotifications";
import type { Guild } from "@/lib/discord";
import { useGuildPermissions } from "@/lib/usePermissions";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import ServerInviteModal from "@/components/ServerInviteModal";
import ServerSettingsModal, {
  NAV_GROUPS,
  NAV_PERMS,
} from "@/components/ServerSettingsModal";
import ContextMenu, { type MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";

interface Props {
  guild: Guild;
  /** Right-click position. */
  x: number;
  y: number;
  onClose: () => void;
}

/**
 * Server-rail right-click menu (Discord's guild context menu). Functional rows:
 * Mark As Read, Invite to Server, Server Settings, Leave Server. The remaining
 * rows (Mute / Notification Settings / Hide Muted / Privacy / Edit Profile /
 * Create Event) are rendered for fidelity but are inert for now — there is no
 * backend to persist them in this single-user instance.
 */
export default function GuildContextMenu({ guild, x, y, onClose }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { mutate } = useSWRConfig();
  const { ackGuild } = useReadState();
  const { userId } = useCurrentUser();
  const isOwner = userId != null && guild.owner_id === userId;
  // Effective permissions — gate the Server Settings submenu exactly like the
  // modal's own sidebar (same NAV_PERMS map), so each role sees only the
  // sections it can open.
  const perms = useGuildPermissions(guild.server_id);
  const canSeeSection = (id: string): boolean => {
    const req = NAV_PERMS[id];
    if (!req) return true;
    return Array.isArray(req) ? req.some((p) => perms.has(p)) : perms.has(req);
  };

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<string | undefined>(undefined);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  // "Invite to Server" needs the Create Invite permission (owner/admin pass).
  const canInvite = perms.has("create_invite");
  // The popup must stay MOUNTED while a modal/dialog it spawned is open — the
  // modal lives in this component's tree, so calling the parent `onClose`
  // (which unmounts us) would instantly destroy the modal. Instead we hide the
  // popup locally and only call the parent `onClose` once everything is done.
  const [popupOpen, setPopupOpen] = useState(true);
  // Live per-guild mute / notif-level / hide-muted state (persisted backend).
  const notif = useGuildNotifications(guild.server_id);

  async function leaveGuild() {
    // Only dismiss the UI after the DELETE actually succeeds — otherwise a
    // failed request would close the dialog while the user is still a member,
    // making it look like it worked.
    try {
      await mutationFetcher(GUILD_ENDPOINTS.leave(guild.server_id), {
        method: "DELETE",
      });
    } catch {
      // Keep the confirm dialog open so the user can retry.
      return;
    }
    setConfirmLeave(false);
    onClose();
    await mutate(GUILD_ENDPOINTS.list);
    // If we were viewing the guild we just left, bounce to the DM home.
    if (pathname?.startsWith(`/channels/${guild.server_id}`)) {
      router.push("/channels/@me");
    }
  }

  const items: MenuItem[] = [
    {
      label: "Mark As Read",
      onClick: () => {
        void ackGuild(guild.server_id);
        onClose();
      },
    },
    {
      label: "Invite to Server",
      separator: true,
      disabled: !canInvite,
      onClick: canInvite
        ? () => {
            setInviteOpen(true);
            setPopupOpen(false); // hide the popup; keep the modal mounted
          }
        : undefined,
    },
    notif.muted
      ? {
          label: "Unmute Server",
          separator: true,
          onClick: () => {
            void clearGuildMute(guild.server_id);
            onClose();
          },
        }
      : {
          label: "Mute Server",
          separator: true,
          submenu: MUTE_OPTIONS.map((opt) => ({
            label: opt.label,
            onClick: () => {
              void applyGuildMute(guild.server_id, opt);
              onClose();
            },
          })),
        },
    {
      label: "Notification Settings",
      sublabel: GUILD_NOTIF_LABEL[notif.level],
      submenu: [
        ...GUILD_NOTIF_LEVELS.map((lvl) => ({
          label: lvl.label,
          radio: { selected: notif.level === lvl.value },
          onClick: () => {
            void setGuildNotifLevel(guild.server_id, lvl.value);
            onClose();
          },
        })),
        ...NOTIF_FLAGS.map((f, i) => ({
          label: f.label,
          separator: i === 0,
          keepOpen: true,
          checkbox: { checked: notif[f.flag] },
          onClick: () => {
            void setGuildNotifFlag(guild.server_id, f.flag, !notif[f.flag]);
          },
        })),
      ],
    },
    {
      label: "Hide Muted Channels",
      separator: true,
      keepOpen: true,
      checkbox: { checked: notif.hideMutedChannels },
      onClick: () => {
        void setHideMutedChannels(guild.server_id, !notif.hideMutedChannels);
      },
    },
  ];

  // Server Settings — only when the current user can reach any settings section.
  // Owner always can; for non-owners we let the modal itself gate sections.
  const openSettings = (section: string) => {
    setSettingsSection(section);
    setSettingsOpen(true);
    setPopupOpen(false); // hide the menu popup but keep the modal mounted
  };
  // Build the Server Settings submenu from the modal's own nav, filtered to the
  // sections this user's role can see (mirrors the modal sidebar). Not-yet-built
  // sections (`disabled`) and the external App Directory render inert but listed.
  const settingsSubmenu: MenuItem[] = NAV_GROUPS.flatMap((group) =>
    group.items
      .filter((it) => canSeeSection(it.id))
      .map((it) => ({
        label: it.label,
        external: it.external,
        disabled: it.disabled,
        onClick: it.disabled ? undefined : () => openSettings(it.id),
      })),
  );
  if (settingsSubmenu.length > 0) {
    items.push({
      label: "Server Settings",
      separator: true,
      submenu: settingsSubmenu,
    });
  }
  items.push({
    label: "Privacy Settings",
    // No dedicated privacy section — open Server Settings at its default tab.
    onClick: () => openSettings("server-profile"),
  });
  items.push({
    label: "Edit Per-server Profile",
    // Nearest existing editor is the server's profile section.
    onClick: () => openSettings("server-profile"),
  });
  items.push({
    label: "Create Event",
    separator: true,
    disabled: true,
  });

  // Leave Server — owners can't leave (must transfer / delete the guild).
  items.push({
    label: "Leave Server",
    danger: true,
    separator: true,
    disabled: isOwner,
    onClick: isOwner
      ? undefined
      : () => {
          setConfirmLeave(true);
          setPopupOpen(false); // hide the popup; keep the dialog mounted
        },
  });

  return (
    <>
      {popupOpen && (
        <ContextMenu x={x} y={y} items={items} onClose={onClose} minWidth={220} />
      )}
      {inviteOpen && (
        <ServerInviteModal
          guildId={guild.server_id}
          guildName={guild.name}
          systemChannelId={guild.system_channel_id ?? null}
          onClose={() => {
            setInviteOpen(false);
            onClose(); // fully dismiss now that the modal is closed
          }}
        />
      )}
      <ServerSettingsModal
        serverId={guild.server_id}
        isOpen={settingsOpen}
        initialSection={settingsSection}
        onClose={() => {
          setSettingsOpen(false);
          onClose(); // fully dismiss now that the modal is closed
        }}
      />
      <ConfirmDialog
        open={confirmLeave}
        title={`Leave '${guild.name}'`}
        body={
          <>
            Are you sure you want to leave <strong>{guild.name}</strong>? You
            won&apos;t be able to rejoin this server unless you are re-invited.
          </>
        }
        confirmLabel="Leave Server"
        intent="danger"
        onConfirm={() => void leaveGuild()}
        onCancel={() => {
          setConfirmLeave(false);
          onClose();
        }}
      />
    </>
  );
}
