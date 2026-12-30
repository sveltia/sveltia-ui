/**
 * Keeping the backslash of an escaped `!` that has a link after it, like `\![a](b)`, which would be
 * an image without it. An image the editor has no component for is a `!` with a link too, so the
 * two are only told apart by how they were written.
 */

import { $getState as getState, $setState as setState, createState } from 'lexical';

import { ESCAPED_BANG_PLACEHOLDER } from '../placeholder-chars.js';

/**
 * @import { TextNode } from 'lexical';
 */

/**
 * State of a text node ending with an escaped `!`.
 */
const escapedBangState = createState('suiEscapedBang', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {boolean} Result.
   */
  parse: (value) => value === true,
});

/**
 * Remember that the `!` at the end of the given node was escaped, if it was. The placeholder that
 * tells so has to be in the text still, or in the Markdown it was imported from.
 * @param {TextNode} node Text node with the placeholder, before it’s removed.
 */
export const $rememberEscapedBang = (node) => {
  if (node.getTextContent().endsWith(`${ESCAPED_BANG_PLACEHOLDER}!`)) {
    setState(node, escapedBangState, true);
  }
};

/**
 * Check if the given text node ends with a `!` that was escaped and still has a link after it.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isEscapedBang = (node) =>
  getState(node, escapedBangState) &&
  node.getTextContent().endsWith('!') &&
  !!node.getNextSibling();
