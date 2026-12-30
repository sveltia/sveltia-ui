/**
 * Escaping text that would be read as block syntax at the start of a line.
 */

import { $isListItemNode as isListItemNode } from '@lexical/list';
import {
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $isRootNode as isRootNode,
  $isTextNode as isTextNode,
} from 'lexical';

import { getColumn } from '../markdown/columns.js';
import {
  ATX_HEADING_MARKER,
  countBackslashesBefore,
  DELIMITER_ROW,
  MARKER_END,
  ORDERED_LIST_DELIMITER,
  ORDERED_LIST_NUMBER,
  SETEXT_UNDERLINE,
} from '../markdown/syntax.js';
import { getNodesBeforeOnLine, MAX_LINE_NODES } from './line-nodes.js';
import { getListColumn } from './list-column.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Regular expression to match the block syntax at the start of a line that is escaped with a
 * backslash before its first character: an ATX heading, a bullet list item, a blockquote, a setext
 * heading underline or a thematic break. A `*` bullet is left out, as Lexical already escapes it. A
 * single `-` is a list item rather than a setext heading underline, which comes after it. Any other
 * line of `-` and whitespace is a thematic break.
 */
const BLOCK_SYNTAX_REGEX = new RegExp(
  [
    `^([ \\t]*)(${ATX_HEADING_MARKER}${MARKER_END}`,
    `[-+]${MARKER_END}`,
    '>',
    SETEXT_UNDERLINE,
    '-[ \\t-]*$)',
  ].join('|'),
);

/**
 * Regular expression to match an ordered list item at the start of a line, whose number can’t be
 * escaped, unlike the delimiter after it.
 */
const ORDERED_LIST_ITEM_REGEX = new RegExp(
  `^([ \\t]*${ORDERED_LIST_NUMBER})(${ORDERED_LIST_DELIMITER})${MARKER_END}`,
);

/**
 * Regular expression to match a line that would make a table header row of the line before it, to
 * be escaped like the block syntax.
 */
const DELIMITER_ROW_REGEX = new RegExp(`^([ \\t]*)(?=[|:-])(${DELIMITER_ROW})`);

/**
 * Escape the Markdown block syntax at the start of a line, so text that only looks like a heading,
 * a list item, a blockquote, a setext heading underline, a thematic break or the delimiter row of a
 * table stays text when the Markdown is read again. Lexical already escapes the inline syntax
 * characters, including `*`, `_`,
 * `` ` `` and `~`. After four or more columns of whitespace, the text is left as is, other than a
 * delimiter row: it’s an indented code block, which the editor has as text and where a backslash
 * would show up, or goes on in the paragraph.
 * @param {string} text Exported Markdown of a line start.
 * @param {object} [context] Where the text is.
 * @param {string} [context.indent] Whitespace before the text on its line.
 * @param {boolean} [context.hasIndentedCode] Whether the format has indented code blocks, unlike
 * MDX, where the block syntax can have any indentation.
 * @param {boolean} [context.isInTableCell] Whether the text is in a table cell, where every `|` is
 * escaped later. Another backslash would be read as an escaped one before the end of the cell.
 * @returns {string} Escaped Markdown.
 */
export const escapeBlockSyntax = (
  text,
  { indent = '', hasIndentedCode = true, isInTableCell = false } = {},
) => {
  const [space] = /** @type {RegExpMatchArray} */ (text.match(/^[ \t]*/));

  const escaped =
    hasIndentedCode && getColumn(`${indent}${space}`) > 3
      ? text
      : text.replace(BLOCK_SYNTAX_REGEX, '$1\\$2').replace(ORDERED_LIST_ITEM_REGEX, '$1\\$2');

  return isInTableCell && /^[ \t]*\|/.test(escaped)
    ? escaped
    : escaped.replace(DELIMITER_ROW_REGEX, '$1\\$2');
};

/**
 * Get the column a line starts at after its whitespace.
 * @param {string} text Text.
 * @param {string} indent Whitespace before the text.
 * @returns {number} Column.
 */
const getTextColumn = (text, indent) =>
  getColumn(`${indent}${/** @type {RegExpMatchArray} */ (text.match(/^[ \t]*/))[0]}`);

/**
 * Regular expression to match the whitespace at the start of a line.
 */
const LINE_INDENT_REGEX = /^[ \t\v\f]*/;
/**
 * Check if the given node is text other than inline code.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const isPlainText = (node) => isTextNode(node) && !node.hasFormat('code');

/**
 * Check if the given node is only whitespace.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const isIndent = (node) =>
  isTextNode(node) &&
  !node.hasFormat('code') &&
  node.getTextContent().replace(LINE_INDENT_REGEX, '') === '';

/**
 * Get the whitespace right before the given text node on its line, and check if block syntax can
 * start after it: at the start of a paragraph, a list item or a blockquote, or after a line break,
 * but not in a link or other inline element, in a code block, which is exported verbatim, or on the
 * first line of a heading, which is only parsed for inline syntax. The whitespace can be in nodes
 * of its own, like a tab, or a space with a format, which is exported without markers.
 * @param {TextNode} node Text node.
 * @returns {{ indent: string, isLineStart: boolean, canHaveBlocks: boolean }} Whitespace, result,
 * and whether it could be the start if there were nothing before it.
 */
