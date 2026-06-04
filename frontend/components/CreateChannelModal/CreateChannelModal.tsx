"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, ROLE_ENDPOINTS } from "@/api/endpoints";
import {
  Channel,
  ChannelOverwriteEmbed,
  ChannelType,
  Permission,
  Role,
  slugifyChannelName,
} from "@/lib/discord";
import { serializeBits, setBit } from "@/lib/permissions";
import {
  CloseIcon,
  HashtagIcon,
  HashtagLockIcon,
  ForumIcon,
  ForumLockIcon,
  LockIcon,
  VoiceIcon,
  VoiceLockIcon,
} from "@/components/icons";
import Radio from "@/components/common/Radio";
import ChannelAccessStep, { AccessSelection } from "./ChannelAccessStep";
import styles from "./CreateChannelModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  serverId: number;
  /** Category the new channel is created under, or null for uncategorized. */
  categoryId: number | null;
  /** Human-readable category name shown in the modal subtitle. */
  categoryName?: string;
  /** When set, the modal is in "Duplicate Channel" mode: title + hint change,
   *  the type picker + Private toggle are hidden, the name is prefilled with
   *  the source channel's name, and the new channel inherits its type. */
  duplicateOf?: { name: string; type: CreatableType };
  /** Preselects the channel type when opening a fresh (non-duplicate) create —
   *  e.g. "Create Voice Channel" opens with the Voice type already chosen. */
  initialType?: CreatableType;
}

type CreatableType = Extract<ChannelType, "text" | "voice" | "forum">;

const TYPE_OPTIONS: {
  value: CreatableType;
  label: string;
  description: string;
  Icon: typeof HashtagIcon;
  /** Locked-glyph variant shown when the Private toggle is on (Discord parity). */
  LockedIcon: typeof HashtagIcon;
  placeholder: string;
  disabled?: boolean;
}[] = [
  {
    value: "text",
    label: "Text",
    description: "Send messages, images, GIFs, emoji, opinions and puns",
    Icon: HashtagIcon,
    LockedIcon: HashtagLockIcon,
    placeholder: "new-channel",
  },
  {
    value: "voice",
    label: "Voice",
    description: "Hang out together with voice, video and screen share",
    Icon: VoiceIcon,
    LockedIcon: VoiceLockIcon,
    placeholder: "New Channel",
  },
  {
    value: "forum",
    label: "Forum",
    description: "Create a space for organised discussions",
    Icon: ForumIcon,
    LockedIcon: ForumLockIcon,
    placeholder: "forum-discussion",
  },
];

/**
 * Discord "Create Channel" dialog. Offers Text and Forum types, slugifies the
 * name on the fly, POSTs to `/api/guilds/{id}/channels`, revalidates the
 * channel list, and navigates to the new channel.
 */
