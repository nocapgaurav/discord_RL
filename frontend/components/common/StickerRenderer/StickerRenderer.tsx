"use client";

import Image from "next/image";
import LottiePlayer from "@/components/common/LottiePlayer";
import type { StickerFormat } from "@/lib/useStickerData";

interface Props {
  /** Local public path: `/stickers/<id>.json` (Lottie) or `.png` (APNG/PNG). */
  asset: string;
  format: StickerFormat;
  size: number;
  alt: string;
  className?: string;
}

/**
 * Renders a Discord sticker. Lottie stickers animate via lottie-web; APNG/PNG/GIF
 * render through next/image. Shared by the sticker picker and the chat renderer.
 */
export default function StickerRenderer({ asset, format, size, alt, className }: Props) {
  if (format === "lottie") {
    return <LottiePlayer src={asset} size={size} className={className} />;
  }
  return (
    <Image src={asset} alt={alt} width={size} height={size} className={className} unoptimized />
  );
}
