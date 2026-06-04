"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import {
  VerifiedAppBadgeIcon,
  EyeIcon,
} from "@/components/icons";
import { formatClock } from "@/lib/time";
import {
  type EphemeralMessage as EphemeralMessageRow,
  dismissEphemeral,
} from "@/lib/ephemeralMessages";
import styles from "./EphemeralMessage.module.css";

interface Props {
  row: EphemeralMessageRow;
}

/** Splits `body` on `**bold**` markers and returns alternating text/bold runs.
 *  Keeps it simple — no nested markdown, single pass, every odd index is bold. */
function parseBoldRuns(body: string): React.ReactNode[] {
  const parts = body.split(/\*\*(.+?)\*\*/g);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className={styles.bold}>
        {part}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

/** Clyde-style "Only you can see this" notification. Pure client-side; no
 *  database persistence. Renders inline with the real message stream. */
export default function EphemeralMessage({ row }: Props) {
  const time = useMemo(
    () => formatClock(new Date(row.createdAt).toISOString()),
    [row.createdAt],
  );
  const body = useMemo(() => parseBoldRuns(row.body), [row.body]);
  const handleDismiss = () => dismissEphemeral(row.channelId, row.id);

  return (
    <div className={styles.root}>
      <Image
        className={styles.avatar}
        src="/images/clyde.png"
        alt=""
        width={40}
        height={40}
        aria-hidden="true"
      />
      <div className={styles.content}>
        <div className={styles.header}>
          <span className={styles.name}>Clyde</span>
          <span className={styles.badge}>
            <VerifiedAppBadgeIcon width={16} height={16} />
            <span className={styles.badgeText}>APP</span>
          </span>
          <span className={styles.time}>{time}</span>
        </div>
        <div className={styles.body}>{body}</div>
        <div className={styles.footer}>
          <EyeIcon className={styles.footerIcon} width={16} height={16} />
          <span className={styles.footerText}>Only you can see this</span>
          <span className={styles.dot}>·</span>
          <button
            type="button"
            className={styles.dismiss}
            onClick={handleDismiss}
          >
            Dismiss message
          </button>
        </div>
      </div>
    </div>
  );
}
