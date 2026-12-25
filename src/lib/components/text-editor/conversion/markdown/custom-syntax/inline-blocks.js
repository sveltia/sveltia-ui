/**
 * Finding the blocks with inline content in Markdown, like paragraphs, headings and table cells.
 */

import { isMathSource } from '../../../syntaxes/math/token.js';
import { SYNTAX_FILL_PLACEHOLDER } from '../../placeholder-chars.js';
import { getColumn } from '../line-indents.js';
import {
  ATX_HEADING_MARKER,
  countBackslashesBefore,
  LIST_MARKER,
  MARKER_END,
  SETEXT_UNDERLINE,
  THEMATIC_BREAK,
} from '../syntax.js';

/**
 * @import { TextEditorSyntaxToken } from '#lib/typedefs.js';
 * @import { Range } from './delimiter-runs.js';
 */

/**
 * Block with inline content.
 * @typedef {Range & { isParagraph?: boolean }} Block
 */

/**
 * List item.
 * @typedef {object} ListItem
 * @property {number} column Column at which the content starts.
 * @property {number} depth Number of the quotes the item is in.
 */

/**
 * Regular expression to match the markers of the quotes and list items a line starts with.
 */
const CONTAINER_MARKERS_REGEX = new RegExp(`^(?:[ \\t]*(?:>|${LIST_MARKER}${MARKER_END}))*`);

/**
 * Regular expression to match a line that is a block on its own after the indentation, which can be
 * of any size in MDX.
 */
const SINGLE_LINE_BLOCK_REGEX = new RegExp(
  `^(?:${ATX_HEADING_MARKER}${MARKER_END}|${THEMATIC_BREAK})`,
);

/**
 * Regular expression to match the opening fence of a code block, capturing the fence.
 */
const OPENING_FENCE_REGEX = /^(`{3,}(?=[^`]*$)|~{3,})/;
/**
 * Regular expression to match a line that makes the paragraph before it a heading.
 */
const SETEXT_UNDERLINE_REGEX = new RegExp(`^${SETEXT_UNDERLINE}`);
/**
 * Regular expression to match the delimiter row of a table without the whitespace around it. Each
 * part can only be matched one way, so a long run of spaces doesn’t take quadratic time.
 * @see https://github.github.com/gfm/#delimiter-row
 */
const TABLE_DELIMITER_ROW_REGEX = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;
/**
 * Regular expression to match the label a footnote definition starts with.
 */
const FOOTNOTE_LABEL_REGEX = /^\[\^[^\s[\]]+\]:/;
/**
 * Regular expression to match the start of a line with a list item that can interrupt a paragraph:
 * one that isn’t empty, and starts with 1 if it’s numbered. A `-` alone is a heading underline.
 * @see https://spec.commonmark.org/0.31.2/#lists
 */
const INTERRUPTING_LIST_ITEM_REGEX = /^[ \t>]*(?:-(?:[ \t]|$)|(?:[+*]|1[.)])[ \t]+\S)/;
/**
 * Regular expression to match the first line of a block of math, if nothing comes before it. Like
 * a fence, the opening `$$` can be followed by text.
 */
const MATH_BLOCK_REGEX = /^\$\$+[^$\n]*\n/;

/**
 * Get the markers of the quotes and list items the given line starts with.
 * @param {string} line Line.
 * @returns {string} Markers with the whitespace around them.
 */
export const getContainerMarkers = (line) =>
  /** @type {RegExpMatchArray} */ (line.match(CONTAINER_MARKERS_REGEX))[0];

/**
 * Normalize the label of a link definition or a footnote, which is case-insensitive.
 * @param {string} label Label.
 * @returns {string} Normalized label.
 */
export const normalizeLabel = (label) =>
  label.replace(/\s+/g, ' ').trim().toLowerCase().toUpperCase();

/**
 * Find the cells of a table row. A pipe separates them unless it’s escaped, even in a code span or
 * other syntax.
 * @param {string} value Markdown.
 * @param {number} start Start index of the row.
 * @param {number} end End index of the row.
 * @returns {Range[]} Cells.
 * @see https://github.github.com/gfm/#tables-extension-
 */
