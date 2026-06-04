"use client";

import React, { useState } from "react";
import Image from "next/image";
import useSWR, { mutate } from "swr";
import { BoostIcon, LockIcon, EditIcon, CloseIcon, CheckBoldIcon } from "@/components/icons";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar/Avatar";
import AddStickerModal from "./AddStickerModal";
import type { Guild } from "./ServerSettingsModal";
import shellStyles from "./ServerSettingsModal.module.css";
import styles from "./StickersSection.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

interface StickerUploader {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface Sticker {
  sticker_id: number;
  server_id: number | null;
  pack_id: number | null;
  name: string;
  description: string | null;
  /** Comma-separated emoji / keyword tags. */
  tags: string | null;
  /** `"png" | "apng" | "lottie" | "gif"` */
  format_type: string;
  /** `"standard" | "guild"` */
  type: string;
  /** Local asset path, e.g. `/stickers/818596923887583302.png`. */
  asset_url: string;
  /** `0 | 1` — whether the sticker is available for use. */
  available: number;
  uploader_id: number | null;
  /** Resolved uploader profile (username + avatar), inlined by the API. */
  uploader: StickerUploader | null;
  /** ISO-8601 UTC timestamp. */
  created_at: string;
}

/** Free tier (Level 0) sticker slot count. Higher tiers are locked here. */
const FREE_SLOTS = 5;
const LEVEL_PREVIEW_STICKER = "/stickers/818597355619483688.png";

export default function StickersSection({ serverId }: Props) {
  const { data, isLoading } = useSWR<Sticker[]>(
    GUILD_ENDPOINTS.stickers(serverId),
    fetcher,
  );

  const stickers = data ?? [];
  const slotsUsed = stickers.length;
  const slotsAvailable = Math.max(0, FREE_SLOTS - slotsUsed);
  const hasStickers = slotsUsed > 0;
  // Top-region rules (match Discord exactly):
  //   • 0 stickers   → big centered "Get Boosted" hero (no instructions).
  //   • 1–4 stickers → Upload Instructions only, no banner.
  //   • 5/5 filled   → compact "Get Boosted" promo banner ABOVE the
  //                    instructions, and the Free-Slots button flips to the
  //                    green "Unlock More Slots".
  const isFull = hasStickers && slotsAvailable === 0;

  // Track which row is mid-delete so its button can disable while the DELETE
  // is in flight. Errors revert silently — the SWR mutate pulls the canonical
  // list back on the next focus / interval.
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editing, setEditing] = useState<Sticker | null>(null);

  async function deleteSticker(stickerId: number) {
    if (deletingId !== null) return;
    setDeletingId(stickerId);
    try {
      await mutationFetcher(GUILD_ENDPOINTS.sticker(serverId, stickerId), {
        method: "DELETE",
      });
      await mutate(GUILD_ENDPOINTS.stickers(serverId));
    } finally {
      setDeletingId(null);
    }
  }

  // Render 5 slot cells: real stickers first, then placeholders to fill the row.
  const slotCells = Array.from({ length: FREE_SLOTS }, (_, i) => stickers[i] ?? null);