export default function CreateChannelModal({
  isOpen,
  onClose,
  serverId,
  categoryId,
  categoryName,
  duplicateOf,
  initialType,
}: Props) {
  const isDuplicate = duplicateOf != null;
  const router = useRouter();
  const { mutate } = useSWRConfig();

  const [type, setType] = useState<CreatableType>("text");
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [step, setStep] = useState<"config" | "access">("config");
  const [submitting, setSubmitting] = useState(false);

  // Roles + permission catalog are only needed to build a private channel's
  // overwrites — fetch lazily (null key) until the modal is open AND private.
  const wantsPrivateData = isOpen && isPrivate;
  const { data: roles } = useSWR<Role[]>(
    wantsPrivateData ? ROLE_ENDPOINTS.list(serverId) : null,
    fetcher,
  );
  const { data: catalog } = useSWR<Permission[]>(
    wantsPrivateData ? ROLE_ENDPOINTS.permissionsCatalog(serverId) : null,
    fetcher,
  );

  // The single-bit VIEW_CHANNEL mask (decimal string) from the live catalog —
  // never hardcode it: our seeded catalog uses a different bit than Discord's.
  const viewMask = useMemo(() => {
    const bit = catalog?.find((p) => p.key === "view_channels")?.bit_position;
    return bit === undefined ? null : serializeBits(setBit(0n, bit));
  }, [catalog]);

  const everyoneRoleId = useMemo(
    () => roles?.find((r) => r.is_default)?.role_id ?? null,
    [roles],
  );

  // Reset every time the modal opens. In duplicate mode, seed the source
  // channel's name + type (and never go private — duplicate is always a plain
  // create with the inherited type).
  useEffect(() => {
    if (isOpen) {
      setType(duplicateOf?.type ?? initialType ?? "text");
      setName(duplicateOf?.name ?? "");
      setIsPrivate(false);
      setStep("config");
      setSubmitting(false);
    }
  }, [isOpen, duplicateOf, initialType]);

  const handleClose = useCallback(() => {
    if (!submitting) onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const active = TYPE_OPTIONS.find((o) => o.value === type) ?? TYPE_OPTIONS[0];
  const NamePrefixIcon = isPrivate ? active.LockedIcon : active.Icon;
  const slug = slugifyChannelName(name, type);
  const canCreate = slug.length >= 1 && !submitting;

  /** Build the private-channel overwrites: deny VIEW to @everyone, allow VIEW
   *  to each picked role/member. Returns undefined for a public channel. */
  function buildOverwrites(
    selection: AccessSelection,
  ): ChannelOverwriteEmbed[] | undefined {
    if (!isPrivate || viewMask === null || everyoneRoleId === null) return undefined;
    const overwrites: ChannelOverwriteEmbed[] = [
      { id: String(everyoneRoleId), type: 0, allow: "0", deny: viewMask },
    ];
    for (const roleId of selection.roles) {
      overwrites.push({ id: String(roleId), type: 0, allow: viewMask, deny: "0" });
    }
    for (const userId of selection.members) {
      overwrites.push({ id: String(userId), type: 1, allow: viewMask, deny: "0" });
    }
    return overwrites;
  }

  async function handleCreate(selection: AccessSelection = { roles: [], members: [] }) {
    if (!canCreate) return;
    setSubmitting(true);
    try {
      const channel = await mutationFetcher<Channel>(
        GUILD_ENDPOINTS.createChannel(serverId),
        {
          method: "POST",
          body: {
            name: slug,
            type,
            category_id: categoryId,
            permission_overwrites: buildOverwrites(selection),
          },
        },
      );
      await mutate(GUILD_ENDPOINTS.channels(serverId));
      onClose();
      router.push(`/channels/${serverId}/${channel.channel_id}`);
    } catch {
      setSubmitting(false);
    }
  }

  /** Step-1 primary button: a public channel creates immediately; a private one
   *  advances to the "Add members or roles" step. */
  function handlePrimary() {
    if (!canCreate) return;
    if (isPrivate) setStep("access");
    else void handleCreate();
  }

  return (
    <div className={styles.overlay} onMouseDown={handleClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        {step === "access" ? (
          <ChannelAccessStep
            serverId={serverId}
            channelName={slug}
            submitting={submitting}
            onBack={() => setStep("config")}
            onClose={handleClose}
            onCreate={(selection) => void handleCreate(selection)}
          />
        ) : (
          <>
        <div className={styles.header}>
          <div className={styles.headerRow}>
            <h1 className={styles.title}>
              {isDuplicate ? "Duplicate Channel" : "Create Channel"}
            </h1>
            <button className={styles.close} aria-label="Close" onClick={handleClose}>
              <CloseIcon width={24} height={24} />
            </button>
          </div>
          {categoryName && <p className={styles.subtitle}>in {categoryName}</p>}
        </div>

        <div className={styles.body}>
          {!isDuplicate && (
          <>
          <span className={styles.sectionLabel}>Channel Type</span>
          <div className={styles.typeList} role="radiogroup" aria-label="Channel Type">
            {TYPE_OPTIONS.map((opt) => {
              const selected = opt.value === type;
              // Private channels show the locked glyph on each type (Discord parity).
              const TypeIcon = isPrivate ? opt.LockedIcon : opt.Icon;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={opt.disabled}
                  className={`${styles.typeRow} ${selected ? styles.typeRowActive : ""} ${opt.disabled ? styles.typeRowDisabled : ""}`}
                  onClick={() => !opt.disabled && setType(opt.value)}
                >
                  <Radio checked={selected} />
                  <div className={styles.typeText}>
                    <span className={styles.typeNameRow}>
                      <TypeIcon width={20} height={20} className={styles.typeIcon} />
                      <span className={styles.typeName}>{opt.label}</span>
                    </span>
                    <span className={styles.typeDesc}>{opt.description}</span>
                  </div>
                </button>
              );
            })}
          </div>
          </>
          )}

          <span className={styles.sectionLabel}>Channel Name</span>
          <div className={styles.nameField}>
            <NamePrefixIcon width={20} height={20} className={styles.namePrefix} />
            <input
              className={styles.nameInput}
              value={name}
              placeholder={active.placeholder}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              autoFocus
              onFocus={isDuplicate ? (e) => e.currentTarget.select() : undefined}
              onKeyDown={(e) => {
                if (e.key === "Enter") handlePrimary();
              }}
            />
          </div>

          {isDuplicate && (
            <p className={styles.duplicateHint}>
              A new channel will be created with the same permissions, user limit
              and bitrate as <strong>#{duplicateOf?.name}</strong>.
            </p>
          )}

          {!isDuplicate && (
          <div className={styles.privateRow}>
            <LockIcon width={24} height={24} className={styles.privateIcon} />
            <div className={styles.privateText}>
              <span className={styles.privateTitle}>Private Channel</span>
              <span className={styles.privateDesc}>
                Only selected members and roles will be able to view this channel.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPrivate}
              aria-label="Private Channel"
              className={`${styles.switch} ${isPrivate ? styles.switchOn : ""}`}
              onClick={() => setIsPrivate((v) => !v)}
            >
              <span className={styles.switchKnob} />
            </button>
          </div>
          )}
        </div>

        <div className={styles.footer}>
          <button className={styles.cancel} onClick={handleClose} disabled={submitting}>
            Cancel
          </button>
          <button className={styles.create} onClick={handlePrimary} disabled={!canCreate}>
            {submitting ? "Creating…" : isPrivate ? "Next" : "Create Channel"}
          </button>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
