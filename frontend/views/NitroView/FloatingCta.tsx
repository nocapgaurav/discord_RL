"use client";

import React, { useEffect, useState } from "react";
import { NitroIcon, GiftIcon } from "@/components/icons";
import styles from "./FloatingCta.module.css";

interface Props {
  /** Refs to in-page Subscribe / Gift CTAs. The floating bar is hidden
   *  whenever ANY of them is on screen, and shown the moment none are. */
  anchorRefs: React.RefObject<HTMLElement | null>[];
  /** Called when either Subscribe or Gift Nitro is clicked. */
  onSubscribe: () => void;
}

/**
 * Floating Subscribe + Gift Nitro pill pinned to the bottom of the scroll
 * container. Visible whenever no in-page anchor CTA is on screen; hidden as
 * soon as one is.
 */
export default function FloatingCta({ anchorRefs, onSubscribe }: Props) {
  const [anchorVisible, setAnchorVisible] = useState(true);

  useEffect(() => {
    const states = new Map<Element, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => states.set(e.target, e.isIntersecting));
        setAnchorVisible(Array.from(states.values()).some(Boolean));
      },
      { threshold: 0.05 },
    );
    anchorRefs.forEach((ref) => {
      if (ref.current) {
        states.set(ref.current, false);
        observer.observe(ref.current);
      }
    });
    return () => observer.disconnect();
  }, [anchorRefs]);

  const visible = !anchorVisible;

  return (
    <div
      className={`${styles.bar} ${visible ? styles.barVisible : ""}`}
      aria-hidden={!visible}
    >
      <button
        type="button"
        className={styles.subscribe}
        onClick={onSubscribe}
        tabIndex={visible ? 0 : -1}
      >
        <NitroIcon width={20} height={20} />
        <span>Subscribe</span>
      </button>
      <button
        type="button"
        className={styles.gift}
        onClick={onSubscribe}
        tabIndex={visible ? 0 : -1}
      >
        <GiftIcon width={20} height={20} />
        <span>Gift Nitro</span>
      </button>
    </div>
  );
}
