"use client";

import React, { useCallback } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import type { EditorState } from "lexical";
import { SlashCommandNode } from "./nodes/SlashCommandNode";
import { ArgumentTokenNode } from "./nodes/ArgumentTokenNode";
import SlashTypeaheadPlugin from "./plugins/SlashTypeaheadPlugin";
import styles from "./MessageComposerLexical.module.css";

interface Props {
  placeholder?: string;
  scope?: "dm" | "server";
  onChange?: (state: EditorState) => void;
}

const initialConfig = {
  namespace: "MessageComposerLexical",
  theme: {
    paragraph: styles.paragraph,
  },
  nodes: [SlashCommandNode, ArgumentTokenNode],
  onError(err: Error) {
    console.error("[Lexical]", err);
  },
};

/**
 * Lexical-backed message composer. Currently a scaffold — renders the editor
 * surface, runs the slash typeahead, and inserts SlashCommandNode +
 * ArgumentTokenNode tokens on command pick. Send/submit logic, GIF/sticker
 * pickers, and the OPTIONS popup will move over in the next pass.
 */
export default function MessageComposerLexical({
  placeholder = "Message",
  scope = "server",
  onChange,
}: Props) {
  const handleChange = useCallback(
    (state: EditorState) => {
      onChange?.(state);
    },
    [onChange],
  );

  return (
    <div className={styles.wrap}>
      <LexicalComposer initialConfig={initialConfig}>
        <div className={styles.shell}>
          <PlainTextPlugin
            contentEditable={
              <ContentEditable
                className={styles.editable}
                aria-placeholder={placeholder}
                placeholder={<div className={styles.placeholder}>{placeholder}</div>}
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
          <HistoryPlugin />
          <OnChangePlugin onChange={handleChange} />
          <SlashTypeaheadPlugin scope={scope} />
        </div>
      </LexicalComposer>
    </div>
  );
}
