/**
 * ArgumentTokenNode — an inline DecoratorNode representing one slash-command
 * argument (e.g. the `user` or `message` pill on `/msg`). Backspace next to
 * the token removes the whole chip; clicking it focuses the inner editable
 * value; typing replaces the value.
 */

import React from "react";
import {
  $applyNodeReplacement,
  DecoratorNode,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import ArgumentTokenChip from "./ArgumentTokenChip";

export type SerializedArgumentTokenNode = Spread<
  {
    paramName: string;
    value: string;
    required: boolean;
    kind: "text" | "user" | "gifQuery" | "stickerQuery" | "select";
    type: "argument-token";
    version: 1;
  },
  SerializedLexicalNode
>;

export class ArgumentTokenNode extends DecoratorNode<React.ReactNode> {
  __paramName: string;
  __value: string;
  __required: boolean;
  __kind: "text" | "user" | "gifQuery" | "stickerQuery" | "select";

  static getType(): string {
    return "argument-token";
  }

  static clone(node: ArgumentTokenNode): ArgumentTokenNode {
    return new ArgumentTokenNode(
      node.__paramName,
      node.__value,
      node.__required,
      node.__kind,
      node.__key,
    );
  }

  constructor(
    paramName: string,
    value: string,
    required: boolean,
    kind: "text" | "user" | "gifQuery" | "stickerQuery" | "select" = "text",
    key?: NodeKey,
  ) {
    super(key);
    this.__paramName = paramName;
    this.__value = value;
    this.__required = required;
    this.__kind = kind;
  }

  getParamName(): string {
    return this.__paramName;
  }
  getValue(): string {
    return this.__value;
  }
  isRequired(): boolean {
    return this.__required;
  }
  getKind(): "text" | "user" | "gifQuery" | "stickerQuery" | "select" {
    return this.__kind;
  }

  setValue(value: string): void {
    const writable = this.getWritable();
    writable.__value = value;
  }

  isInline(): boolean {
    return true;
  }

  isKeyboardSelectable(): boolean {
    return true;
  }

  createDOM(): HTMLElement {
    const span = document.createElement("span");
    span.setAttribute("data-lexical-argument", this.__paramName);
    span.className = "lexical-argument-token";
    return span;
  }

  updateDOM(): boolean {
    return false;
  }

  decorate(): React.ReactNode {
    return (
      <ArgumentTokenChip
        nodeKey={this.__key}
        paramName={this.__paramName}
        value={this.__value}
        required={this.__required}
        kind={this.__kind}
      />
    );
  }

  exportJSON(): SerializedArgumentTokenNode {
    return {
      ...super.exportJSON(),
      paramName: this.__paramName,
      value: this.__value,
      required: this.__required,
      kind: this.__kind,
      type: "argument-token",
      version: 1,
    };
  }

  static importJSON(serialized: SerializedArgumentTokenNode): ArgumentTokenNode {
    return $createArgumentTokenNode(
      serialized.paramName,
      serialized.value,
      serialized.required,
      serialized.kind,
    );
  }

  /** Plain-text representation — used by the command-builder to assemble the
   *  final message body on send. */
  getTextContent(): string {
    return this.__value;
  }
}

export function $createArgumentTokenNode(
  paramName: string,
  value = "",
  required = false,
  kind: "text" | "user" | "gifQuery" | "stickerQuery" | "select" = "text",
): ArgumentTokenNode {
  return $applyNodeReplacement(new ArgumentTokenNode(paramName, value, required, kind));
}

export function $isArgumentTokenNode(
  node: LexicalNode | null | undefined,
): node is ArgumentTokenNode {
  return node instanceof ArgumentTokenNode;
}
