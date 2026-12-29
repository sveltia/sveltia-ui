/**
 * Leaving out the escape of a `*`, `_` or `~` with a space on both sides, so a formula like
 * `a * b * c` stays as written. Such a marker can’t open or close formatting. Neither can some
 * other tildes; see `getLoneTildes()`.
 * @see https://spec.commonmark.org/0.31.2/#left-flanking-delimiter-run
 * @see https://github.com/decaporg/decap-cms/issues/5252
 */

import {
  $isDecoratorNode as isDecoratorNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
} from 'lexical';

import {
  ASCII_PUNCTUATION_REGEX,
  getFirstChar,
  getLastChar,
  LETTER_OR_DIGIT_REGEX,
} from '../markdown/syntax.js';
import { getNodesBeforeOnLine, MAX_LINE_NODES } from './line-nodes.js';
import { getLoneTildes } from './lone-tildes.js';
import { getRawSyntax } from './raw-syntax.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Regular expression to match one or two escaped markers with a space on both sides. A longer run
 * is left out, as kramdown reads a part of it as emphasis in `a *** b *** c`. So is one next to any
 * other whitespace, which kramdown doesn’t take for it.
 */
const ESCAPED_MARKER_REGEX = /(?<= )\\([*_~])(\\\1)?(?= )/g;
/**
 * Regular expression to match a letter or a digit after which a block can’t start. The number of an
 * ordered list item, like `1.`, is left out, as a `*` after it can be a nested list marker. Only
 * the first digit of a number is looked at, which keeps the time linear.
 */
const TEXT_REGEX = /\p{L}|(?<!\d)\p{N}(?!\d*\\?[.)](?:\s|$))/u;
/**
 * Regular expression to match whitespace as Markdown readers take it, unlike `\s`, which also
 * matches a line separator or a byte order mark.
 */
const WHITESPACE_REGEX = /[\p{Zs}\t\n\f\r]/u;
/**
 * Regular expression to match text that can be part of a web or email address.
 */
const ADDRESS_REGEX = /www\.|:\/\/|@/i;

/**
 * What else in the editor can read the markers.
 * @typedef {object} SpacedMarkerReaders
 * @property {string} [characters] Characters that start the syntax of the editor.
 * @property {RegExp[]} [patterns] Patterns of the editor components.
 */

/**
 * Check if there’s a letter or a digit before the given text node on its line; see
 * {@link TEXT_REGEX}. Raw syntax doesn’t count, as it can be a marker that a block can start after,
 * like that of a footnote definition.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const hasTextBeforeOnLine = (node) => {
  /**
   * Check if the given node has a letter or a digit.
   * @param {LexicalNode} sibling Node.
   * @returns {boolean} Result.
   */
  const hasText = (sibling) =>
    !isDecoratorNode(sibling) &&
    !(isTextNode(sibling) && getRawSyntax(sibling) !== undefined) &&
    TEXT_REGEX.test(sibling.getTextContent());

  return getNodesBeforeOnLine(node, { isLast: hasText, limit: MAX_LINE_NODES }).some(hasText);
};

/**
 * Remove the backslashes Lexical adds before the markers with a space on both sides; see
 * {@link ESCAPED_MARKER_REGEX}. The escape is kept without a letter or a digit before it on the
 * line, as it may be at the start of the line, where a `*` is a list marker or makes a thematic
 * break, even if it’s after another marker, like the `:` of a footnote definition. It’s also kept
 * where the syntax of the editor or an editor component would be read from the text without it.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node with its format, in which every
 * backslash starts an escape.
 * @param {SpacedMarkerReaders} [readers] What else in the editor can read the markers.
 * @returns {string} Tidied Markdown.
 */
