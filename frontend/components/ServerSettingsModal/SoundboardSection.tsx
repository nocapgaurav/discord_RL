"use client";

import React from "react";
import useSWR from "swr";
import Button from "@/components/common/Button";
import Avatar from "@/components/common/Avatar";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import {
  SoundboardSpeakerIcon,
  EditIcon,
  CloseIcon,
} from "@/components/icons";
import type { Guild } from "./ServerSettingsModal";
import shellStyles from "./ServerSettingsModal.module.css";
import styles from "./SoundboardSection.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

/**
 * Wire shape returned by `GET /api/guilds/{guild_id}/sounds`. Mirrors the
 * backend `SoundboardSoundResponse` 1:1 — keep both in sync.
 */
interface SoundboardSound {
  sound_id: number;
  server_id: number | null;
  name: string;
  sound_url: string;
  volume: number;
  emoji: string | null;
  custom_emoji_id: number | null;
  available: number;
  uploader_id: number | null;
  created_at: string;
}

const SLOT_CAPACITY = 8;

/**
 * Server Settings → Soundboard. Lists the sounds uploaded to this guild,
 * pulled from `/api/guilds/{id}/sounds` via SWR. Upload, edit, remove, and
 * audio-playback are still visual stubs — wiring lands in a follow-up pass.
 */
export default function SoundboardSection({ serverId }: Props) {
  const { data: sounds, isLoading, error } = useSWR<SoundboardSound[]>(
    GUILD_ENDPOINTS.sounds(serverId),
    fetcher,
  );

  const rows = sounds ?? [];
  const used = rows.length;
  const remaining = Math.max(0, SLOT_CAPACITY - used);
  const showEmpty = !isLoading && !error && rows.length === 0;

  return (
    <main className={shellStyles.main}>
      <div className={shellStyles.mainColumn}>
        <div>
          <h2 className={shellStyles.sectionHeading}>Soundboard</h2>
          <p className={styles.intro}>
            Upload custom sound reactions that anyone in this server can use.
            Nitro members will be able to access these sounds in any server on
            Discord.
          </p>
          <div className={styles.uploadRow}>
            <Button variant="primary">Upload Sound</Button>
          </div>
        </div>

        <div className={styles.soundboardDivider} aria-hidden="true" />

        <div>
          <h3 className={styles.slotCount}>
            {remaining} Slots of {SLOT_CAPACITY} available
          </h3>

          <div className={styles.table} role="table" aria-label="Server sounds">
            <div className={styles.headerCell} role="columnheader">Emoji</div>
            <div className={styles.headerCell} role="columnheader">Name</div>
            <div className={styles.headerCell} role="columnheader">Uploaded By</div>
            <div className={styles.headerCell} role="columnheader" aria-label="Actions" />

            {error ? (
              <div className={styles.emptyRow} role="row">
                Failed to load sounds.
              </div>
            ) : showEmpty ? (
              <div className={styles.emptyRow} role="row">
                No sounds yet.
              </div>
            ) : (
              rows.map((sound) => {
                const emojiGlyph = sound.emoji ?? "";
                const uploaderLabel =
                  sound.uploader_id !== null ? `User #${sound.uploader_id}` : "—";
                return (
                  <div key={sound.sound_id} className={styles.row} role="row">
                    <div className={`${styles.cell} ${styles.emojiCell}`} role="cell">
                      {emojiGlyph ? (
                        <span className={styles.emoji} aria-hidden="true">
                          {emojiGlyph}
                        </span>
                      ) : (
                        <span className={styles.emoji} aria-hidden="true">
                          <SoundboardSpeakerIcon width={18} height={18} />
                        </span>
                      )}
                    </div>
                    <div className={`${styles.cell} ${styles.nameCell}`} role="cell">
                      <button
                        type="button"
                        className={styles.playButton}
                        aria-label={`Play ${sound.name}`}
                      >
                        <SoundboardSpeakerIcon width={16} height={16} />
                      </button>
                      <span className={styles.soundName}>{sound.name}</span>
                    </div>
                    <div className={`${styles.cell} ${styles.uploaderCell}`} role="cell">
                      {sound.uploader_id !== null ? (
                        <>
                          <Avatar
                            alt={uploaderLabel}
                            seed={sound.uploader_id}
                            size={24}
                          />
                          <span className={styles.uploaderName}>{uploaderLabel}</span>
                        </>
                      ) : (
                        <span className={styles.uploaderName}>{uploaderLabel}</span>
                      )}
                    </div>
                    <div className={`${styles.cell} ${styles.actionsCell}`} role="cell">
                      <button
                        type="button"
                        className={styles.iconButton}
                        aria-label={`Edit ${sound.name}`}
                      >
                        <EditIcon width={16} height={16} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconButton} ${styles.actionRemove}`}
                        aria-label={`Remove ${sound.name}`}
                      >
                        <CloseIcon width={16} height={16} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
