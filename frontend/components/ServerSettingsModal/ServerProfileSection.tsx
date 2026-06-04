"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { parseUtc } from "@/lib/time";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { EmojiFaceIcon, ChevronDownIcon, EditPerServerProfileIcon } from "@/components/icons";
import GuildIcon from "@/components/common/GuildIcon";
import Button from "@/components/common/Button";
import ServerPreviewCard from "@/components/common/ServerPreviewCard";
import SaveChangesBar from "@/components/common/SaveChangesBar";
import AvatarPickerModal from "@/components/AvatarPickerModal";
import type { Guild } from "./ServerSettingsModal";
import styles from "./ServerSettingsModal.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

interface GuildMember {
  member_id: number;
}

interface BannerSwatch {
  name: string;
  c1: string;
  c2: string;
}

/** Discord's preset profile-banner gradients (name + start/end colour). */
const BANNER_SWATCHES: BannerSwatch[] = [
  { name: "Server Icon Color", c1: "rgb(118, 119, 125)", c2: "rgb(44, 45, 50)" },
  { name: "Soul", c1: "rgb(255, 143, 230)", c2: "rgb(255, 28, 144)" },
  { name: "Volcano", c1: "rgb(255, 135, 106)", c2: "rgb(232, 29, 30)" },
  { name: "Marsh", c1: "rgb(255, 196, 113)", c2: "rgb(232, 110, 29)" },
  { name: "Thunder", c1: "rgb(255, 255, 138)", c2: "rgb(232, 192, 47)" },
  { name: "Rising", c1: "rgb(199, 134, 224)", c2: "rgb(113, 54, 138)" },
  { name: "Zephyr", c1: "rgb(151, 246, 255)", c2: "rgb(2, 159, 252)" },
  { name: "Cascade", c1: "rgb(179, 255, 255)", c2: "rgb(79, 226, 202)" },
  { name: "Earth", c1: "rgb(147, 184, 88)", c2: "rgb(64, 102, 1)" },
  { name: "Boulder", c1: "rgb(112, 112, 112)", c2: "rgb(39, 39, 39)" },
];

const bannerGradient = (s: BannerSwatch): string =>
  `radial-gradient(105.43% 127.05% at 50.1% 127.05%, ${s.c1} 20.65%, ${s.c2} 85.16%)`;

const clampSwatch = (n: number): number =>
  Math.max(0, Math.min(n ?? 0, BANNER_SWATCHES.length - 1));

