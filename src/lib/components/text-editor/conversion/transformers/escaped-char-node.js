/**
 * Characters escaped with a backslash in Markdown that keep the escape, like `\$` in a field with
 * math, where a `$` without one could be read as math.
 */

import { TextNode } from 'lexical';

/**
 * @import { LexicalNode } from 'lexical';
 */

/**
 * Text node holding one escaped character. It shows the character alone, and is exported with its
 * backslash. The `token` mode keeps it from being merged with the text around it or edited.
 */
export class EscapedCharNode extends TextNode {
  /**
   * Get the node type.
   * @returns {string} Type.
   */
  static getType() {
    return 'sui-escaped-char';
  }

  /**
   * Clone the given node.
   * @param {EscapedCharNode} node Node.
   * @returns {EscapedCharNode} New node.
   */
  static clone(node) {
    return new EscapedCharNode(node.__text, node.__key);
  }

  /**
   * Import JSON, for example when the node is pasted.
   * @param {any} serializedNode Input.
   * @returns {EscapedCharNode} New node.
   */
  static importJSON(serializedNode) {
    return new EscapedCharNode('').updateFromJSON(serializedNode);
  }
}

/**
 * Create a node for an escaped character. Call this within an editor update.
 * @param {string} char Character.
 * @returns {EscapedCharNode} Node.
 */
export const $createEscapedCharNode = (char) => new EscapedCharNode(char).setMode('token');

/**
 * Check if the given node is an escaped character.
 * @param {LexicalNode | null | undefined} node Node.
 * @returns {node is EscapedCharNode} Result.
 */
export const $isEscapedCharNode = (node) => node instanceof EscapedCharNode;
