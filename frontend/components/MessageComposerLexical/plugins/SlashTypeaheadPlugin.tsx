"use client";

import React, { useCallback } from "react";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { createPortal } from "react-dom";
import {
  BUILT_IN_COMMANDS,
  SlashCommand,
  visibleCommands,
} from "@/components/SlashCommandPopup/slashCommands";
import SlashCommandPopup from "@/components/SlashCommandPopup";
import { $createSlashCommandNode } from "../nodes/SlashCommandNode";
import { $createArgumentTokenNode } from "../nodes/ArgumentTokenNode";
import { $createTextNode, $getSelection, $isRangeSelection } from "lexical";

class CommandOption extends MenuOption {
  cmd: SlashCommand;
  constructor(cmd: SlashCommand) {
    super(cmd.name);
    this.cmd = cmd;
  }
}

interface Props {
  scope?: "dm" | "server";
}

/**
 * Detects `/<word>` at the cursor and shows the slash-command popup. On select
 * it replaces the `/word` typeahead text with a SlashCommandNode + one
 * ArgumentTokenNode per required param.
 */
export default function SlashTypeaheadPlugin({ scope = "server" }: Props) {
  const [editor] = useLexicalComposerContext();

  const checkForTriggerMatch = useBasicTypeaheadTriggerMatch("/", {
    minLength: 0,
    maxLength: 32,
  });

  const onSelect = useCallback(
    (option: CommandOption, matchingString: string) => {
      void matchingString; // currently unused — we always replace the whole match
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        // Remove the typed `/word` typeahead text.
        const anchor = selection.anchor;
        const node = anchor.getNode();
        if (node.getType() === "text") {
          const text = node.getTextContent();
          const before = text.slice(0, anchor.offset - matchingString.length - 1);
          (node as { setTextContent(s: string): void }).setTextContent(before);
        }
        const slashNode = $createSlashCommandNode(option.cmd.name);
        selection.insertNodes([slashNode, $createTextNode(" ")]);
        for (const param of option.cmd.params ?? []) {
          if (!param.required) continue;
          const tok = $createArgumentTokenNode(
            param.name,
            "",
            param.required,
            param.kind ?? "text",
          );
          selection.insertNodes([tok, $createTextNode(" ")]);
        }
      });
    },
    [editor],
  );

  const commands = visibleCommands(scope);

  return (
    <LexicalTypeaheadMenuPlugin<CommandOption>
      onQueryChange={() => {}}
      onSelectOption={(option, _node, closeMenu, matchingString) => {
        onSelect(option, matchingString);
        closeMenu();
      }}
      triggerFn={checkForTriggerMatch}
      options={commands.map((c) => new CommandOption(c))}
      menuRenderFn={(anchorElementRef, { selectedIndex, selectOptionAndCleanUp, setHighlightedIndex }) => {
        if (!anchorElementRef.current) return null;
        return createPortal(
          <div style={{ position: "absolute", bottom: "100%", left: 0, width: "100%" }}>
            <SlashCommandPopup
              commands={commands}
              recentCount={0}
              selectedIndex={selectedIndex ?? 0}
              onHover={(i) => setHighlightedIndex(i)}
              onSelect={(cmd) => {
                const idx = commands.findIndex((c) => c.name === cmd.name);
                if (idx >= 0) selectOptionAndCleanUp(new CommandOption(BUILT_IN_COMMANDS[idx]));
              }}
            />
          </div>,
          anchorElementRef.current,
        );
      }}
    />
  );
}