const getLineContext = (node) => {
  const nodes = getNodesBeforeOnLine(node, {
    /**
     * Stop at the first node that isn’t whitespace.
     * @param {LexicalNode} sibling Node.
     * @returns {boolean} Result.
     */
    isLast: (sibling) => !isIndent(sibling),
    limit: MAX_LINE_NODES,
  }).filter(isIndent);

  const parent = node.getParent();
  const previous = (nodes.at(-1) ?? node).getPreviousSibling();
  const canHaveBlocks = !!parent && !parent.isInline() && parent.getType() !== 'code';

  return {
    canHaveBlocks,
    indent: nodes
      .reverse()
      .map((sibling) => sibling.getTextContent())
      .join(''),
    isLineStart:
      canHaveBlocks &&
      (previous
        ? // With more whitespace than the limit, a needless escape is safe, unlike a missing one
          isLineBreakNode(previous) || nodes.length === MAX_LINE_NODES
        : parent.getType() !== 'heading'),
  };
};

/**
 * Replace a vertical tab or a form feed with a space where it comes after four or more columns of
 * whitespace, as kramdown never finishes reading an indented block that starts with one. Anywhere
 * else, it’s left as is, as it isn’t whitespace in Markdown: a space could move the syntax after it
 * to the start of the line.
 * @param {string} text Text.
 * @param {string} indent Whitespace before the text.
 * @returns {string} Text.
 */
const replaceControlChars = (text, indent) =>
  text.replace(LINE_INDENT_REGEX, (space) => {
    const index = space.search(/[\v\f]/);

    return index > -1 && getColumn(`${indent}${space.slice(0, index)}`) > 3
      ? space.replace(/[\v\f]/g, ' ')
      : space;
  });

/**
 * Regular expression to match the start of a line that can be a link reference definition: a `[`,
 * which can be in a definition list item of kramdown, like `: [a]: b`.
 */
const DEFINITION_START_REGEX = /^(?:[ \t\v\f]*:[ \t]+)*[ \t\v\f]*\[/;

/**
 * Check if there’s nothing before the given node on its line but whitespace and the markers of
 * blocks, so kramdown can read a link reference definition from it.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
export const isDefinitionStart = (node) => {
  /**
   * Check if the given node is only whitespace and markers.
   * @param {LexicalNode} sibling Node.
   * @returns {boolean} Result.
   */
  const isPrefix = (sibling) =>
    isTextNode(sibling) &&
    // The markers of a format come in between
    (!sibling.getFormat() || isIndent(sibling)) &&
    /^(?:[\s:>*+-]|\d+[.)])*$/.test(sibling.getTextContent());

  return getNodesBeforeOnLine(node, {
    /**
     * Stop at the first node with anything else.
     * @param {LexicalNode} sibling Node.
     * @returns {boolean} Result.
     */
    isLast: (sibling) => !isPrefix(sibling),
    limit: MAX_LINE_NODES,
  }).every(isPrefix);
};

/**
 * Escape the brackets at the start of a line that kramdown would take for a link reference
 * definition, like `[a]: b`, which it hides. Its label runs up to the first `]`, even after a
 * backslash, and can have a `[` or formatted text, so the `[` is escaped. So is the `]`, as in
 * CommonMark, the label can start on a line above.
 * @param {TextNode} node Text node.
 * @param {string} text Exported Markdown.
 * @returns {string} Escaped Markdown.
 */
const escapeDefinition = (node, text) => {
  const [start] = text.match(DEFINITION_START_REGEX) ?? [''];
  let line = text.slice(start.length);
  let next = node.getNextSibling();

  while (next && !isLineBreakNode(next) && !/\][^]/.test(line)) {
    line += next.getTextContent();
    next = next.getNextSibling();
  }

  if (!start || !/^[^\]]+\]:/.test(line)) {
    return text;
  }

  const end = text.indexOf(']', start.length);
  const isClosed = end > -1 && countBackslashesBefore(text, end) % 2 === 0;

  return [
    `${start.slice(0, -1)}\\[`,
    isClosed ? `${text.slice(start.length, end)}\\${text.slice(end)}` : text.slice(start.length),
  ].join('');
};