export default function ServerProfileSection({ guild, serverId }: Props) {
  const { mutate } = useSWRConfig();
  const { data: members } = useSWR<GuildMember[]>(GUILD_ENDPOINTS.members(serverId), fetcher);

  const [name, setName] = useState(guild.name);
  const [description, setDescription] = useState(guild.description ?? "");
  // `iconUrl` drives the live preview: it's either the persisted URL, the
  // freshly-picked object URL (until Save), or `null` when the user clicked
  // Remove Icon. Pending blob is held separately so Save can post it.
  const [iconUrl, setIconUrl] = useState<string | null>(guild.icon_url);
  const [pendingIconBlob, setPendingIconBlob] = useState<Blob | null>(null);
  const [pendingIconUrl, setPendingIconUrl] = useState<string | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [swatchIndex, setSwatchIndex] = useState<number>(clampSwatch(guild.banner_swatch_index));
  const [privateProfile, setPrivateProfile] = useState<boolean>(guild.private_profile);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Mirror the pending object URL into a ref so the unmount cleanup can read
  // the latest value without re-subscribing every render (which would revoke
  // the URL on every state change instead of only on unmount).
  const pendingIconUrlRef = useRef<string | null>(null);
  useEffect(() => {
    pendingIconUrlRef.current = pendingIconUrl;
  }, [pendingIconUrl]);
  useEffect(() => {
    return () => {
      if (pendingIconUrlRef.current) URL.revokeObjectURL(pendingIconUrlRef.current);
    };
  }, []);

  const iconDirty =
    pendingIconBlob !== null ||
    (iconUrl ?? null) !== (guild.icon_url ?? null);
  const dirty =
    name !== guild.name ||
    description !== (guild.description ?? "") ||
    iconDirty ||
    swatchIndex !== clampSwatch(guild.banner_swatch_index) ||
    privateProfile !== guild.private_profile;

  const memberCount = members?.length ?? 0;
  const estDate = useMemo(() => {
    const d = parseUtc(guild.created_at);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
  }, [guild.created_at]);

  const swatch = BANNER_SWATCHES[swatchIndex];

  const reset = () => {
    setName(guild.name);
    setDescription(guild.description ?? "");
    setIconUrl(guild.icon_url);
    if (pendingIconUrl) URL.revokeObjectURL(pendingIconUrl);
    setPendingIconBlob(null);
    setPendingIconUrl(null);
    setSwatchIndex(clampSwatch(guild.banner_swatch_index));
    setPrivateProfile(guild.private_profile);
    setErrorMessage(null);
  };

  const handleIconPicked = (blob: Blob, objUrl: string) => {
    // Revoke any prior pending URL — only the latest pick matters.
    if (pendingIconUrl) URL.revokeObjectURL(pendingIconUrl);
    setPendingIconBlob(blob);
    setPendingIconUrl(objUrl);
    // Drive the live preview off the new object URL until Save.
    setIconUrl(objUrl);
  };

  const handleRemoveIcon = () => {
    if (pendingIconUrl) URL.revokeObjectURL(pendingIconUrl);
    setPendingIconBlob(null);
    setPendingIconUrl(null);
    setIconUrl(null);
  };

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    setErrorMessage(null);
    // The icon endpoint owns `icon_url`; track the persisted value it returns so
    // we can repoint the preview off the (about-to-be-revoked) blob URL onto the
    // real server path. Defaults to the current value for the no-icon-change case.
    let persistedIconUrl: string | null = iconUrl;
    try {
      // 1) If a new icon was picked, upload it first (multipart). The endpoint
      //    persists `icon_url` itself, so it doesn't need to ride the PATCH.
      if (pendingIconBlob !== null) {
        const fd = new FormData();
        fd.append("file", new File([pendingIconBlob], "icon.png", { type: "image/png" }));
        const updated = await mutationFetcher<Guild>(GUILD_ENDPOINTS.icon(serverId), {
          method: "POST",
          body: fd,
        });
        persistedIconUrl = updated?.icon_url ?? null;
      } else if (iconUrl === null && guild.icon_url !== null) {
        // 2) Otherwise, if the user pressed Remove Icon, clear it server-side.
        await mutationFetcher(GUILD_ENDPOINTS.icon(serverId), { method: "DELETE" });
        persistedIconUrl = null;
      }

      // 3) Patch the remaining fields — `icon_url` is owned by the dedicated
      //    endpoint now, so we deliberately omit it from the body.
      await mutationFetcher(GUILD_ENDPOINTS.update(serverId), {
        method: "PATCH",
        body: {
          name: name.trim(),
          description: description.trim() || null,
          banner_swatch_index: swatchIndex,
          private_profile: privateProfile,
        },
      });

      // Cleanup local pending state before revalidating so the SWR refresh
      // doesn't fight the object URL. Repoint the preview onto the persisted
      // server path — otherwise `iconUrl` keeps pointing at the blob URL we just
      // revoked and the preview goes blank until the component remounts.
      if (pendingIconUrl) URL.revokeObjectURL(pendingIconUrl);
      setPendingIconBlob(null);
      setPendingIconUrl(null);
      setIconUrl(persistedIconUrl);

      await Promise.all([
        mutate(GUILD_ENDPOINTS.detail(serverId)),
        mutate(GUILD_ENDPOINTS.list),
      ]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? `Couldn’t save changes: ${err.message}` : "Couldn’t save changes. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className={styles.main}>
      <div className={styles.mainColumn}>
        {/* Heading */}
        <div className={styles.headingBlock}>
          <h2 className={styles.sectionHeading}>Server Profile</h2>
          <p className={styles.sectionDesc}>
            Customize how your server appears in invite links and, if enabled, in Server Discovery
            and Announcement Channel messages
          </p>
        </div>

        {/* Name */}
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="server-profile-name">Name</label>
          <div className={styles.inputWrap}>
            <input
              id="server-profile-name"
              className={styles.textInput}
              type="text"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.divider} />

        {/* Icon */}
        <div className={styles.field}>
          <div className={styles.fieldLabelGroup}>
            <label className={styles.fieldLabel}>Icon</label>
            <span className={styles.fieldHelper}>We recommend an image of at least 512x512.</span>
          </div>
          <div className={styles.inlineControl}>
            <Button variant="primary" onClick={() => setIconPickerOpen(true)}>
              Change Server Icon
            </Button>
            {iconUrl && (
              <Button variant="danger" onClick={handleRemoveIcon}>
                Remove Icon
              </Button>
            )}
          </div>
          {errorMessage && (
            <div className={styles.fieldError} role="alert">{errorMessage}</div>
          )}
        </div>

        <div className={styles.divider} />

        {/* Banner */}
        <div className={styles.field}>
          <label className={styles.fieldLabel}>Banner</label>
          <div className={styles.swatchGrid} aria-label="Banner">
            {BANNER_SWATCHES.map((s, i) => (
              <button
                key={s.name}
                type="button"
                className={`${styles.swatchWrap} ${i === swatchIndex ? styles.swatchWrapSelected : ""}`}
                aria-label={s.name}
                aria-pressed={i === swatchIndex}
                onClick={() => setSwatchIndex(i)}
              >
                <span className={styles.swatch} style={{ backgroundImage: bannerGradient(s) }} />
              </button>
            ))}
          </div>
        </div>

        <div className={styles.divider} />

        {/* Traits (disabled) */}
        <div className={`${styles.field} ${styles.sectionDisabled}`} aria-disabled="true">
          <div className={styles.fieldLabelGroup}>
            <label className={styles.fieldLabel}>Traits</label>
            <span className={styles.fieldHelper}>
              Add up to 5 traits to show off your server’s interests and personality.
            </span>
          </div>
          <div className={styles.traitGrid}>
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className={styles.traitInputWrap}>
                <span className={styles.traitEmoji} aria-hidden="true">
                  <EmojiFaceIcon width={18} height={18} />
                </span>
                <input
                  className={styles.traitInput}
                  type="text"
                  placeholder={`Trait ${n}`}
                  aria-label={`Trait ${n}`}
                  disabled
                />
              </div>
            ))}
          </div>
        </div>

        <div className={styles.divider} />

        {/* Description */}
        <div className={styles.field}>
          <div className={styles.fieldLabelGroup}>
            <label className={styles.fieldLabel} htmlFor="server-profile-desc">Description</label>
            <span className={styles.fieldHelper}>
              How did your server get started? Why should people join?
            </span>
          </div>
          <div className={styles.inputWrap}>
            <textarea
              id="server-profile-desc"
              className={styles.textArea}
              placeholder="Tell the world a bit about this server."
              value={description}
              maxLength={300}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.divider} />

        {/* Games (disabled) */}
        <fieldset className={`${styles.fieldset} ${styles.sectionDisabled}`} aria-disabled="true">
          <legend className={styles.legend}>Games</legend>
          <div className={styles.fieldHelper}>What games does your server play?</div>
          <div className={styles.gameSearch}>
            <input
              className={styles.gameInput}
              type="text"
              placeholder="Search for a game..."
              disabled
            />
            <button type="button" className={styles.gameSearchBtn} aria-label="Search games" disabled>
              <ChevronDownIcon width={20} height={20} />
            </button>
          </div>
        </fieldset>

        <div className={styles.divider} />

        {/* Private Profile */}
        <div className={styles.privateRow}>
          <div className={styles.privateHalf}>
            <div className={styles.privateInfo}>
              <label className={styles.fieldLabel}>Private Profile</label>
              <span className={styles.fieldHelper}>
                When enabled, only server members can view profile content. Non-members won’t be able
                to see this content unless they have an invite.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={privateProfile}
              aria-label="Private Profile"
              className={`${styles.toggle} ${privateProfile ? styles.toggleOn : ""}`}
              onClick={() => setPrivateProfile((v) => !v)}
            >
              <span className={styles.toggleKnob} />
            </button>
          </div>
          <div className={`${styles.privatePreview} ${privateProfile ? "" : styles.sampleDimmed}`}>
            <ServerPreviewCard
              bannerGradient={bannerGradient(BANNER_SWATCHES[0])}
              icon={<span className={styles.sampleQ}>?</span>}
              name="Private Server"
              meta={
                <span className={styles.previewDesc}>
                  The server has limited who can see this profile.
                </span>
              }
            />
          </div>
        </div>
      </div>

      {/* ── Live preview ── */}
      <aside className={styles.previewColumn}>
        <ServerPreviewCard
          bannerGradient={bannerGradient(swatch)}
          icon={
            <button
              type="button"
              className={styles.previewIconBtn}
              onClick={() => setIconPickerOpen(true)}
              aria-label="Change Server Icon"
            >
              <GuildIcon name={name || guild.name} iconUrl={iconUrl} size={64} />
              <span className={styles.previewIconOverlay} aria-hidden="true">
                <EditPerServerProfileIcon width={20} height={20} />
              </span>
            </button>
          }
          name={name || guild.name}
          meta={
            <>
              <div className={styles.previewStats}>
                <span className={styles.previewStat}>
                  <span className={styles.dotOnline} />
                  {memberCount} Online
                </span>
                <span className={styles.previewStat}>
                  <span className={styles.dotMember} />
                  {memberCount} {memberCount === 1 ? "Member" : "Members"}
                </span>
              </div>
              {estDate && <div className={styles.previewEst}>Est. {estDate}</div>}
              {description.trim() && <div className={styles.previewDesc}>{description}</div>}
            </>
          }
        />
      </aside>

      {/* ── Unsaved-changes bar ── */}
      {dirty && <SaveChangesBar onReset={reset} onSave={save} saving={saving} />}

      {/* ── Image picker (circular crop, deferred upload) ── */}
      <AvatarPickerModal
        isOpen={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSuccess={handleIconPicked}
        currentAvatarUrl={iconUrl}
        displayName={name || guild.name}
        variant="avatar"
      />
    </main>
  );
}
