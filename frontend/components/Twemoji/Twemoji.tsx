"use client";

import React, { useState } from "react";
import Image from "next/image";
import { twemojiUrl } from "@/lib/twemoji";
import styles from "./Twemoji.module.css";

interface Props {
  /** The unicode emoji character, e.g. "😀". */
  char: string;
  size?: number;
  className?: string;
}

/**
 * Renders a unicode emoji as its local Twemoji SVG (matching Discord's look).
 * Falls back to the raw glyph if the SVG is missing.
 */
export default function Twemoji({ char, size = 22, className }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className={className} style={{ fontSize: size }}>
        {char}
      </span>
    );
  }
  return (
    <Image
      src={twemojiUrl(char)}
      alt={char}
      width={size}
      height={size}
      className={`${styles.emoji} ${className ?? ""}`}
      onError={() => setFailed(true)}
      unoptimized
    />
  );
}
