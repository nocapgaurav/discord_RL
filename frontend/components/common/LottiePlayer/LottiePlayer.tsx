"use client";

import { useEffect, useRef } from "react";
import lottie, { AnimationItem } from "lottie-web";

interface Props {
  /** Local path to the Lottie JSON, e.g. `/stickers/<id>.json`. */
  src: string;
  size: number;
  /** Loop the animation. Discord loops stickers on hover; default on. */
  loop?: boolean;
  autoplay?: boolean;
  className?: string;
}

/**
 * Renders a Lottie (Bodymovin) JSON animation via lottie-web. Used for Lottie
 * stickers in both the picker grid and the chat message renderer. The asset is
 * a local public path — nothing hits a CDN.
 */
export default function LottiePlayer({
  src,
  size,
  loop = true,
  autoplay = true,
  className,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    let anim: AnimationItem | null = lottie.loadAnimation({
      container,
      renderer: "svg",
      loop,
      autoplay,
      path: src,
    });
    return () => {
      anim?.destroy();
      anim = null;
    };
  }, [src, loop, autoplay]);

  return <div ref={ref} className={className} style={{ width: size, height: size }} />;
}