const findCells = (value, start, end) => {
  /** @type {Range[]} */
  const cells = [];
  let cellStart = start;

  for (let index = start; index < end; index += 1) {
    if (value[index] === '|' && countBackslashesBefore(value, index) % 2 === 0) {
      cells.push({ start: cellStart, end: index });
      cellStart = index + 1;
    }
  }

  cells.push({ start: cellStart, end });

  // There is no cell before the first pipe or after the last one if they’re at the ends of the row
  return cells.filter(
    (cell, index) =>
      (index > 0 && index < cells.length - 1) || !!value.slice(cell.start, cell.end).trim(),
  );
};

/**
 * Remove the spaces and tabs around a line, and the carriage return at the end of it. Any other
 * whitespace, like a non-breaking space, is text.
 * @param {string} line Line.
 * @param {number} start Index to start at.
 * @returns {{ content: string, offset: number }} Rest of the line, and its index.
 */
const trimLine = (line, start) => {
  let offset = start;
  let end = line.length;

  while (offset < end && ' \t\r'.includes(line[offset])) {
    offset += 1;
  }

  while (end > offset && ' \t\r'.includes(line[end - 1])) {
    end -= 1;
  }

  return { content: line.slice(offset, end), offset };
};

/**
 * Check if the given syntax is math that is a part of a paragraph, or an escaped dollar sign. A
 * custom syntax can have expressions that start with a dollar sign as well, like `${a}`.
 * @param {string} source Source of the syntax.
 * @param {boolean} isFirst Whether it’s the first syntax on the line, so it can be a block.
 * @returns {boolean} Result.
 */
const isInlineMath = (source, isFirst) =>
  source === '\\$' || (isMathSource(source) && !(isFirst && MATH_BLOCK_REGEX.test(source)));

/**
 * Check if a line with nothing but the given syntax is still a paragraph: it has inline math, or,
 * in MDX, an expression right after another one. Any other syntax is a block on its own, including
 * the tags of a custom syntax, which can start with the same characters, like `{{< a >}}`.
 * @param {string} value Markdown.
 * @param {TextEditorSyntaxToken[]} tokens Syntax on the line.
 * @param {boolean} hasBraceExpressions Whether the syntax has expressions like those of MDX.
 * @returns {boolean} Result.
 */
const isParagraphSyntax = (value, tokens, hasBraceExpressions) =>
  tokens.some(
    ({ type, start, end }, index) =>
      type !== 'tag' &&
      (isInlineMath(value.slice(start, end), index === 0) ||
        (hasBraceExpressions &&
          index > 0 &&
          tokens[index - 1].type !== 'tag' &&
          value[start] === '{' &&
          value[tokens[index - 1].start] === '{')),
  );

/**
 * Find the blocks with inline content: paragraphs, headings and table cells.
 * @param {string} value Markdown.
 * @param {string} maskedValue Same Markdown, with syntax replaced with placeholders.
 * @param {TextEditorSyntaxToken[]} tokens Syntax in the Markdown.
 * @param {(lineStart: number) => string | undefined} getContainer Function to get a string that’s
 * the same for two lines in the same blockquote and list item.
 * @param {Set<string>} labels Set to add the labels of the footnotes to, like `^1`.
 * @param {boolean} hasBraceExpressions Whether the syntax has expressions like those of MDX.
 * @returns {Block[]} Blocks in order.
 */
