"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import { useGuildPermissions } from "@/lib/usePermissions";
import { ExternalLinkIcon, DeleteServerIcon } from "@/components/icons";
import SettingsModalShell from "@/components/common/SettingsModalShell";
import DeleteServerModal from "./DeleteServerModal";
import ServerProfileSection from "./ServerProfileSection";
import ServerTagSection from "./ServerTagSection";
import EngagementSection from "./EngagementSection";
import BoostPerksSection from "./BoostPerksSection";
import EmojiSection from "./EmojiSection";
import StickersSection from "./StickersSection";
import SoundboardSection from "./SoundboardSection";
import BansSection from "./sections/Bans";
import MembersSection from "./sections/Members";
import RolesSection from "./sections/Roles";
import InvitesSection from "./sections/Invites";
import styles from "./ServerSettingsModal.module.css";

export interface Guild {
  server_id: number;
  owner_id: number;
  name: string;
  description: string | null;
  icon_url: string | null;
  banner_url: string | null;
  banner_swatch_index: number;
  private_profile: boolean;
  system_channel_id: number | null;
  system_channel_flags: number;
  default_message_notifications: string;
  /** Server-wide "Pause Invites" toggle — when true, all invites are suspended. */
  invites_paused: boolean;
  /** 0 = no boost; tiers 1/2/3 unlock more emoji / sticker / sound slots. */
  boost_level: number;
  created_at: string;
}

interface Props {
  serverId: number;
  isOpen: boolean;
  onClose: () => void;
  /** Section to open on first render (e.g. deep-linked from the server-rail
   *  right-click "Server Settings ›" submenu). Defaults to "server-profile". */
  initialSection?: Section;
  /** When set (with `initialSection="members"`), the Members tab opens the Mod
   *  View panel for this member — used by the user right-click "Open in Mod View". */
  initialModViewUserId?: number | null;
}

export type Section = string;

export interface NavItem {
  id: Section;
  label: string;
  external?: boolean;
  disabled?: boolean;
}

export interface NavGroup {
  title: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: null,
    items: [
      { id: "server-profile", label: "Server Profile" },
      { id: "server-tag", label: "Server Tag", disabled: true },
      { id: "engagement", label: "Engagement" },
      { id: "boost-perks", label: "Boost Perks", disabled: true },
    ],
  },
  {
    title: "Expression",
    items: [
      { id: "emoji", label: "Emoji" },
      { id: "stickers", label: "Stickers" },
      { id: "soundboard", label: "Soundboard", disabled: true },
    ],
  },
  {
    title: "People",
    items: [
      { id: "members", label: "Members" },
      { id: "roles", label: "Roles" },
      { id: "invites", label: "Invites" },
      { id: "access", label: "Access", disabled: true },
    ],
  },
  {
    title: "Apps",
    items: [
      { id: "integrations", label: "Integrations", disabled: true },
      { id: "app-directory", label: "App Directory", external: true, disabled: true },
    ],
  },
  {
    title: "Moderation",
    items: [
      { id: "safety-setup", label: "Safety Setup", disabled: true },
      { id: "audit-log", label: "Audit Log", disabled: true },
      { id: "bans", label: "Bans" },
      { id: "automod", label: "AutoMod", disabled: true },
    ],
  },
];

const SECTION_LABELS: Record<string, string> = Object.fromEntries(
  NAV_GROUPS.flatMap((g) => g.items).map((i) => [i.id, i.label]),
);

/** Permission required to see each settings section. Array = any-of. Sections
 *  not listed are always visible. "Delete Server" is owner-only (handled
 *  separately). See docs/PERMISSIONS.md §6. */
export const NAV_PERMS: Record<string, string | string[]> = {
  "server-profile": "manage_server",
  "server-tag": "manage_server",
  engagement: "manage_server",
  "boost-perks": "manage_server",
  emoji: "manage_expressions",
  stickers: "manage_expressions",
  soundboard: "manage_expressions",
  members: ["kick_members", "ban_members", "manage_nicknames", "manage_roles"],
  roles: "manage_roles",
  invites: "manage_server",
  access: "manage_roles",
  integrations: "manage_server",
  "app-directory": "manage_server",
  "safety-setup": "manage_server",
  "audit-log": "view_audit_log",
  bans: "ban_members",
  automod: "manage_server",
};

