"use client";

import React from "react";
import styles from "./tokens.module.css";

interface Props {
  nodeKey: string;
  commandName: string;
}

/** Visual chip for a SlashCommandNode — rendered by Lexical's DecoratorNode. */
export default function SlashCommandChip({ commandName }: Props) {
  return (
    <span className={styles.slashChip} contentEditable={false} data-command={commandName}>
      <span className={styles.slashChipSlash}>/</span>
      <span className={styles.slashChipName}>{commandName}</span>
    </span>
  );
}