  return (
    <main className={shellStyles.main}>
      <div className={`${shellStyles.mainColumn} ${styles.column}`}>
        {/* ── Heading ──────────────────────────────────────────────── */}
        <h2 className={shellStyles.sectionHeading}>Stickers</h2>

        {/* ── Top region: Get Boosted hero (empty) OR Upload Instructions ──
            Empty servers see the boost-promo banner; once a sticker exists the
            instructions block replaces it. */}
        {isFull && (
          <div className={styles.promoBanner} role="status">
            <span className={styles.promoGem} aria-hidden="true">
              <BoostIcon width={28} height={38} />
            </span>
            <div className={styles.promoBody}>
              <h3 className={styles.promoTitle}>Get Boosted</h3>
              <p className={styles.promoText}>
                Boost your server to Level 1 to unlock 10 more sticker slots!
              </p>
            </div>
            <button type="button" className={styles.promoBtn} disabled aria-disabled="true" title="Coming soon">Boost Server</button>
          </div>
        )}
        {!hasStickers ? (
          <section className={styles.hero} aria-label="Get Boosted">
            <BoostIcon
              className={`${styles.heroGem} ${styles.heroGemLeft}`}
              width={120}
              height={120}
            />
            <BoostIcon
              className={`${styles.heroGem} ${styles.heroGemRight}`}
              width={150}
              height={150}
            />
            <div className={styles.heroContent}>
              <h3 className={styles.heroTitle}>Get Boosted</h3>
              <p className={styles.heroDesc}>
                Enjoy more stickers and other perks by boosting your server to Level 1.
                Each Level unlocks more sticker slots and new benefits for everyone.
              </p>
              <div className={styles.heroButtons}>
                <button type="button" className={styles.heroBtn} disabled aria-disabled="true" title="Coming soon">Boost Server</button>
                <button type="button" className={styles.heroBtn} disabled aria-disabled="true" title="Coming soon">Learn More</button>
              </div>
            </div>
          </section>
        ) : (
          <div className={styles.instructions}>
            <h3 className={styles.instructionsHeading}>Upload Instructions</h3>
            <p className={styles.instructionsText}>
              Stickers can be static (JPG, PNG) or animated (APNG, GIF). Stickers must be
              exactly 320 x 320 pixels and no larger than 512KB. We will automatically resize
              static JPG, PNG and animated GIF stickers for you.
            </p>
            <p className={styles.instructionsText}>
              For more information about file types and tips on uploading custom stickers,
              check out this{" "}
              <a
                href="#"
                className={styles.instructionsLink}
                target="_blank"
                rel="noreferrer"
              >
                Help Center article
              </a>
              .
            </p>
          </div>
        )}

        <div className={shellStyles.divider} />

        {/* ── Boost timeline (pink stepper down the left) ─────────────── */}
        <div className={styles.timeline}>
          {/* No Server Boost — reached; connector down to Free Slots is pink. */}
          <div className={`${styles.step} ${styles.stepConnectorPink}`}>
            <span className={`${styles.dot} ${styles.dotPink}`} aria-hidden="true" />
            <div className={styles.stepContent}>
              <h3 className={styles.plainTitle}>No Server Boost</h3>
              <p className={styles.plainText}>
                No one has bestowed Boosts to this server yet. See if any members would kindly
                bless your server for server-wide Boost Perks!
              </p>
            </div>
          </div>

          {/* Free Slots — reached (pink check dot); connector below is gray
              since Level 1 is locked. */}
          <div className={styles.step}>
            <span className={`${styles.dot} ${styles.dotCheck}`} aria-hidden="true">
              <CheckBoldIcon width={10} height={10} />
            </span>
            <div className={styles.stepContent}>
              <section className={styles.panel} aria-labelledby="stickers-free-slots">
                <header className={styles.headerSlots}>
                  <div className={styles.headerSlotsInfo}>
                    <h3 id="stickers-free-slots" className={styles.headerSlotsTitle}>
                      Free Slots
                    </h3>
                    <p className={styles.headerSlotsText}>
                      {slotsAvailable} of {FREE_SLOTS} slots available
                    </p>
                  </div>
                  {slotsAvailable > 0 ? (
                    <button type="button" className={styles.uploadBtn} onClick={() => setUploadOpen(true)}>
                      Upload Sticker
                    </button>
                  ) : (
                    <button type="button" className={styles.unlockBtn} disabled aria-disabled="true" title="Coming soon">
                      Unlock More Slots
                    </button>
                  )}
                </header>

                <div className={styles.grid}>
                  {isLoading && slotsUsed === 0
                    ? Array.from({ length: FREE_SLOTS }, (_, i) => (
                        <div key={`skeleton-${i}`} className={styles.placeholder} aria-hidden="true">
                          <Image
                            src="/images/stickers/placeholder.svg"
                            alt=""
                            width={70}
                            height={55}
                            className={styles.placeholderImg}
                          />
                        </div>
                      ))
                    : slotCells.map((s, i) =>
                        s ? (
                          <div key={s.sticker_id} className={styles.tile}>
                            <div className={styles.tileImageWrap}>
                              <Image
                                src={s.asset_url}
                                alt={`Sticker, ${s.name}`}
                                width={72}
                                height={72}
                                className={styles.tileImage}
                                unoptimized={s.format_type !== "png"}
                              />
                            </div>
                            <p className={styles.tileName} title={s.name}>
                              {s.name}
                            </p>
                            <div className={styles.tileUploader}>
                              <Avatar
                                src={s.uploader?.avatar_url ?? null}
                                alt={s.uploader?.username ?? "—"}
                                size={16}
                                seed={s.uploader?.user_id ?? s.uploader_id ?? s.sticker_id}
                                className={styles.tileUploaderAvatar}
                              />
                              <span className={styles.tileUploaderName}>
                                {s.uploader?.username ?? "—"}
                              </span>
                            </div>

                            <div className={styles.tileActions}>
                              <button
                                type="button"
                                className={styles.tileActionBtn}
                                aria-label={`Edit ${s.name}`}
                                onClick={() => setEditing(s)}
                              >
                                <EditIcon width={16} height={16} />
                              </button>
                              <button
                                type="button"
                                className={`${styles.tileActionBtn} ${styles.tileActionBtnDanger}`}
                                aria-label={`Remove ${s.name}`}
                                onClick={() => deleteSticker(s.sticker_id)}
                                disabled={deletingId === s.sticker_id}
                              >
                                <CloseIcon width={16} height={16} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div key={`placeholder-${i}`} className={styles.placeholder} aria-hidden="true">
                            <Image
                              src="/images/stickers/placeholder.svg"
                              alt=""
                              width={70}
                              height={55}
                              className={styles.placeholderImg}
                            />
                          </div>
                        ),
                      )}
                </div>
              </section>
            </div>
          </div>

          {/* Level 1 — locked (gray dot) */}
          <div className={`${styles.step} ${styles.stepLocked}`}>
            <span className={`${styles.dot} ${styles.dotGray}`} aria-hidden="true" />
            <div className={styles.stepContent}>
              <section className={styles.panel}>
                <header className={styles.headerLocked}>
                  <span className={styles.headerLockedShield} aria-hidden="true">
                    <BoostIcon width={32} height={32} />
                  </span>
                  <div className={styles.headerLockedTitleWrap}>
                    <h3 className={styles.headerLockedTitle}>Level 1</h3>
                  </div>
                  <span className={styles.headerLockedBoosts}>2 Boosts</span>
                  <span className={styles.headerLockedLock} aria-hidden="true">
                    <LockIcon width={30} height={30} />
                  </span>
                </header>
              </section>
            </div>
          </div>

          {/* Level 2 — locked (gray dot) */}
          <div className={`${styles.step} ${styles.stepLocked}`}>
            <span className={`${styles.dot} ${styles.dotGray}`} aria-hidden="true" />
            <div className={styles.stepContent}>
              <section className={styles.panel}>
                <header className={styles.headerLocked}>
                  <span className={styles.headerLockedShield} aria-hidden="true">
                    <BoostIcon width={32} height={32} />
                  </span>
                  <div className={styles.headerLockedTitleWrap}>
                    <h3 className={styles.headerLockedTitle}>Level 2</h3>
                  </div>
                  <span className={styles.headerLockedBoosts}>7 Boosts</span>
                  <span className={styles.headerLockedLock} aria-hidden="true">
                    <LockIcon width={30} height={30} />
                  </span>
                </header>
                <div className={styles.lockedBody}>
                  <Image
                    src={LEVEL_PREVIEW_STICKER}
                    alt=""
                    width={88}
                    height={60}
                    className={styles.lockedSticker}
                    unoptimized
                  />
                  <p className={styles.lockedText}>+15 Sticker Slots (30 total)</p>
                  <button type="button" className={styles.buyBtn} disabled aria-disabled="true" title="Coming soon">
                    Buy Level
                  </button>
                </div>
              </section>
            </div>
          </div>

          {/* Level 3 — locked (gray dot) */}
          <div className={`${styles.step} ${styles.stepLocked} ${styles.stepLast}`}>
            <span className={`${styles.dot} ${styles.dotGray}`} aria-hidden="true" />
            <div className={styles.stepContent}>
              <section className={styles.panel}>
                <header className={styles.headerLocked}>
                  <span className={styles.headerLockedShield} aria-hidden="true">
                    <BoostIcon width={32} height={32} />
                  </span>
                  <div className={styles.headerLockedTitleWrap}>
                    <h3 className={styles.headerLockedTitle}>Level 3</h3>
                  </div>
                  <span className={styles.headerLockedBoosts}>14 Boosts</span>
                  <span className={styles.headerLockedLock} aria-hidden="true">
                    <LockIcon width={30} height={30} />
                  </span>
                </header>
                <div className={styles.lockedBody}>
                  <Image
                    src={LEVEL_PREVIEW_STICKER}
                    alt=""
                    width={88}
                    height={60}
                    className={styles.lockedSticker}
                    unoptimized
                  />
                  <p className={styles.lockedText}>+30 Sticker Slots (60 total)</p>
                  <button type="button" className={styles.buyBtn} disabled aria-disabled="true" title="Coming soon">
                    Buy Level
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>

      {uploadOpen && (
        <AddStickerModal serverId={serverId} onClose={() => setUploadOpen(false)} />
      )}

      {editing && (
        <AddStickerModal
          serverId={serverId}
          onClose={() => setEditing(null)}
          editSticker={{
            sticker_id: editing.sticker_id,
            name: editing.name,
            tags: editing.tags,
            description: editing.description,
            asset_url: editing.asset_url,
          }}
        />
      )}
    </main>
  );
}
