"use client";

import React, { useState } from "react";
import Image from "next/image";
import { DiscordLogoIcon } from "@/components/icons";
import { defaultAvatarColor } from "@/lib/defaultAvatar";
import styles from "./Avatar.module.css";

interface AvatarProps {
  /** Uploaded avatar URL. When null/undefined — or when the image fails to load — the Discord default avatar is shown instead. */
  src?: string | null;
  /** Accessible label (usually the user's display name). */
  alt: string;
  /** Rendered width/height in px. */
  size?: number;
  /** Stable per-user seed (user_id) used to pick the deterministic default-avatar color. */
  seed: number | string;
  className?: string;
}

/**
 * Discord user avatar. Renders the uploaded picture when available; otherwise
 * (or if the image 404s / errors) falls back to Discord's default avatar — the
 * white Clyde glyph on a per-user background color from {@link defaultAvatarColor}.
 */
export default function Avatar({ src, alt, size = 32, seed, className }: AvatarProps) {
  // Track the specific src that failed to load rather than a bare boolean, so a
  // new `src` (e.g. right after an avatar upload) is retried instead of staying
  // stuck on the fallback. A plain `failed` flag never resets and would keep
  // showing the default glyph forever once any earlier URL 404'd.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && src !== failedSrc;

  return (
    <div
      className={`${styles.avatar} ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      {showImage ? (
        <Image
          src={src as string}
          alt={alt}
          width={size}
          height={size}
          className={styles.image}
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        <div className={styles.default} style={{ backgroundColor: defaultAvatarColor(seed) }}>
          <DiscordLogoIcon
            className={styles.glyph}
            width={Math.round(size * 0.6)}
            height={Math.round(size * 0.6)}
          />
        </div>
      )}
    </div>
  );
}
