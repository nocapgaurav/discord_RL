"use client";

import React from "react";
import styles from "./VoiceChannelStage.module.css";

interface Props {
  /** Voice channel name shown as the big centered title. */
  channelName: string;
}

/**
 * Discord's voice-channel "stage" — the gradient main view shown when a voice
 * channel is open: big centered channel name, "No one is currently in voice",
 * and a Join Voice button. This instance has no real WebRTC voice, so the
 * button is rendered disabled (cursor: not-allowed) — only the channel's text
 * chat (the side panel) is functional.
 */
export default function VoiceChannelStage({ channelName }: Props) {
  return (
    <div className={styles.stage}>
      <div className={styles.center}>
        <h1 className={styles.title}>{channelName}</h1>
        <p className={styles.subtitle}>No one is currently in voice</p>
        <button
          type="button"
          className={styles.joinButton}
          disabled
          title="Voice isn't available in this build"
        >
          Join Voice
        </button>
      </div>
    </div>
  );
}