export default function ServerSettingsModal({ serverId, isOpen, onClose, initialSection, initialModViewUserId }: Props) {
  const [activeSection, setActiveSection] = useState<Section>(
    initialSection ?? "server-profile",
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();
  const { mutate: globalMutate } = useSWRConfig();
  const { data: guild } = useSWR<Guild>(
    isOpen ? GUILD_ENDPOINTS.detail(serverId) : null,
    fetcher,
  );
  const { data: me } = useSWR<{ user_id: number }>(
    isOpen ? USER_ENDPOINTS.me : null,
    fetcher,
  );
  // Only the server owner can delete the server.
  const isOwner = guild != null && me != null && guild.owner_id === me.user_id;

  // Gate settings sections by the current user's effective permissions.
  const perms = useGuildPermissions(isOpen ? serverId : null);
  const hasPerm = perms.has;
  const permsLoading = perms.isLoading;
  const canSee = (id: Section): boolean => {
    const req = NAV_PERMS[id];
    if (!req) return true;
    return Array.isArray(req) ? req.some((p) => hasPerm(p)) : hasPerm(req);
  };
  // Jump to the requested section each time the modal opens (the instance is
  // reused, so re-snap on the open transition — deep-link from the server menu).
  // When opened without a target section, reset to the default rather than
  // retaining whatever section a previous open left behind.
  useEffect(() => {
    if (isOpen) setActiveSection(initialSection ?? "server-profile");
  }, [isOpen, initialSection]);
  // If the active section becomes inaccessible once perms resolve, fall back to
  // the first section the user can actually open.
  useEffect(() => {
    if (permsLoading) return;
    const sees = (id: Section): boolean => {
      const req = NAV_PERMS[id];
      if (!req) return true;
      return Array.isArray(req) ? req.some((p) => hasPerm(p)) : hasPerm(req);
    };
    if (sees(activeSection)) return;
    const firstVisible = NAV_GROUPS.flatMap((g) => g.items).find(
      (i) => !i.disabled && sees(i.id),
    );
    if (firstVisible) setActiveSection(firstVisible.id);
  }, [hasPerm, permsLoading, activeSection]);

  async function handleDeleteServer() {
    if (deleting) return;
    setDeleting(true);
    try {
      await mutationFetcher(GUILD_ENDPOINTS.detail(serverId), { method: "DELETE" });
      // Refresh the server rail, close everything, and leave the dead route.
      await globalMutate(GUILD_ENDPOINTS.list);
      setDeleteOpen(false);
      onClose();
      router.push("/channels/@me");
    } finally {
      setDeleting(false);
    }
  }

  if (!isOpen) return null;

  const sidebar = (
    <div className={styles.sidebarRegion}>
      <nav className={styles.nav} aria-label="Server settings navigation">
          <div className={styles.navServerName}>{guild?.name ?? " "}</div>

          {NAV_GROUPS.map((group, gi) => {
            const items = group.items.filter((item) => canSee(item.id));
            if (items.length === 0) return null;
            return (
              <React.Fragment key={group.title ?? `group-${gi}`}>
                {group.title && <div className={styles.navGroupLabel}>{group.title}</div>}
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`${styles.navItem} ${activeSection === item.id ? styles.navItemActive : ""}`}
                    onClick={item.disabled ? undefined : () => setActiveSection(item.id)}
                    aria-pressed={activeSection === item.id}
                    disabled={item.disabled}
                    aria-disabled={item.disabled}
                    title={item.disabled ? "Coming soon" : undefined}
                  >
                    <span className={styles.navItemLabel}>{item.label}</span>
                    {item.external && <ExternalLinkIcon className={styles.navItemTrailing} width={16} height={16} />}
                  </button>
                ))}
                <div className={styles.navDivider} aria-hidden="true" />
              </React.Fragment>
            );
          })}

          <button
            type="button"
            className={styles.navItem}
            disabled
            aria-disabled="true"
            title="Coming soon"
          >
            <span className={styles.navItemLabel}>Enable Community</span>
          </button>
          <div className={styles.navDivider} aria-hidden="true" />
          <button
            type="button"
            className={styles.navItem}
            disabled
            aria-disabled="true"
            title="Coming soon"
          >
            <span className={styles.navItemLabel}>Server Template</span>
          </button>
          {isOwner && (
            <button type="button" className={styles.navItemDanger} onClick={() => setDeleteOpen(true)}>
              <span className={styles.navItemLabel}>Delete Server</span>
              <DeleteServerIcon className={styles.navItemTrailing} width={16} height={16} />
            </button>
          )}

          {/* Breathing room at the bottom of the scroll area (~3 rows). */}
          <div className={styles.navBottomSpacer} aria-hidden="true" />
        </nav>
      </div>
  );

  return (
    <SettingsModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Server Settings"
      variant="fullscreen"
      sidebar={sidebar}
    >
      {guild && activeSection === "server-profile" && canSee("server-profile") && (
        <ServerProfileSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "server-tag" && canSee("server-tag") && (
        <ServerTagSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "engagement" && canSee("engagement") && (
        <EngagementSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "boost-perks" && canSee("boost-perks") && (
        <BoostPerksSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "emoji" && canSee("emoji") && (
        <EmojiSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "stickers" && canSee("stickers") && (
        <StickersSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "soundboard" && canSee("soundboard") && (
        <SoundboardSection guild={guild} serverId={serverId} />
      )}
      {guild && activeSection === "bans" && canSee("bans") && <BansSection guildId={serverId} />}
      {activeSection === "members" && canSee("members") && (
        <MembersSection guildId={serverId} initialModViewUserId={initialModViewUserId} />
      )}
      {activeSection === "roles" && canSee("roles") && <RolesSection guildId={serverId} />}
      {guild && activeSection === "invites" && canSee("invites") && (
        <InvitesSection
          guildId={serverId}
          guildName={guild.name}
          invitesPaused={guild.invites_paused}
          systemChannelId={guild.system_channel_id}
        />
      )}
      {![
        "server-profile",
        "server-tag",
        "engagement",
        "boost-perks",
        "emoji",
        "stickers",
        "soundboard",
        "bans",
        "members",
        "roles",
        "invites",
      ].includes(activeSection) && (
        <div className={styles.placeholder}>
          <h2 className={styles.sectionHeading}>{SECTION_LABELS[activeSection] ?? "Coming soon"}</h2>
          <p className={styles.placeholderText}>This section isn’t implemented yet.</p>
        </div>
      )}

      <DeleteServerModal
        open={deleteOpen}
        serverName={guild?.name ?? ""}
        deleting={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={handleDeleteServer}
      />
    </SettingsModalShell>
  );
}
