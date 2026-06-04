"use client";

import React from "react";
import Avatar from "@/components/common/Avatar";
import type { Ban } from "./types";
import styles from "./BanRow.module.css";

interface Props {
  ban: Ban;
  onSelect: (ban: Ban) => void;
}

export default function BanRow({ ban, onSelect }: Props) {
  const display = ban.user.display_name ?? ban.user.username;
  return (
    <button
      type="button"
      className={styles.row}
      onClick={() => onSelect(ban)}
      aria-label={`Open ban detail for ${display}`}
    >
      <div className={styles.avatar}>
        <Avatar
          src={ban.user.avatar_url}
          alt={display}
          seed={ban.user.user_id}
          size={40}
        />
      </div>
      <div className={styles.identity}>
        <span className={styles.displayName}>{display}</span>
        <span className={styles.handle}>{ban.user.username}</span>
      </div>
    </button>
  );
}
