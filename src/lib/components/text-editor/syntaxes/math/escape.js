/**
 * Escaping text that would be read as math.
 */

import { $isLineBreakNode as isLineBreakNode, $isTextNode as isTextNode } from 'lexical';

import { $isEscapedCharNode as isEscapedCharNode } from '../../conversion/transformers/escaped-char-node.js';
import {
  cacheResult,
  getCachedResult,
  getCacheKey,
} from '../../conversion/transformers/export-cache.js';
import { readMathToken } from './token.js';

/**
 * @import { LexicalNode } from 'lexical';
 */

/**
 * Text of a node and what follows it in its block.
 * @typedef {object} RestOfBlock
 * @property {number} format Format the text starts with.
 * @property {string} text Text, without the syntax of any format or link.
 */

/**
 * Get what stands for the markers of a format where it changes, as they come in between.
 * @param {number} format Format of a node.
 * @param {number} nextFormat Format of what follows.
 * @returns {string} Marker, or nothing if the format stays.
 */
const getMarker = (format, nextFormat) => (nextFormat === format ? '' : '*');

/**
 * Get the text of the given node.
 * @param {LexicalNode} node Node.
 * @returns {RestOfBlock} Text and its format.
 */
const getNodeText = (node) => {
  if (isLineBreakNode(node)) {
    return { format: 0, text: '\n' };
  }

  const text = node.getTextContent();

  if (!isTextNode(node)) {
    return { format: 0, text };
  }

  // A `$` in code can’t close math, so the backticks are kept
  if (node.hasFormat('code')) {
    return { format: 0, text: `\`${text}\`` };
  }

  return { format: node.getFormat(), text: `${isEscapedCharNode(node) ? '\\' : ''}${text}` };
};

/**
 * Get the text from the given node to the end of its block, which is remembered along with that
 * from each of the nodes after it.
 * @param {LexicalNode | null} node Node.
 * @returns {RestOfBlock} Text and the format it starts with.
 */
const getRestOfBlock = (node) => {
  /** @type {LexicalNode[]} */
  const nodes = [];
  /** @type {RestOfBlock | undefined} */
  let rest;
  let current = node;

  while (current && !rest) {
    rest = getCachedResult(getCacheKey('rest', current.getKey()));

    if (!rest) {
      nodes.push(current);

      const parent = current.getParent();

      // Go on after a link
      current = current.getNextSibling() ?? (parent?.isInline() ? parent.getNextSibling() : null);
    }
  }

  return nodes.reduceRight(
    (following, item) => {
      const { format, text } = getNodeText(item);

      return cacheResult(getCacheKey('rest', item.getKey()), {
        format,
        text: `${text}${getMarker(format, following.format)}${following.text}`,
      });
    },
    rest ?? { format: 0, text: '' },
  );
};

/**
 * Get the text that follows the given node in its block, which math that starts in the node can run
 * into. Call this within an editor read or update.
 * @param {LexicalNode} node Node, whose own markers are in its Markdown already.
 * @returns {string} Text, without the syntax of any format or link.
 */
export const getFollowingText = (node) => {
  const parent = node.getParent();

  const { format, text } = getRestOfBlock(
    node.getNextSibling() ?? (parent?.isInline() ? parent.getNextSibling() : null),
  );

  return `${getMarker(0, format)}${text}`;
};

/**
 * Escape the dollar signs of the text that would be read as math. Anything else, like the `$` of an
 * amount of money, is left as is.
 * @param {string} markdown Markdown exported from a text node with its format, in which every
 * backslash starts an escape.
 * @param {string} [following] Text after it in the same block.
 * @param {(text: string, index: number) => number | undefined} [getOtherEnd] Function to get the
 * end of a token of another syntax at the given index, whose `$` is left to that syntax.
 * @returns {string} Escaped Markdown.
 */
export const escapeMath = (markdown, following = '', getOtherEnd = () => undefined) => {
  const text = following ? `${markdown}${following}` : markdown;
  let result = '';
  let copied = 0;

  for (let index = 0; index < markdown.length; index += 1) {
    if (markdown[index] === '\\') {
      index += 1;
    } else if (
      markdown[index] === '$' &&
      index === markdown.length - 1 &&
      following.startsWith('$')
    ) {
      // It would make `$$` with the math after it
      result += `${markdown.slice(copied, index)}\\$`;
      copied = markdown.length;
    } else if (markdown[index] === '$' && getOtherEnd(markdown, index)) {
      index = /** @type {number} */ (getOtherEnd(markdown, index)) - 1;
    } else if (markdown[index] === '$') {
      // Checked with and without what follows, as the syntax of a format can come in between
      const token =
        readMathToken(markdown, index) ?? (following ? readMathToken(text, index) : null);

      if (token) {
        const end = Math.min(token.end, markdown.length);

        const escaped = markdown
          .slice(index, end)
          .replace(/\\[^]|\$/g, (match) => (match === '$' ? '\\$' : match));

        result += markdown.slice(copied, index) + escaped;
        copied = end;
        index = end - 1;
      }
    }
  }

  return result + markdown.slice(copied);
};
