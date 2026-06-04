"use client";

import React from "react";
import Image from "next/image";
import styles from "./GroupDMIcon.module.css";

interface Props {
  /** The raw icon string from `channel.icon`. May contain a `#tx=…&ty=…
   *  &zoom=…&rotation=…` fragment for video icons whose crop transform was
   *  persisted at submit time. Static images store a pre-rasterized PNG
   *  data-URL with the crop already baked in. */
  src: string;
  alt: string;
  /** Pixel size of the round bubble (matches the call site). */
  size: number;
  className?: string;
}

interface VideoTransform {
  tx: number;
  ty: number;
  zoom: number;
  rotation: number;
}

const VIDEO_EXT_RE = /\.(webm|mp4|mov)(\?|#|$)/i;
/** Crop stage size baked into EditImageModal — change there + here together. */
const CROP_SIZE = 200;

/** Parse a `#tx=…&ty=…&zoom=…&rotation=…` URL fragment into a transform. */
function parseTransform(src: string): VideoTransform | null {
  const hashIdx = src.indexOf("#");
  if (hashIdx < 0) return null;
  const fragment = src.slice(hashIdx + 1);
  const params = new URLSearchParams(fragment);
  const tx = Number(params.get("tx"));
  const ty = Number(params.get("ty"));
  const zoom = Number(params.get("zoom"));
  const rotation = Number(params.get("rotation"));
  if (
    !Number.isFinite(tx) ||
    !Number.isFinite(ty) ||
    !Number.isFinite(zoom) ||
    !Number.isFinite(rotation)
  ) {
    return null;
  }
  return { tx, ty, zoom, rotation };
}

function stripFragment(src: string): string {
  const hashIdx = src.indexOf("#");
  return hashIdx < 0 ? src : src.slice(0, hashIdx);
}

function isVideoUrl(src: string): boolean {
  return VIDEO_EXT_RE.test(src) || src.startsWith("data:video/");
}

/**
 * Renders a group-DM custom icon (the asset from `channel.icon`) at the
 * requested size. Static images use `<Image unoptimized>` so animated GIFs
 * play natively. Videos use `<video autoPlay loop muted playsInline>`. When
 * the icon URL carries a transform fragment, the video is rendered inside
 * a scaled-stage wrapper that reproduces the editor's coordinate system,
 * so the on-screen avatar matches the cropped region the user selected.
 */
export default function GroupDMIcon({ src, alt, size, className }: Props) {
  const transform = parseTransform(src);
  const clean = stripFragment(src);
  const isVideo = isVideoUrl(clean);

  // Mode 3 — animated video with a persisted crop transform. Reproduces the
  // EditImageModal stage: 320×320 frame containing the cover-fit video at
  // `inset: 30` (the editor's PADDING), translated/scaled/rotated as the
  // user did under the crop circle. The whole stage is then scaled by
  // `size / CROP_SIZE` so the 200×200 crop region maps onto the visible
  // bubble.
  if (isVideo && transform) {
    const stageScale = size / CROP_SIZE;
    const wrapStyle: React.CSSProperties = {
      width: size,
      height: size,
    };
    // CSS custom properties require a separate Record type — they are not part
    // of React.CSSProperties. Spread both onto the style prop below.
    const cssVars: Record<string, string | number> = {
      "--gdmi-scale": stageScale,
    };
    const mediaStyle: React.CSSProperties = {
      transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.zoom}) rotate(${transform.rotation}deg)`,
    };
    return (
      <span
        className={`${styles.wrap} ${className ?? ""}`}
        style={{ ...wrapStyle, ...cssVars }}
        aria-label={alt}
      >
        <span className={styles.stage}>
          <video
            className={styles.stageMedia}
            src={clean}
            autoPlay
            loop
            muted
            playsInline
            style={mediaStyle}
          />
        </span>
      </span>
    );
  }

  // Mode 2 — plain video with no transform: cover-fit, autoplay.
  if (isVideo) {
    return (
      <span
        className={`${styles.wrap} ${className ?? ""}`}
        style={{ width: size, height: size }}
        aria-label={alt}
      >
        <video
          className={styles.simple}
          src={clean}
          autoPlay
          loop
          muted
          playsInline
        />
      </span>
    );
  }

  // Mode 1 — static image (incl. native animated GIFs through `<Image
  // unoptimized>`). The editor canvas-rasterizes the crop for static images,
  // so the URL is already a pre-cropped PNG data URL or asset path.
  return (
    <span
      className={`${styles.wrap} ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <Image
        className={styles.simple}
        src={clean}
        alt={alt}
        width={size}
        height={size}
        unoptimized
      />
    </span>
  );
}
