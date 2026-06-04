"use client";

import React from "react";
import { ForumIcon } from "@/components/icons";
import styles from "./ForumPostIntro.module.css";

interface Props {
  /** Post title (the thread name). */
  name: string;
}

/**
 * Forum-post view header: a large forum-bubble icon + the post title. Mirrors
 * Discord's forum thread intro (distinct from the generic "Started by X" thread
 * intro). The day-separator + OP message render below it in the MessageList.
 */
export default function ForumPostIntro({ name }: Props) {
  return (
    <div className={styles.intro}>
      <div className={styles.iconWrap}>
        <ForumIcon width={40} height={40} />
      </div>
      <h1 className={styles.title}>{name}</h1>
    </div>
  );
}
