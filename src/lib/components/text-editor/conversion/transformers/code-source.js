/**
 * Keeping how a code block was written in the Markdown it was imported from.
 */

import { $getState as getState, $setState as setState, createState } from 'lexical';

import {
  isTrustedRawSyntax,
  isTrustedRawSyntaxEdit,
  trustRawSyntax,
  trustRawSyntaxEdit,
} from './trusted-raw-syntax.js';

/**
 * @import { CodeNode } from '@lexical/code-core';
 */

/**
 * How a code block was written.
 * @typedef {object} CodeSource
 * @property {string} fence Opening fence, made of backticks or tildes.
 * @property {string} info Info string, with any whitespace before it.
 * @property {string} language Language in the info string, or an empty string if it has none.
 * @property {string} meta Rest of the info string after the language.
 * @property {string} indent Whitespace before the fence.
 * @property {number} listDepth Number of list items it was in, which are above it in the editor.
 * @property {boolean} isInNote Whether it was in a footnote or a definition of kramdown, but not in
 * a list item.
 */

/**
 * State of a code block node holding its {@link CodeSource} as JSON. The user doesn’t see any of
 * it, and a part of the info string can be HTML in kramdown, which reads a fence with more than a
 * language in it as text. So like raw syntax, it’s only taken from an editor of the page.
 */
const codeSourceState = createState('suiCodeSource', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {string} JSON, or an empty string.
   */
  parse: (value) => (typeof value === 'string' && isTrustedRawSyntax(value, 'code') ? value : ''),
  /**
   * Remember a value written to JSON.
   * @param {string} value Value.
   * @returns {string} Value.
   */
  unparse: (value) => {
    trustRawSyntax(value, 'code');

    return value;
  },
});

/**
 * Get how a code block was written in the Markdown it was imported from.
 * @param {CodeNode} node Code block.
 * @returns {CodeSource | undefined} Source, or `undefined` if it wasn’t imported.
 */
export const getCodeSource = (node) => {
  const value = getState(node, codeSourceState);

  return value ? JSON.parse(value) : undefined;
};

/**
 * Remember how a code block was written.
 * @param {CodeNode} node Code block.
 * @param {CodeSource} source Source.
 */
export const setCodeSource = (node, source) => {
  setState(node, codeSourceState, JSON.stringify(source));
};

/**
 * Remember the code of a code block that is being copied along with its source; see
 * {@link $dropUntrustedCodeSource}.
 * @param {CodeNode} node Code block.
 */
export const $trustCodeSource = (node) => {
  const value = getState(node, codeSourceState);

  if (value) {
    trustRawSyntaxEdit(value, node.getTextContent());
  }
};

/**
 * Forget how a pasted code block was written unless it’s one of an editor of the page as a whole.
 * The state can only check the source, so any code could otherwise come with it, while kramdown
 * reads a fence with more than a language in it as text, and so is the code.
 * @param {CodeNode} node Code block.
 */
export const $dropUntrustedCodeSource = (node) => {
  const value = getState(node, codeSourceState);

  if (value && !isTrustedRawSyntaxEdit(value, node.getTextContent())) {
    setState(node, codeSourceState, '');
  }
};
