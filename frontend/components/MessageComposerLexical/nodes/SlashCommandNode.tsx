/**
 * SlashCommandNode — an inline, immutable text token that represents `/<cmd>`
 * inside the Lexical editor. Renders as a styled pill, but the cursor walks
 * over it like text (browser Selection sees it as a single atomic node).
 *
 * Discord's chat input uses the same pattern: each token is a leaf node so
 * Backspace, Delete, ArrowLeft/Right, and selection work without custom
 * handling — Lexical drives them via the standard Selection API.
 */

import React from "react";
import {
  $applyNodeReplacement,
  DecoratorNode,
  type DOMConversionMap,
  type DOMConversionOutput,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import SlashCommandChip from "./SlashCommandChip";

export type SerializedSlashCommandNode = Spread<
  {
    commandName: string;
    type: "slash-command";
    version: 1;
  },
  SerializedLexicalNode
>;

export class SlashCommandNode extends DecoratorNode<React.ReactNode> {
  __commandName: string;

  static getType(): string {
    return "slash-command";
  }

  static clone(node: SlashCommandNode): SlashCommandNode {
    return new SlashCommandNode(node.__commandName, node.__key);
  }

  constructor(commandName: string, key?: NodeKey) {
    super(key);
    this.__commandName = commandName;
  }

  getCommandName(): string {
    return this.__commandName;
  }

  /** Inline so the cursor sits next to it like a normal text token. */
  isInline(): boolean {
    return true;
  }

  isKeyboardSelectable(): boolean {
    return true;
  }

  /** Atomic-on-delete: Backspace next to the chip removes it whole, matching
   *  Discord's behavior. */
  canInsertTextBefore(): boolean {
    return true;
  }
  canInsertTextAfter(): boolean {
    return true;
  }

  createDOM(): HTMLElement {
    const span = document.createElement("span");
    span.setAttribute("data-lexical-slash-command", this.__commandName);
    span.className = "lexical-slash-command";
    return span;
  }

  updateDOM(): boolean {
    return false;
  }

  decorate(): React.ReactNode {
    return <SlashCommandChip nodeKey={this.__key} commandName={this.__commandName} />;
  }

  /** Serialization keeps the chip across copy/paste and undo/redo. */
  exportJSON(): SerializedSlashCommandNode {
    return {
      ...super.exportJSON(),
      commandName: this.__commandName,
      type: "slash-command",
      version: 1,
    };
  }

  static importJSON(serialized: SerializedSlashCommandNode): SlashCommandNode {
    return $createSlashCommandNode(serialized.commandName);
  }

  static importDOM(): DOMConversionMap | null {
    return {
      span: (el: HTMLElement) => {
        const name = el.getAttribute("data-lexical-slash-command");
        if (!name) return null;
        return {
          conversion: (domNode: HTMLElement): DOMConversionOutput => ({
            node: $createSlashCommandNode(
              domNode.getAttribute("data-lexical-slash-command") ?? "",
            ),
          }),
          priority: 1,
        };
      },
    };
  }

  /** Plain-text representation used when serializing to a message body. */
  getTextContent(): string {
    return `/${this.__commandName}`;
  }
}

export function $createSlashCommandNode(commandName: string): SlashCommandNode {
  return $applyNodeReplacement(new SlashCommandNode(commandName));
}

export function $isSlashCommandNode(
  node: LexicalNode | null | undefined,
): node is SlashCommandNode {
  return node instanceof SlashCommandNode;
}
