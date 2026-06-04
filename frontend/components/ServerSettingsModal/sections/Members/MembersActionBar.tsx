"use client";

import React from "react";
import { GavelIcon, MembersIcon } from "@/components/icons";
import styles from "./MembersActionBar.module.css";

interface Props {
  count: number;
  onClear: () => void;
  onBan: () => void;
}

/**
 * Floating action bar shown while members are selected (matches the reference
 * toon): people icon + "N members selected" + Clear selection on the left, a
 * red "Ban Members" button on the right.
 */
export default function MembersActionBar({ count, onClear, onBan }: Props) {
  return (
    <div className={styles.bar} role="region" aria-label="Member selection actions">
      <div className={styles.left}>
        <MembersIcon className={styles.peopleIcon} width={24} height={24} />
        <span className={styles.count}>
          {count} {count === 1 ? "member" : "members"} selected
        </span>
        <button type="button" className={styles.clear} onClick={onClear}>
          Clear selection
        </button>
      </div>
      <button type="button" className={styles.banBtn} onClick={onBan}>
        <GavelIcon width={20} height={20} />
        Ban Members
      </button>
    </div>
  );
}