/**
 * Check if the text at the given column is in an indented code block, where a backslash would show
 * up. A list item takes in the indentation of the text at its start, and that of a paragraph in it.
 * @param {TextNode} node Text node.
 * @param {number} column Column.
 * @returns {boolean} Result.
 */
const isIndentedCode = (node, column) => {
  const parent = node.getParent();

  return column > 3 && !isListItemNode(parent) && column - getListColumn(parent) > 3;
};

/**
 * Check if the text at the given column is in a list item, where block syntax can have more
 * indentation than anywhere else. The first line of an item is right after its marker.
 * @param {TextNode} node Text node at the start of a line.
 * @param {number} column Column.
 * @returns {boolean} Result.
 */
const isInItem = (node, column) => {
  const parent = node.getParent();
  const listColumn = getListColumn(parent);

  return (
    !!listColumn &&
    column - listColumn < 4 &&
    !(isListItemNode(parent) && !parent.getChildren().some(isLineBreakNode))
  );
};

/**
 * Escape the pipes at both ends of a line of a paragraph that would be read as a table row, like
 * `| a |`, as the editor takes any such line for a table, even without a delimiter row.
 * @param {TextNode} node Text node, which can be either end of the line, or the whole.
 * @param {string} text Text of the node, or the Markdown exported from it.
 * @returns {string} Escaped text.
 */
export const escapeTableRow = (node, text) => {
  const parent = node.getParent();
  const previous = node.getPreviousSibling();
  const next = node.getNextSibling();
  const isStart = text.startsWith('|') && (!previous || isLineBreakNode(previous));

  const isEnd =
    /(?<!\\)\|[ \t]*$/.test(text) &&
    node.getTextContent().trimEnd().endsWith('|') &&
    (!next || isLineBreakNode(next));

  // Only a paragraph at the top level can become a table
  if ((!isStart && !isEnd) || !isParagraphNode(parent) || !isRootNode(parent.getParent())) {
    return text;
  }

  /** @type {LexicalNode} */
  let first = node;
  /** @type {LexicalNode} */
  let last = node;

  for (
    let sibling = isStart ? null : previous;
    sibling && !isLineBreakNode(sibling);
    sibling = sibling.getPreviousSibling()
  ) {
    first = sibling;
  }

  for (
    let sibling = isEnd ? null : next;
    sibling && !isLineBreakNode(sibling);
    sibling = sibling.getNextSibling()
  ) {
    last = sibling;
  }

  if (
    !isPlainText(first) ||
    !isPlainText(last) ||
    !first.getTextContent().startsWith('|') ||
    !last.getTextContent().trimEnd().endsWith('|') ||
    // There has to be something between the pipes
    (first === last && first.getTextContent().trimEnd().length < 3)
  ) {
    return text;
  }

  const escaped = isEnd ? text.replace(/\|(?=[ \t]*$)/, '\\|') : text;

  return isStart ? `\\${escaped}` : escaped;
};

/**
 * Escape the block syntax at the start of the given text node, if it’s at the start of a line; see
 * {@link escapeBlockSyntax}, {@link escapeDefinition} and {@link replaceControlChars}.
 * @param {TextNode} node Text node.
 * @param {string} text Text of the node, or the Markdown exported from it. A formatted node starts
 * with its own syntax, such as `**`, which is left as is.
 * @param {object} options Options.
 * @param {boolean} options.hasIndentedCode Whether the format has indented code blocks, unlike MDX.
 * @param {boolean} [options.isFormerCode] Whether the text used to be in an indented code block,
 * but is no longer, whatever its indentation.
 * @returns {string} Escaped text.
 */
export const escapeLineStart = (node, text, { hasIndentedCode, isFormerCode = false }) => {
  // Look at the nodes before only if it matters
  const hasBracket = hasIndentedCode && DEFINITION_START_REGEX.test(text);

  if (
    !hasBracket &&
    !/^[ \t]*[\v\f]/.test(text) &&
    escapeBlockSyntax(text, { hasIndentedCode: false }) === text
  ) {
    return text;
  }

  const { indent, isLineStart, canHaveBlocks } = getLineContext(node);
  // Only kramdown needs it, which doesn’t read MDX
  const tidied = hasIndentedCode ? replaceControlChars(text, indent) : text;
  const isInTableCell = node.getParent()?.getParent()?.getType() === 'tablecell';

  if (hasBracket) {
    return canHaveBlocks &&
      !isInTableCell &&
      isDefinitionStart(node) &&
      (isFormerCode || !isIndentedCode(node, getTextColumn(tidied, indent)))
      ? escapeDefinition(node, tidied)
      : tidied;
  }

  return isLineStart
    ? escapeBlockSyntax(tidied, {
        indent,
        hasIndentedCode:
          hasIndentedCode && !isFormerCode && !isInItem(node, getTextColumn(tidied, indent)),
        isInTableCell,
      })
    : tidied;
};