export const findInlineBlocks = (
  value,
  maskedValue,
  tokens,
  getContainer,
  labels,
  hasBraceExpressions,
) => {
  /** @type {Block[]} */
  const blocks = [];
  /**
   * Paragraph the next line can continue.
   * @type {Block | undefined}
   */
  let paragraph;
  /**
   * Whether the paragraph goes on after its blockquote, list item or footnote, where it can’t be a
   * table.
   */
  let isLazy = false;
  /**
   * Container and blockquote level of the line the last paragraph or table starts on.
   * @type {string | undefined}
   */
  let blockContainer;
  let blockDepth = 0;
  /** Start of the last line, without the container markers and the lines syntax on it starts on. */
  let previousStart = 0;
  /**
   * Nested list items the current line is in.
   * @type {ListItem[]}
   */
  const listItems = [];
  /** Whether the last line is a list item without content, which ends at a blank line. */
  let isListItemEmpty = false;
  /**
   * Regular expression to match the closing fence of the code block the line is in.
   * @type {RegExp | undefined}
   */
  let closingFenceRegex;
  let isInFootnote = false;
  let isInTable = false;
  let lineStart = 0;
  let tokenIndex = 0;

  maskedValue.split('\n').forEach((line) => {
    const markers = getContainerMarkers(line);
    const trimmedLine = trimLine(line, markers.length);
    const [footnoteLabel] = trimmedLine.content.match(FOOTNOTE_LABEL_REGEX) ?? [];

    // The label of a footnote is a container marker as well
    const { content, offset } = footnoteLabel
      ? trimLine(line, trimmedLine.offset + footnoteLabel.length)
      : trimmedLine;

    const start = lineStart + offset;
    const end = start + content.length;
    const container = getContainer(lineStart);
    const { length: depth } = markers.replace(/[^>]/g, '');
    const hasListMarker = /[-+*.)]/.test(markers);
    /**
     * Column of each `>` the line starts with, followed by that of the text after them.
     * @type {number[]}
     */
    const quoteColumns = [];
    let textColumn = 0;

    [.../** @type {RegExpMatchArray} */ (line.match(/^[ \t>]*/))[0]].forEach((char) => {
      if (char === '>') {
        quoteColumns.push(textColumn);
      }

      textColumn = getColumn(char, textColumn);
    });

    quoteColumns.push(textColumn);

    /**
     * Check if the line is in the innermost list item, or there is none.
     * @returns {boolean} Result.
     */
    const isInListItem = () => {
      const { column, depth: itemDepth } = listItems.at(-1) ?? { column: 0, depth: 0 };

      return quoteColumns[itemDepth] >= column;
    };

    // The content of a footnote is indented
    const isIndented = /^(?: {4}| {0,3}\t)/.test(line.slice(line.lastIndexOf('>', offset) + 1));
    const firstTokenIndex = tokenIndex;

    while (tokens[tokenIndex]?.start < lineStart + line.length) {
      tokenIndex += 1;
    }

    lineStart += line.length + 1;

    if (closingFenceRegex) {
      const [quoteMarkers] = /** @type {RegExpMatchArray} */ (line.match(/^(?:[ \t]*>)*/));
      const { length: quoteDepth } = quoteMarkers.replace(/[^>]/g, '');

      // Any marker after those of the quotes the code block is in is a part of the code
      const { content: code } = trimLine(
        line.replace(/^(?:[ \t]*>)+/, (match) => match.split('>').slice(blockDepth).join('>')),
        0,
      );

      const isInCode =
        quoteDepth >= blockDepth && (!code || (isInListItem() && (!isInFootnote || isIndented)));

      if (!isInCode || closingFenceRegex.test(code)) {
        closingFenceRegex = undefined;
      }

      if (isInCode) {
        return;
      }
    }

    if (isListItemEmpty && !hasListMarker && !trimmedLine.content) {
      listItems.pop();
    }

    // A line like `2024. Foo` or `*` is a part of the paragraph, unless it’s after the list item
    // the paragraph is in
    const isListItem =
      hasListMarker &&
      (!paragraph ||
        depth !== blockDepth ||
        !isInListItem() ||
        INTERRUPTING_LIST_ITEM_REGEX.test(line));

    // A fence ends the paragraph, unless it’s after a marker that is a part of the paragraph
    const [, fence] =
      (hasListMarker && !isListItem ? undefined : content.match(OPENING_FENCE_REGEX)) ?? [];

    const isSyntaxOnly =
      !content ||
      (!content.replaceAll(SYNTAX_FILL_PLACEHOLDER, '').replace(/[ \t]/g, '') &&
        !isParagraphSyntax(value, tokens.slice(firstTokenIndex, tokenIndex), hasBraceExpressions));

    // Any other line is a part of the paragraph, even if it’s not in the same list item or footnote
    const isParagraphEnd =
      !paragraph ||
      isListItem ||
      !!fence ||
      (!hasListMarker &&
        (isSyntaxOnly ||
          !!footnoteLabel ||
          depth > blockDepth ||
          SINGLE_LINE_BLOCK_REGEX.test(content)));

    // Leave the list items the line isn’t in
    if (isParagraphEnd && (markers || trimmedLine.content)) {
      while (!isInListItem()) {
        listItems.pop();
      }
    }

    isListItemEmpty = isListItem && !trimmedLine.content;

    if (isListItem) {
      const prefix = trimmedLine.content ? line.slice(0, trimmedLine.offset) : markers;
      let position = 0;
      let positionColumn = 0;
      let itemDepth = 0;

      [...prefix.matchAll(/([^ \t\r>]+)([ \t]*)/g)].forEach(
        ({ 0: match, 1: marker, 2: space, index }) => {
          const quotes = prefix.slice(position, index);
          const markerColumn = getColumn(quotes + marker, positionColumn);

          position = index + match.length;
          positionColumn = getColumn(space, markerColumn);
          itemDepth += quotes.replace(/[^>]/g, '').length;

          // The content of an item that starts with an empty line is one column after the marker
          listItems.push({ column: space ? positionColumn : markerColumn + 1, depth: itemDepth });
        },
      );
    }

    if (footnoteLabel) {
      labels.add(normalizeLabel(footnoteLabel.slice(1, -2)));
      isInFootnote = true;
    } else if (isParagraphEnd && content && !isIndented) {
      isInFootnote = false;
    }

    // Whether the line is in the same container as the last paragraph or table
    const isContinuation =
      container === blockContainer &&
      !hasListMarker &&
      !footnoteLabel &&
      (!isInFootnote || isIndented);

    if (paragraph && hasListMarker && !isListItem) {
      paragraph.end = end;
      isLazy = true;
    } else if (isSyntaxOnly) {
      // A blank line, or a line with nothing but syntax, which is a block on its own
      paragraph = undefined;
      isInTable = false;
    } else if (
      paragraph &&
      !isLazy &&
      isContinuation &&
      /[|:]/.test(content) &&
      TABLE_DELIMITER_ROW_REGEX.test(content) &&
      findCells(value, start, end).length === findCells(value, previousStart, paragraph.end).length
    ) {
      const { end: headerEnd } = paragraph;

      // The last line of the paragraph is the header row
      if (paragraph.start < previousStart) {
        paragraph.end = previousStart;
      } else {
        blocks.pop();
      }

      findCells(value, previousStart, headerEnd).forEach((cell) => blocks.push(cell));
      paragraph = undefined;
      isInTable = true;
    } else if (fence) {
      closingFenceRegex = new RegExp(`^${fence[0]}{${fence.length},}$`);
      blockDepth = depth;
      paragraph = undefined;
      isInTable = false;
    } else if (SINGLE_LINE_BLOCK_REGEX.test(content)) {
      blocks.push({ start, end });
      paragraph = undefined;
      isInTable = false;
    } else if (paragraph && isContinuation && SETEXT_UNDERLINE_REGEX.test(content)) {
      paragraph = undefined;
    } else if (isInTable && isContinuation) {
      findCells(value, start, end).forEach((cell) => blocks.push(cell));
    } else if (paragraph && !isListItem && !footnoteLabel && depth <= blockDepth) {
      paragraph.end = end;
      isLazy ||= !isContinuation;
    } else {
      paragraph = { start, end, isParagraph: true };
      blocks.push(paragraph);
      blockContainer = container;
      blockDepth = depth;
      isLazy = false;
      isInTable = false;
    }

    // Syntax can be over lines, and only the last one can be the header row of a table
    const lastLineStart = value.lastIndexOf('\n', end - 1) + 1;

    previousStart =
      lastLineStart > start
        ? lastLineStart +
          /** @type {RegExpMatchArray} */ (value.slice(lastLineStart, end).match(/^[ \t>]*/))[0]
            .length
        : start;
  });

  return blocks;
};