export const unescapeSpacedMarkers = (node, markdown, { characters = '', patterns = [] } = {}) => {
  const loneTildes = characters.includes('~') ? new Set() : getLoneTildes(node);
  const hasMarkers = markdown.search(ESCAPED_MARKER_REGEX) !== -1;

  if (!hasMarkers && !loneTildes.size) {
    return markdown;
  }

  const lineTextStart = hasTextBeforeOnLine(node) ? 0 : markdown.search(TEXT_REGEX);
  const textStart = lineTextStart === -1 ? Infinity : lineTextStart;
  const offsets = [...node.getTextContent().matchAll(/~/g)].map(({ index }) => index);
  let tildeIndex = -1;

  const tidied = markdown
    .replace(ESCAPED_MARKER_REGEX, (match, char, _second, offset) =>
      offset > textStart && !characters.includes(char) ? match.replaceAll('\\', '') : match,
    )
    .replace(/\\?~|\\[^]/g, (match) => {
      if (!match.endsWith('~')) {
        return match;
      }

      tildeIndex += 1;

      return loneTildes.has(offsets[tildeIndex]) ? '~' : match;
    });

  return patterns.some(
    (pattern) => tidied.search(pattern) !== -1 && markdown.search(pattern) === -1,
  )
    ? markdown
    : tidied;
};

/**
 * Get the character of the given node next to the text node on the given side of it.
 * @param {LexicalNode} sibling Node next to the text node.
 * @param {boolean} isNext Whether the node comes after the text node.
 * @returns {string} Character. A link or an editor component mostly starts and ends with a bracket.
 */
const getAdjacentChar = (sibling, isNext) => {
  if (!isTextNode(sibling)) {
    return isNext ? '[' : ')';
  }

  if (sibling.hasFormat('code')) {
    return '`';
  }

  return (isNext ? getFirstChar : getLastChar)(sibling.getTextContent()) ?? '';
};

/**
 * Check if the markers of a format between the given text node and the one next to it, if any, can
 * be read without a character reference next to them, whatever the reader takes for punctuation. A
 * reference is needed for a word character outside the markers with punctuation inside them, like
 * the `は` in `これは**「大事」**`.
 * @param {TextNode} node Text node.
 * @param {LexicalNode | null} sibling Node next to it.
 * @param {boolean} isNext Whether the sibling comes after the text node.
 * @returns {boolean} Result.
 */
const isPlainEdge = (node, sibling, isNext) => {
  if (!sibling || isLineBreakNode(sibling)) {
    return true;
  }

  // There are no markers in between
  if (
    isTextNode(sibling) &&
    !sibling.hasFormat('code') &&
    sibling.getFormat() === node.getFormat()
  ) {
    return true;
  }

  const char = /** @type {string} */ ((isNext ? getLastChar : getFirstChar)(node.getTextContent()));
  const siblingChar = getAdjacentChar(sibling, isNext);
  const chars = [char, siblingChar];

  return (
    chars.some((c) => WHITESPACE_REGEX.test(c)) ||
    chars.every((c) => LETTER_OR_DIGIT_REGEX.test(c)) ||
    chars.every((c) => ASCII_PUNCTUATION_REGEX.test(c)) ||
    // Outside the markers. A format can go on in a link or a component
    (!node.getFormat() && ASCII_PUNCTUATION_REGEX.test(char)) ||
    (isTextNode(sibling) && !sibling.getFormat() && ASCII_PUNCTUATION_REGEX.test(siblingChar))
  );
};

/**
 * Check if the given text node has a marker whose escape {@link unescapeSpacedMarkers} removes, and
 * can be exported apart from the rest of the line to do so. Lexical only writes the character
 * references that the markers of a format or a web address next to them need when it exports the
 * node itself, so the escape is left where there might be one.
 * @param {TextNode} node Text node.
 * @param {SpacedMarkerReaders} [readers] What else in the editor can read the markers.
 * @returns {boolean} Result.
 * @see https://github.com/sveltia/sveltia-cms/issues/1244
 * @see https://github.com/meta/lexical/issues/10098
 */
export const hasSpacedMarkers = (node, readers) => {
  const text = node.getTextContent();

  // Most text has none
  if (!/ [*_~]|~/.test(text)) {
    return false;
  }

  // The markers of a format go inside the whitespace around the text
  const markdown = (node.getFormat() ? text.trim() : text).replace(/[\\*_~]/g, '\\$&');

  if (unescapeSpacedMarkers(node, markdown, readers) === markdown) {
    return false;
  }

  const previous = node.getPreviousSibling();
  const next = node.getNextSibling();

  if (ADDRESS_REGEX.test(text)) {
    return !node.getFormat() && [previous, next].every((n) => !n || isLineBreakNode(n));
  }

  return isPlainEdge(node, previous, false) && isPlainEdge(node, next, true);
};
