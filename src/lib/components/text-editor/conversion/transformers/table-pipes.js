/**
 * Keeping the pipes in the Liquid code in the inline code of a table cell, which don’t separate
 * cells, as Liquid is run first; see `createTableTransformer()`.
 */

import { $getState as getState, $setState as setState, createState } from 'lexical';

import { LIQUID_CODE_REGEX } from '../markdown/liquid-syntax.js';
import { LIQUID_PIPE_PLACEHOLDER } from '../placeholder-chars.js';

/**
 * @import { TextNode } from 'lexical';
 */

/**
 * State of inline code imported from a table cell with such a pipe, holding the code.
 */
const codePipesState = createState('suiCodePipes', {
  /**
   * Ignore a value from JSON, which can come from anywhere. The pipes are only escaped then.
   * @returns {string} Empty string.
   */
  parse: () => '',
});

/**
 * Check if the given text node is in a table cell.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isInTableCell = (node) =>
  node.getParents().some((parent) => parent.getType() === 'tablecell');

/**
 * Replace the pipes in the Liquid code in a text with placeholders.
 * @param {string} text Text.
 * @returns {string} Text with the placeholders.
 */
export const hideLiquidPipes = (text) =>
  text.replace(LIQUID_CODE_REGEX, (code) => code.replace(/(?<!\\)\|/g, LIQUID_PIPE_PLACEHOLDER));

/**
 * Remember that the pipes in the given inline code aren’t escaped, before the placeholders are
 * removed from it.
 * @param {TextNode} node Text node.
 * @param {string} code Code without the placeholders.
 */
export const $rememberCodePipes = (node, code) => {
  if (node.hasFormat('code') && node.getTextContent().includes(LIQUID_PIPE_PLACEHOLDER)) {
    setState(node, codePipesState, code);
  }
};

/**
 * Get the text of the given inline code, with placeholders for the pipes that weren’t escaped,
 * unless it has been edited or moved out of the table since.
 * @param {TextNode} node Text node.
 * @returns {string} Text.
 */
export const hideCodePipes = (node) => {
  const text = node.getTextContent();

  return !!text && getState(node, codePipesState) === text && isInTableCell(node)
    ? hideLiquidPipes(text)
    : text;
};
