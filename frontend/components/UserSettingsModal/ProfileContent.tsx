"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS, USER_PROFILE_ENDPOINTS, GUILD_ENDPOINTS } from "@/api/endpoints";
import { EmojiIcon, PlusCircleIcon, ChevronDownIcon } from "@/components/icons";
import Avatar from "@/components/common/Avatar";
import AvatarPickerModal from "@/components/AvatarPickerModal";
import SetStatusModal from "@/components/SetStatusModal";
import BannerColorPicker from "@/components/common/BannerColorPicker";
import NitroUpsellSection from "./NitroUpsellSection";
import { statusColor } from "@/lib/statusColor";
import styles from "./ProfileContent.module.css";

/* ── Types ──────────────────────────────────────────────────────────────── */
interface UserData {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  banner_color: string | null;
  bio: string | null;
  pronouns: string | null;
  status: string;
  show_legacy_badge: boolean;
  server_tag_guild_id: number | null;
}

interface GuildData {
  server_id: number;
  name: string;
  icon_url: string | null;
}

interface GuildMember {
  member_id: number;
  server_id: number;
  user_id: number;
  nickname: string | null;
  pronouns: string | null;
  bio: string | null;
  avatar_url: string | null;
  joined_at: string;
  pending_verification: number;
  join_method: string | null;
}

type TabId = "main" | "per-server";

interface Props {
  user: UserData;
  /** Which tab to open on first mount (e.g. "per-server" from the chat
   *  "Edit Per-server Profile" action). Defaults to the Main Profile tab. */
  initialTab?: TabId;
}

