"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import ServerRail from "@/components/ServerRail/ServerRail";
import DMSidebar from "@/components/DMSidebar/DMSidebar";
import ServerChannelSidebar from "@/components/ServerChannelSidebar/ServerChannelSidebar";
import UserSettingsModal, { SettingsSection } from "@/components/UserSettingsModal/UserSettingsModal";
import { QuickSwitcherProvider } from "@/components/QuickSwitcher";
import TopBar from "@/components/TopBar";
import UserPanel from "@/components/UserPanel";
import { pushRecentChannel } from "@/lib/recentChannels";
import { useNavigationShortcuts } from "@/lib/useNavigationShortcuts";
import styles from "./AppView.module.css";

interface AppViewProps {
  children: React.ReactNode;
}

/** Parse `/channels/<serverId>/<channelId?>` into numeric ids (null for `@me`). */
function parseServerRoute(pathname: string | null): {
  serverId: number | null;
  channelId: number | null;
} {
  const segments = (pathname ?? "").split("/").filter(Boolean); // ["channels", "3", "15"]
  if (segments[0] !== "channels") return { serverId: null, channelId: null };
  const serverId = Number(segments[1]);
  const channelId = Number(segments[2]);
  return {
    serverId: Number.isFinite(serverId) && segments[1] !== "@me" ? serverId : null,
    channelId: Number.isFinite(channelId) ? channelId : null,
  };
}

export default function AppView({ children }: AppViewProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSection | undefined>(undefined);
  const [settingsProfileTab, setSettingsProfileTab] = useState<"main" | "per-server" | undefined>(undefined);
  const pathname = usePathname();
  const { serverId, channelId } = parseServerRoute(pathname);

  // Global navigation keybinds (servers / channels / unread / page-history /
  // DMs-toggle). Cmd+K (Quick Switcher) is handled by QuickSwitcherProvider.
  useNavigationShortcuts({ serverId, channelId });

  const openSettings = (section?: SettingsSection, profileTab?: "main" | "per-server") => {
    setSettingsInitialSection(section);
    setSettingsProfileTab(profileTab);
    setSettingsOpen(true);
  };

  // Open User Settings from anywhere via a global event — e.g. the chat author
  // menu's "Edit Per-server Profile" lands directly on Profiles › Per-server.
  useEffect(() => {
    function onOpen(e: Event) {
      const detail = (e as CustomEvent<{ section?: SettingsSection; profileTab?: "main" | "per-server" }>).detail;
      openSettings(detail?.section, detail?.profileTab);
    }
    window.addEventListener("discord:open-settings", onOpen as EventListener);
    return () => window.removeEventListener("discord:open-settings", onOpen as EventListener);
  }, []);

  // Track visited channels for the Quick Switcher's "Previous Channels" section.
  useEffect(() => {
    if (channelId !== null) pushRecentChannel(channelId);
  }, [channelId]);

  return (
    <QuickSwitcherProvider>
      <div className={styles.shell}>
        <TopBar />
        <div className={styles.body}>
          <ServerRail />
          <div className={styles.content}>
            {serverId !== null ? (
              <ServerChannelSidebar
                serverId={serverId}
                activeChannelId={channelId}
              />
            ) : (
              <DMSidebar />
            )}
            {children}
          </div>
          {/* User panel overlays the bottom-left of the layout (rail + sidebar)
              per Discord's TOON .s94 — rendered at body level so it can escape
              .content's overflow:hidden. The rail and sidebars reserve a 64px
              bottom strip so their last items stay visible. */}
          <UserPanel
            onSettingsClick={() => openSettings()}
            onEditProfileClick={() => openSettings("profile")}
            className={styles.userPanelOverlay}
          />
        </div>
        <UserSettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          initialSection={settingsInitialSection}
          initialProfileTab={settingsProfileTab}
        />
      </div>
    </QuickSwitcherProvider>
  );
}
