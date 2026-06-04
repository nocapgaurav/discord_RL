"use client";

import React from "react";
import Avatar from "@/components/common/Avatar/Avatar";
import styles from "./GroupAvatar.module.css";

export interface GroupAvatarParticipant {
  userId: number;
  avatarUrl?: string | null;
  displayName?: string | null;
}

interface Props {
  /** Up to 2 participants form the visible facepile (back + front). Extra
   *  participants are ignored — Discord's group-DM icon only ever shows two. */
  participants: GroupAvatarParticipant[];
  /** Container width/height in px. Faces are rendered at ~66% of this. */
  size?: number;
  className?: string;
}

/**
 * Discord-style diagonal facepile. Two avatars overlap inside one circle:
 * the back face sits at the top-left, the front face at the bottom-right,
 * with a thin ring in the surrounding background color separating them
 * (approximates Discord's SVG `diagonal-facepile-back` mask).
 */
export default function GroupAvatar({ participants, size = 48, className }: Props) {
  if (participants.length === 0) return null;

  // Single participant degenerates to a normal centered avatar.
  if (participants.length === 1) {
    const only = participants[0];
    return (
      <Avatar
        src={only.avatarUrl}
        alt={only.displayName ?? ""}
        seed={only.userId}
        size={size}
        className={className}
      />
    );
  }

  const [back, front] = participants;
  const faceSize = Math.round(size * 0.6667);

  return (
    <div
      className={`${styles.wrap} ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <div className={`${styles.face} ${styles.back}`}>
        <Avatar
          src={back.avatarUrl}
          alt={back.displayName ?? ""}
          seed={back.userId}
          size={faceSize}
        />
      </div>
      <div className={`${styles.face} ${styles.front}`}>
        <Avatar
          src={front.avatarUrl}
          alt={front.displayName ?? ""}
          seed={front.userId}
          size={faceSize}
        />
      </div>
    </div>
  );
}