/* ── Main component ──────────────────────────────────────────────────────── */
export default function ProfileContent({ user, initialTab }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>(initialTab ?? "main");
  const { mutate: mutateUser } = useSWR<UserData>(USER_ENDPOINTS.me, fetcher);

  function triggerMutate() {
    void mutateUser();
  }

  return (
    <div className={styles.profileWrapper}>
      <div className={styles.tabBar}>
        <button
          className={`${styles.tab} ${activeTab === "main" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("main")}
        >
          Main Profile
        </button>
        <button
          className={`${styles.tab} ${activeTab === "per-server" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("per-server")}
        >
          Per-server Profiles
        </button>
      </div>

      {activeTab === "main" && (
        <MainProfileTab user={user} mutateUser={triggerMutate} />
      )}
      {activeTab === "per-server" && (
        <PerServerProfileTab user={user} mutateUser={triggerMutate} />
      )}
    </div>
  );
}

/* ── Main Profile tab ────────────────────────────────────────────────────── */
interface MainProfileTabProps {
  user: UserData;
  mutateUser: () => void;
}

function MainProfileTab({ user, mutateUser }: MainProfileTabProps) {
  const [displayName, setDisplayName] = useState(user.display_name ?? "");
  const [pronouns, setPronouns] = useState(user.pronouns ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [bannerColor, setBannerColor] = useState(user.banner_color ?? "#ec449c");
  const [showLegacyBadge, setShowLegacyBadge] = useState(user.show_legacy_badge);
  const [serverTagGuildId, setServerTagGuildId] = useState<number | null>(
    user.server_tag_guild_id
  );
  const [saving, setSaving] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [bannerPickerOpen, setBannerPickerOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);

  // Deferred upload — Apply in picker stores blob locally; Save uploads; Reset discards.
  const [pendingAvatarBlob, setPendingAvatarBlob] = useState<Blob | null>(null);
  const [pendingAvatarUrl, setPendingAvatarUrl] = useState<string | null>(null);
  const [pendingBannerBlob, setPendingBannerBlob] = useState<Blob | null>(null);
  const [pendingBannerUrl, setPendingBannerUrl] = useState<string | null>(null);

  // Revoke any pending object URLs when the tab unmounts.
  useEffect(() => {
    return () => {
      if (pendingAvatarUrl) URL.revokeObjectURL(pendingAvatarUrl);
      if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
    };
  }, [pendingAvatarUrl, pendingBannerUrl]);

  const { data: guilds } = useSWR<GuildData[]>(GUILD_ENDPOINTS.list, fetcher);

  const isDirty =
    pendingAvatarBlob !== null ||
    pendingBannerBlob !== null ||
    (displayName !== (user.display_name ?? "")) ||
    (pronouns !== (user.pronouns ?? "")) ||
    (bio !== (user.bio ?? "")) ||
    (bannerColor !== (user.banner_color ?? "#ec449c")) ||
    showLegacyBadge !== user.show_legacy_badge ||
    serverTagGuildId !== user.server_tag_guild_id;

  function handleAvatarPicked(blob: Blob, objUrl: string) {
    if (pendingAvatarUrl) URL.revokeObjectURL(pendingAvatarUrl);
    setPendingAvatarBlob(blob);
    setPendingAvatarUrl(objUrl);
  }

  function handleBannerPicked(blob: Blob, objUrl: string) {
    if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
    setPendingBannerBlob(blob);
    setPendingBannerUrl(objUrl);
  }

  // Called by the SaveBar "Reset" button — discards pending uploads and reverts fields.
  function handleSaveBarReset() {
    setDisplayName(user.display_name ?? "");
    setPronouns(user.pronouns ?? "");
    setBio(user.bio ?? "");
    setBannerColor(user.banner_color ?? "#ec449c");
    setShowLegacyBadge(user.show_legacy_badge);
    setServerTagGuildId(user.server_tag_guild_id);
    if (pendingAvatarUrl) URL.revokeObjectURL(pendingAvatarUrl);
    if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
    setPendingAvatarBlob(null);
    setPendingAvatarUrl(null);
    setPendingBannerBlob(null);
    setPendingBannerUrl(null);
  }

  async function handleSave() {
    setSaving(true);
    try {
      if (pendingAvatarBlob) {
        const fd = new FormData();
        fd.append("file", new File([pendingAvatarBlob], "avatar.png", { type: "image/png" }));
        await mutationFetcher(USER_ENDPOINTS.avatar, { method: "POST", body: fd });
      }
      if (pendingBannerBlob) {
        const fd = new FormData();
        fd.append("file", new File([pendingBannerBlob], "banner.png", { type: "image/png" }));
        await mutationFetcher(USER_ENDPOINTS.banner, { method: "POST", body: fd });
      }
      await mutationFetcher(USER_ENDPOINTS.me, {
        method: "PATCH",
        body: {
          display_name: displayName || null,
          pronouns: pronouns || null,
          bio: bio || null,
          banner_color: bannerColor || null,
        },
      });
      await mutationFetcher(USER_PROFILE_ENDPOINTS.me, {
        method: "PATCH",
        body: {
          show_legacy_badge: showLegacyBadge,
          server_tag_guild_id: serverTagGuildId,
        },
      });
      await mutate(USER_PROFILE_ENDPOINTS.me);
      if (pendingAvatarUrl) URL.revokeObjectURL(pendingAvatarUrl);
      if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
      setPendingAvatarBlob(null);
      setPendingAvatarUrl(null);
      setPendingBannerBlob(null);
      setPendingBannerUrl(null);
      mutateUser();

      // Avatar / banner / display_name / pronouns / bio are also embedded in
      // member-list and message payloads served from separate SWR caches. Pattern-
      // invalidate every cached key under /members and /messages so the new
      // avatar appears in the member roster, per-server card, and message authors.
      await mutate(
        (key) =>
          typeof key === "string" &&
          (key.includes("/members") || key.includes("/messages")),
        undefined,
        { revalidate: true },
      );
    } finally {
      setSaving(false);
    }
  }

  const previewName = displayName || user.username;
  const BIO_MAX = 190;

  return (
    <>
      <AvatarPickerModal
        isOpen={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        onSuccess={handleAvatarPicked}
        currentAvatarUrl={pendingAvatarUrl ?? user.avatar_url}
        displayName={user.display_name ?? user.username}
      />
      <AvatarPickerModal
        variant="banner"
        isOpen={bannerPickerOpen}
        onClose={() => setBannerPickerOpen(false)}
        onSuccess={handleBannerPicked}
        currentAvatarUrl={pendingAvatarUrl ?? user.avatar_url}
        displayName={user.display_name ?? user.username}
      />
      <SetStatusModal
        isOpen={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        user={user}
      />

      {/* Promo banner */}
      <div className={styles.promoBanner}>
        <div className={styles.promoBannerText}>
          <div className={styles.promoBannerTitle}>Give your profile a fresh look</div>
          <div className={styles.promoBannerDesc}>
            Check out the latest avatar decorations, profile effects, and nameplates and collect
            your favorite styles.
          </div>
        </div>
        <button className={styles.promoBannerBtn} disabled>
          Go to Shop
        </button>
      </div>

      <div className={styles.grid}>
        {/* ── Form column ── */}
        <div className={styles.formCol}>
          {/* Display Name */}
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="prof-display-name">
              Display Name
            </label>
            <input
              id="prof-display-name"
              className={styles.fieldInput}
              type="text"
              maxLength={32}
              placeholder={user.username}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>

          {/* Pronouns */}
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="prof-pronouns">
              Pronouns
            </label>
            <input
              id="prof-pronouns"
              className={styles.fieldInput}
              type="text"
              maxLength={40}
              placeholder="Add your pronouns"
              value={pronouns}
              onChange={(e) => setPronouns(e.target.value)}
            />
          </div>

          {/* Profile Widgets */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Profile Widgets</div>
            <div className={styles.btnRow}>
              <button className={styles.btnPrimary} disabled>
                Add Widgets
              </button>
            </div>
          </div>

          {/* Avatar */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Avatar</div>
            <div className={styles.btnRow}>
              <button
                className={styles.btnPrimary}
                onClick={() => setAvatarPickerOpen(true)}
              >
                Change Avatar
              </button>
            </div>
          </div>

          {/* Avatar Decoration */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Avatar Decoration</div>
            <div className={styles.btnRow}>
              <button className={styles.btnPrimary} disabled>
                Change Decoration
              </button>
            </div>
          </div>

          {/* Nameplate */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Nameplate</div>
            <div className={styles.btnRow}>
              <button className={styles.btnPrimary} disabled>
                Change Nameplate
              </button>
            </div>
          </div>

          {/* Profile Effect */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Profile Effect</div>
            <div className={styles.btnRow}>
              <button className={styles.btnPrimary} disabled>
                Change Effect
              </button>
            </div>
          </div>

          {/* Banner Color */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Banner Color</div>
            <BannerColorPicker color={bannerColor} onChange={setBannerColor} />
          </div>

          {/* Bio */}
          <div className={styles.fieldGroup}>
            <div className={styles.fieldLabel}>Bio</div>
            <div className={styles.fieldSubText}>
              You can use markdown and links if you&apos;d like.
            </div>
            <div className={styles.textareaWrap}>
              <textarea
                className={styles.fieldTextarea}
                maxLength={BIO_MAX}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                aria-label="Bio"
              />
              <span className={styles.textareaEmoji}>
                <EmojiIcon width={18} height={18} />
              </span>
              <span
                className={`${styles.textareaCharCount} ${bio.length >= BIO_MAX ? styles.charCountOver : ""}`}
              >
                {BIO_MAX - bio.length}
              </span>
            </div>
          </div>

          {/* Server Tag — intentionally disabled (dimmed + non-interactive). */}
          <div className={`${styles.fieldGroup} ${styles.serverTagDisabled}`}>
            <label className={styles.fieldLabel} htmlFor="prof-server-tag">
              Server Tag
            </label>
            <div className={styles.fieldSubText}>
              Choose a server tag to rep next to your name across Discord.
            </div>
            <select
              id="prof-server-tag"
              className={styles.fieldSelect}
              value={serverTagGuildId ?? ""}
              disabled
              onChange={(e) =>
                setServerTagGuildId(e.target.value ? Number(e.target.value) : null)
              }
            >
              <option value="">Select...</option>
              {(guilds ?? []).map((g) => (
                <option key={g.server_id} value={g.server_id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

        </div>

        {/* ── Preview column ── */}
        <div className={styles.previewCol}>
          <div>
            <div className={styles.previewLabel}>Preview</div>
            <ProfilePreviewCard
              displayName={previewName}
              username={user.username}
              pronouns={pronouns}
              bio={bio}
              userId={user.user_id}
              avatarUrl={pendingAvatarUrl ?? user.avatar_url}
              bannerUrl={pendingBannerUrl ?? user.banner_url}
              bannerColor={bannerColor}
              showLegacyBadge={showLegacyBadge}
              status={user.status}
              onChangeAvatar={() => setAvatarPickerOpen(true)}
              onChangeBanner={() => setBannerPickerOpen(true)}
              onAddStatus={() => setStatusModalOpen(true)}
            />
          </div>
          <div>
            <div className={styles.nameplateLabel}>Nameplate</div>
            <div className={styles.nameplateRow}>
              <div className={styles.nameplateAvatar}>
                <Avatar
                  src={pendingAvatarUrl ?? user.avatar_url}
                  alt={previewName}
                  size={32}
                  seed={user.user_id}
                />
              </div>
              <span className={styles.nameplateUsername}>{previewName}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Below-grid: Legacy Badge + Nitro (full width) ── */}
      <div className={styles.dividerLine} />

      <div className={styles.toggleRow}>
        <div className={styles.toggleLeft}>
          <div className={styles.toggleTitle}>Legacy Username Badge</div>
          <div className={styles.toggleDesc}>
            Display {user.username} on your profile.
          </div>
        </div>
        <label className={styles.toggleLabel}>
          <input
            type="checkbox"
            className={styles.toggleInput}
            checked={showLegacyBadge}
            onChange={(e) => setShowLegacyBadge(e.target.checked)}
          />
          <span className={styles.toggleSlider} />
        </label>
      </div>

      <div className={styles.dividerLine} />

      <NitroUpsellSection />

      {isDirty && <SaveBar onReset={handleSaveBarReset} onSave={handleSave} saving={saving} />}
    </>
  );
}

/* ── Per-server Profiles tab ─────────────────────────────────────────────── */
interface PerServerProfileTabProps {
  user: UserData;
  mutateUser: () => void;
}

function PerServerProfileTab({ user, mutateUser }: PerServerProfileTabProps) {
  const { data: guilds } = useSWR<GuildData[]>(GUILD_ENDPOINTS.list, fetcher);
  const [selectedGuildId, setSelectedGuildId] = useState<number | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [nickname, setNickname] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [bio, setBio] = useState("");
  const [origNickname, setOrigNickname] = useState("");
  const [origPronouns, setOrigPronouns] = useState("");
  const [origBio, setOrigBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [bannerPickerOpen, setBannerPickerOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [pendingBannerBlob, setPendingBannerBlob] = useState<Blob | null>(null);
  const [pendingBannerUrl, setPendingBannerUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
    };
  }, [pendingBannerUrl]);

  function handleBannerPicked(blob: Blob, objUrl: string) {
    if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
    setPendingBannerBlob(blob);
    setPendingBannerUrl(objUrl);
  }

  // Auto-select first guild when list loads (mirrors Discord behaviour)
  useEffect(() => {
    if (guilds && guilds.length > 0 && selectedGuildId === null) {
      setSelectedGuildId(guilds[0].server_id);
    }
  }, [guilds, selectedGuildId]);

  const selectedGuild = (guilds ?? []).find((g) => g.server_id === selectedGuildId);

  const { data: memberData } = useSWR<GuildMember>(
    selectedGuildId ? GUILD_ENDPOINTS.memberMe(selectedGuildId) : null,
    fetcher
  );

  useEffect(() => {
    if (memberData) {
      const nick = memberData.nickname ?? "";
      const pron = memberData.pronouns ?? "";
      const b = memberData.bio ?? "";
      setNickname(nick);
      setPronouns(pron);
      setBio(b);
      setOrigNickname(nick);
      setOrigPronouns(pron);
      setOrigBio(b);
    }
  }, [memberData]);

  useEffect(() => {
    if (!dropdownOpen) return;
    function handleOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [dropdownOpen]);

  const isDirty =
    pendingBannerBlob !== null ||
    nickname !== origNickname ||
    pronouns !== origPronouns ||
    bio !== origBio;

  function handleSelectGuild(guildId: number) {
    setSelectedGuildId(guildId);
    setDropdownOpen(false);
    setNickname("");
    setPronouns("");
    setBio("");
    setOrigNickname("");
    setOrigPronouns("");
    setOrigBio("");
  }

  async function handleSave() {
    if (!selectedGuildId) return;
    setSaving(true);
    try {
      if (pendingBannerBlob) {
        // TODO: per-server banner upload requires a server-scoped media endpoint that
        // does not exist yet. Posting to USER_ENDPOINTS.banner here would overwrite
        // the account-wide banner, so we skip the upload until the endpoint lands.
        // The pendingBannerBlob state and UI flow are preserved so the preview still
        // works; the blob is cleared below once the rest of the save succeeds.
        console.warn(
          "[PerServerProfileTab] Per-server banner upload skipped — no server-scoped banner endpoint available yet."
        );
      }
      await mutationFetcher(GUILD_ENDPOINTS.memberMe(selectedGuildId), {
        method: "PATCH",
        body: {
          nickname: nickname || null,
          pronouns: pronouns || null,
          bio: bio || null,
        },
      });
      if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
      setPendingBannerBlob(null);
      setPendingBannerUrl(null);
      setOrigNickname(nickname);
      setOrigPronouns(pronouns);
      setOrigBio(bio);
      await mutate(GUILD_ENDPOINTS.memberMe(selectedGuildId));
      mutateUser();

      // Per-server nickname / pronouns / bio appear in the member roster and
      // every message payload from this guild's channels. Pattern-invalidate so
      // the right-pane member list and visible messages pick up the change.
      await mutate(
        (key) =>
          typeof key === "string" &&
          (key.includes("/members") || key.includes("/messages")),
        undefined,
        { revalidate: true },
      );
    } finally {
      setSaving(false);
    }
  }

  const previewName = nickname || user.display_name || user.username;

  return (
    <div>
      <AvatarPickerModal
        variant="banner"
        isOpen={bannerPickerOpen}
        onClose={() => setBannerPickerOpen(false)}
        onSuccess={handleBannerPicked}
        currentAvatarUrl={user.avatar_url}
        displayName={user.display_name ?? user.username}
      />
      <SetStatusModal
        isOpen={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        user={user}
      />

      <div className={styles.perServerDesc}>
        Show who you are with different profiles for each of your servers.{" "}
        <span className={styles.nitroLink}>Learn more about per-server profiles</span>
      </div>

      {/* ── Choose a Server — full-width section above the grid (per real Discord .s22) ── */}
      <div className={styles.perServerChooseWrap}>
        <div className={styles.perServerLabel}>Choose a Server</div>
        <div className={styles.serverDropdownWrap} ref={dropdownRef}>
          <button
            className={`${styles.serverDropdownTrigger} ${dropdownOpen ? styles.serverDropdownTriggerOpen : ""}`}
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
          >
            {selectedGuild ? (
              <>
                <span className={styles.serverIconWrap}>
                  <ServerIcon name={selectedGuild.name} iconUrl={selectedGuild.icon_url} />
                </span>
                <span>{selectedGuild.name}</span>
              </>
            ) : (
              <span className={styles.serverDropdownPlaceholder}>Select a server…</span>
            )}
            <ChevronDownIcon
              width={16}
              height={16}
              className={`${styles.serverDropdownChevron} ${dropdownOpen ? styles.serverDropdownChevronOpen : ""}`}
            />
          </button>

          {dropdownOpen && (
            <div className={styles.serverDropdownMenu}>
              {(guilds ?? []).map((g) => (
                <button
                  key={g.server_id}
                  className={`${styles.serverDropdownItem} ${g.server_id === selectedGuildId ? styles.serverDropdownItemActive : ""}`}
                  type="button"
                  onClick={() => handleSelectGuild(g.server_id)}
                >
                  <span className={styles.serverIconWrap}>
                    <ServerIcon name={g.name} iconUrl={g.icon_url} />
                  </span>
                  {g.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className={styles.perServerGrid}>
        {/* ── Form column ── */}
        <div className={styles.formCol}>
          {selectedGuildId && (
            <>
              {/* Server Nickname */}
              <div className={styles.fieldGroup}>
                <label className={styles.perServerLabel} htmlFor="per-server-nickname">
                  Server Nickname
                </label>
                <input
                  id="per-server-nickname"
                  className={styles.fieldInput}
                  type="text"
                  maxLength={32}
                  placeholder={user.display_name ?? user.username}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </div>

              {/* Pronouns */}
              <div className={styles.fieldGroup}>
                <label className={styles.perServerLabel} htmlFor="per-server-pronouns">
                  Pronouns
                </label>
                <input
                  id="per-server-pronouns"
                  className={styles.fieldInput}
                  type="text"
                  maxLength={40}
                  placeholder="Add your pronouns"
                  value={pronouns}
                  onChange={(e) => setPronouns(e.target.value)}
                />
              </div>
            </>
          )}
        </div>

        {/* ── Preview column ── */}
        {selectedGuildId && (
          <div className={styles.previewCol}>
            <div>
              <div className={styles.previewLabel}>
                Preview For {selectedGuild?.name ?? "Server"}
              </div>
              <ProfilePreviewCard
                displayName={previewName}
                username={user.username}
                pronouns={pronouns}
                bio={bio}
                userId={user.user_id}
                avatarUrl={user.avatar_url}
                bannerUrl={pendingBannerUrl ?? user.banner_url}
                bannerColor={user.banner_color ?? "#ec449c"}
                showLegacyBadge={user.show_legacy_badge}
                status={user.status}
                onChangeBanner={() => setBannerPickerOpen(true)}
                onAddStatus={() => setStatusModalOpen(true)}
              />
            </div>
            <div>
              <div className={styles.nameplateLabel}>Nameplate</div>
              <div className={styles.nameplateRow}>
                <div className={styles.nameplateAvatar}>
                  <Avatar
                    src={user.avatar_url}
                    alt={previewName}
                    size={32}
                    seed={user.user_id}
                  />
                </div>
                <span className={styles.nameplateUsername}>{previewName}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedGuildId && isDirty && (
        <SaveBar
          onReset={() => {
            setNickname(origNickname);
            setPronouns(origPronouns);
            setBio(origBio);
            if (pendingBannerUrl) URL.revokeObjectURL(pendingBannerUrl);
            setPendingBannerBlob(null);
            setPendingBannerUrl(null);
          }}
          onSave={handleSave}
          saving={saving}
        />
      )}
    </div>
  );
}

/* ── Profile Preview Card ─────────────────────────────────────────────────── */
interface ProfilePreviewCardProps {
  displayName: string;
  username: string;
  /** Live pronouns shown after the username ("user • he/her"). */
  pronouns?: string;
  /** Live bio shown in the card body. */
  bio?: string;
  /** Current user's id — seeds the deterministic default-avatar color when no (or a broken) avatar is set. */
  userId: number;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string;
  showLegacyBadge: boolean;
  status: string;
  onChangeAvatar?: () => void;
  onChangeBanner?: () => void;
  onAddStatus?: () => void;
}

function ProfilePreviewCard({
  displayName,
  username,
  pronouns,
  bio,
  userId,
  avatarUrl,
  bannerUrl,
  bannerColor,
  showLegacyBadge,
  status,
  onChangeAvatar,
  onChangeBanner,
  onAddStatus,
}: ProfilePreviewCardProps) {
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [bannerHover, setBannerHover] = useState(false);
  const [avatarHover, setAvatarHover] = useState(false);

  const avatarMenuRef = React.useRef<HTMLDivElement>(null);

  // Close avatar menu on outside click
  useEffect(() => {
    if (!avatarMenuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target as Node)) {
        setAvatarMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [avatarMenuOpen]);

  return (
    <div className={styles.previewCard}>
      {/* Banner */}
      <div
        className={styles.previewBanner}
        onMouseEnter={() => setBannerHover(true)}
        onMouseLeave={() => setBannerHover(false)}
      >
        <div
          className={styles.previewBannerInner}
          style={
            bannerUrl
              ? {
                  backgroundImage: `url(${bannerUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  backgroundColor: bannerColor,
                }
              : { backgroundColor: bannerColor }
          }
          aria-hidden="true"
        />
        {bannerHover && onChangeBanner && (
          <button className={styles.changeBannerBtn} onClick={onChangeBanner} type="button">
            <svg viewBox="0 0 24 24" width={14} height={14} fill="currentColor" aria-hidden>
              <path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 8a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm6.5-13H17l-1.41-1.41A2 2 0 0 0 14.17 2H9.83a2 2 0 0 0-1.42.59L7 4H5.5A2.5 2.5 0 0 0 3 6.5v11A2.5 2.5 0 0 0 5.5 20h13a2.5 2.5 0 0 0 2.5-2.5v-11A2.5 2.5 0 0 0 18.5 4Z"/>
            </svg>
            Change Banner
          </button>
        )}
      </div>

      {/* Avatar row */}
      <div className={styles.previewAvatarRow}>
        <div
          ref={avatarMenuRef}
          className={styles.previewAvatarWrap}
          onMouseEnter={() => setAvatarHover(true)}
          onMouseLeave={() => { if (!avatarMenuOpen) setAvatarHover(false); }}
        >
          <div
            className={styles.previewAvatarRing}
            onClick={() => setAvatarMenuOpen((o) => !o)}
            style={{ cursor: "pointer" }}
          >
            <Avatar src={avatarUrl} alt={displayName} size={68} seed={userId} />
            {(avatarHover || avatarMenuOpen) && (
              <div className={styles.avatarEditOverlay} aria-hidden>
                <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor">
                  <path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 8a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm6.5-13H17l-1.41-1.41A2 2 0 0 0 14.17 2H9.83a2 2 0 0 0-1.42.59L7 4H5.5A2.5 2.5 0 0 0 3 6.5v11A2.5 2.5 0 0 0 5.5 20h13a2.5 2.5 0 0 0 2.5-2.5v-11A2.5 2.5 0 0 0 18.5 4Z"/>
                </svg>
              </div>
            )}
          </div>
          <span
            className={styles.previewStatusDot}
            style={{ backgroundColor: statusColor(status) }}
            aria-label={status}
          />

          {/* Avatar dropdown menu */}
          {avatarMenuOpen && (
            <div className={styles.avatarMenu}>
              <button
                className={styles.avatarMenuItem}
                onClick={() => { setAvatarMenuOpen(false); onChangeAvatar?.(); }}
                type="button"
              >
                Change Avatar
              </button>
              <button
                className={styles.avatarMenuItem}
                disabled
                type="button"
              >
                Change Decoration
              </button>
            </div>
          )}
        </div>

        <button
          className={styles.previewAddStatus}
          onClick={onAddStatus}
          type="button"
        >
          <PlusCircleIcon width={16} height={16} />
          <span>Add Status</span>
        </button>
      </div>

      {/* Info */}
      <div className={styles.previewInfo}>
        <div>
          <div className={styles.previewDisplayName}>{displayName}</div>
          <div className={styles.previewUsernameRow}>
            <span className={styles.previewUsername}>{username}</span>
            {pronouns && (
              <span className={styles.previewUsername}>{` • ${pronouns}`}</span>
            )}
            {showLegacyBadge && (
              <span className={styles.previewLegacyBadge} title="Legacy username badge">
                #
              </span>
            )}
          </div>
        </div>
        {bio && <div className={styles.previewBio}>{bio}</div>}
        <button className={styles.previewExampleBtn} disabled>
          Example Button
        </button>
      </div>
    </div>
  );
}

/* ── Server Icon helper ───────────────────────────────────────────────────── */
function ServerIcon({ name, iconUrl, size = 24 }: { name: string; iconUrl: string | null; size?: number }) {
  const [imgError, setImgError] = useState(false);
  if (iconUrl && !imgError) {
    return (
      <Image
        src={iconUrl}
        alt={name}
        width={size}
        height={size}
        className={styles.serverIconImg}
        onError={() => setImgError(true)}
      />
    );
  }
  return (
    <span className={styles.serverIconInitial}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/* ── Save bar ─────────────────────────────────────────────────────────────── */
interface SaveBarProps {
  onReset: () => void;
  onSave: () => void;
  saving: boolean;
}

function SaveBar({ onReset, onSave, saving }: SaveBarProps) {
  return (
    <div className={styles.saveBar}>
      <span className={styles.saveBarHint}>Careful — you have unsaved changes!</span>
      <div className={styles.saveBarActions}>
        <button type="button" className={styles.saveBarReset} onClick={onReset}>Reset</button>
        <button type="button" className={styles.saveBarSave} onClick={onSave} disabled={saving}>
          {saving ? "Saving…" : "Save Changes"}
        </button>
      </div>
    </div>
  );
}
