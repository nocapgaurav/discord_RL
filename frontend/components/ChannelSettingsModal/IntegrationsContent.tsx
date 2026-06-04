"use client";

import React from "react";
import Image from "next/image";
import type { Channel } from "@/lib/discord";
import { WebhookIcon, ChannelFollowIcon } from "@/components/icons";
import styles from "./IntegrationsContent.module.css";

interface Props {
  channel: Channel;
}

export default function IntegrationsContent({ channel }: Props) {
  void channel; // referenced when webhook + follower lists are wired up.
  return (
    <div className={styles.root}>
      <h1 className={styles.heading}>Integrations</h1>
      <p className={styles.subhead}>
        Customize your server with integrations. Manage webhooks and followed
        channels that post into this channel.{" "}
        <span className={styles.linkLike}>
          Learn more about managing integrations.
        </span>
      </p>

      <div className={styles.divider} />

      <div className={styles.row}>
        <WebhookIcon className={styles.rowIcon} width={32} height={32} />
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>Webhooks</span>
          <span className={styles.rowMeta}>0 webhooks</span>
        </div>
        <button type="button" className={styles.primaryBtn} disabled>
          Create Webhook
        </button>
      </div>

      <div className={styles.row}>
        <ChannelFollowIcon
          className={styles.rowIcon}
          width={32}
          height={32}
        />
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>Channels Followed</span>
          <span className={styles.rowMeta}>0 channels</span>
        </div>
        <button type="button" className={styles.primaryBtn} disabled>
          Learn More
        </button>
      </div>

      <div className={styles.illustrationWrap}>
        <Image
          src="/svg/illustrations/integrations.svg"
          alt=""
          width={660}
          height={188}
          className={styles.illustration}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
