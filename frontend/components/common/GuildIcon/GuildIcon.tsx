"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { serverAcronym, acronymFontSize } from "@/lib/serverIcon";
import styles from "./GuildIcon.module.css";

interface Props {
  /** Guild display name — used for the acronym fallback and the image `alt`. */
  name: string;
  /** Uploaded icon URL, or `null`/`undefined` when none exists. */
  iconUrl: string | null | undefined;
  /** Rendered box size in px. The acronym font scales relative to a 48px box. */
  size?: number;
  /** Extra class applied to the rendered `<Image>` (e.g. object-fit / radius). */
  className?: string;
  /** When true, skip `next/image` optimisation so animated formats (APNG / GIF)
   *  play. Pass `!!guild.icon_animated`. */
  animated?: boolean;
}

/**
 * Renders a guild's uploaded icon, falling back to its acronym when there is no
 * icon **or the image fails to load (404 / broken)** — mirroring Discord, which
 * shows the acronym until a valid icon resolves. This is the single source of
 * truth for guild-icon rendering; every surface (server rail, settings preview,
 * future guild lists) should use it so the fallback behaves identically.
 */
export default function GuildIcon({ name, iconUrl, size = 48, className, animated = false }: Props) {
  const [errored, setErrored] = useState(false);
  const acronym = serverAcronym(name);

  // A new icon URL must get a fresh load attempt — otherwise a prior 404
  // (e.g. a seed icon) leaves `errored` stuck and hides the just-uploaded image.
  useEffect(() => {
    setErrored(false);
  }, [iconUrl]);

  if (iconUrl && !errored) {
    return (
      <Image
        src={iconUrl}
        alt={name}
        width={size}
        height={size}
        // Native HTML5 image drag would otherwise hijack the pointer gesture
        // before dnd-kit's sensor activates (the rail icons are draggable).
        draggable={false}
        className={`${styles.image} ${className ?? ""}`}
        onError={() => setErrored(true)}
        // SVG sources must bypass the image optimizer — Next 400s on SVG unless
        // dangerouslyAllowSVG is set (it isn't), which would force the acronym
        // fallback. Serving the static .svg directly renders fine.
        unoptimized={animated || iconUrl.endsWith(".svg")}
      />
    );
  }

  // Acronym font is tuned for a 48px box; scale it to the requested size.
  const fontSize = acronymFontSize(acronym.length) * (size / 48);
  return (
    <span className={styles.acronym} style={{ fontSize: `${fontSize}px` }}>
      {acronym}
    </span>
  );
}
