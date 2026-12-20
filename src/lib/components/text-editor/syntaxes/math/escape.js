/**
 * Escaping text that would be read as math.
 */

import { $isLineBreakNode as isLineBreakNode, $isTextNode as isTextNode } from 'lexical';

import { $isEscapedCharNode as isEscapedCharNode } from '../../conversion/transformers/escaped-char-node.js';
import { readMathToken } from './token.js';

/**
 * @import { LexicalNode } from 'lexical';
 */

/**
 * Get the text that follows the given node in its block, which math that starts in the node can run
 * into. Call this within an editor read or update.
 * @param {LexicalNode} node Node.
 * @returns {string} Text, without the syntax of any format or link.
 */
export const getFollowingText = (node) => {
  let text = '';
  // The node’s own markers are in its Markdown already
  let format = 0;
  /** @type {LexicalNode | null} */
  let current = node;

  /**
   * Get what stands for the markers of a format where it changes, as they come in between.
   * @param {number} next Format of what follows.
   * @returns {string} Marker, or nothing if the format stays.
   */
  const getMarker = (next) => {
    const marker = next === format ? '' : '*';

    format = next;

    return marker;
  };

  /**
   * Get the text of the given node.
   * @param {LexicalNode} sibling Node.
   * @returns {string} Text.
   */
  const getText = (sibling) => {
    if (isLineBreakNode(sibling)) {
      return `${getMarker(0)}\n`;
    }

    const content = sibling.getTextContent();

    if (!isTextNode(sibling)) {
      return content;
    }

    // A `$` in code can’t close math, so the backticks are kept
    if (sibling.hasFormat('code')) {
      return `${getMarker(0)}\`${content}\``;
    }

    return `${getMarker(sibling.getFormat())}${isEscapedCharNode(sibling) ? '\\' : ''}${content}`;
  };

  while (current) {
    text += current.getNextSiblings().map(getText).join('');
    // Go on after a link
    current = current.getParent();
    current = current?.isInline() ? current : null;
  }

  return text;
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
  const text = `${markdown}${following}`;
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
      const token = readMathToken(markdown, index) ?? readMathToken(text, index);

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
