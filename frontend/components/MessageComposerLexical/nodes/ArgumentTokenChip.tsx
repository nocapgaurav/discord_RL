"use client";

import React, { useCallback, useState } from "react";
import { $getNodeByKey } from "lexical";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isArgumentTokenNode } from "./ArgumentTokenNode";
import styles from "./tokens.module.css";

interface Props {
  nodeKey: string;
  paramName: string;
  value: string;
  required: boolean;
  kind: "text" | "user" | "gifQuery" | "stickerQuery" | "select";
}

/**
 * Argument pill — renders the `paramName` on the left and an editable input
 * on the right. Editing the input writes back into the underlying Lexical
 * node so the editor's state of truth always reflects what the user typed.
 */
export default function ArgumentTokenChip({
  nodeKey,
  paramName,
  value,
  required,
}: Props) {
  const [editor] = useLexicalComposerContext();
  const [missed, setMissed] = useState(false);

  const onChange = useCallback(
    (next: string) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey);
        if ($isArgumentTokenNode(node)) {
          node.setValue(next);
        }
      });
      if (next) setMissed(false);
    },
    [editor, nodeKey],
  );

  const onBlur = useCallback(() => {
    if (required && !value) setMissed(true);
  }, [required, value]);

  return (
    <span
      className={`${styles.argChip} ${missed ? styles.argChipMissed : ""}`}
      contentEditable={false}
      data-param={paramName}
    >
      <span className={styles.argChipLabel}>{paramName}</span>
      <input
        className={styles.argChipInput}
        value={value}
        placeholder=""
        style={{ width: `${value.length + 1}ch` }}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </span>
  );
}
