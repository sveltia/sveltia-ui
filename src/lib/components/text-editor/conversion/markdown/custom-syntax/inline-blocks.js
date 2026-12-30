/**
 * Finding the blocks with inline content in Markdown, like paragraphs, headings and table cells.
 */

import { isMathSource } from '../../../syntaxes/math/token.js';
import { SYNTAX_FILL_PLACEHOLDER } from '../../placeholder-chars.js';
import { getColumn } from '../columns.js';
import {
  ATX_HEADING_MARKER,
  countBackslashesBefore,
  FOOTNOTE_LABEL,
  getBlockquoteLevel,
  LIST_MARKER,
  MARKER_END,
  OPENING_FENCE,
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
const OPENING_FENCE_REGEX = new RegExp(`^(${OPENING_FENCE})`);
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
const FOOTNOTE_LABEL_REGEX = new RegExp(`^${FOOTNOTE_LABEL}`);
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
 * Get the column of each `>` the given line starts with, followed by that of the text after them.
 * @param {string} line Line.
 * @returns {number[]} Columns.
 */
const getQuoteColumns = (line) => {
  /** @type {number[]} */
  const columns = [];
  let column = 0;

  [.../** @type {RegExpMatchArray} */ (line.match(/^[ \t>]*/))[0]].forEach((char) => {
    if (char === '>') {
      columns.push(column);
    }

    column = getColumn(char, column);
  });

  return [...columns, column];
};

/**
 * Line of the Markdown, with what’s known about it without the lines before it.
 * @typedef {object} Line
 * @property {string} text Line itself.
 * @property {string} markers Markers of the quotes and list items the line starts with.
 * @property {{ content: string, offset: number }} item Rest of the line after the markers, and its
 * index on the line.
 * @property {string | undefined} footnoteLabel Label of the footnote the line starts, if any.
 * @property {string} content Content of the line, without the label.
 * @property {number} start Start index of the content in the Markdown.
 * @property {number} end End index of the content in the Markdown.
 * @property {string | undefined} container String that’s the same for two lines in the same
 * blockquote and list item.
 * @property {number} depth Number of the quotes the line is in.
 * @property {number[]} quoteColumns Columns; see {@link getQuoteColumns}.
 * @property {boolean} hasListMarker Whether there’s a list marker, which can be only text.
 * @property {boolean} isIndented Whether the line is indented, like the content of a footnote.
 * @property {TextEditorSyntaxToken[]} tokens Syntax that starts on the line.
 */

/**
 * What a line is, given the lines before it.
 * @typedef {object} LineRole
 * @property {boolean} isListItem Whether the line starts a list item.
 * @property {string | undefined} fence Fence of the code block the line starts, if any.
 * @property {boolean} isSyntaxOnly Whether the line is blank, or has nothing but syntax, which is a
 * block on its own.
 */

/**
 * Options of the reader.
 * @typedef {object} ReaderOptions
 * @property {string} value Markdown.
 * @property {string} maskedValue Same Markdown, with syntax replaced with placeholders.
 * @property {TextEditorSyntaxToken[]} tokens Syntax in the Markdown.
 * @property {(lineStart: number) => string | undefined} getContainer Function to get a string
 * that’s the same for two lines in the same blockquote and list item.
 * @property {Set<string>} labels Set to add the labels of the footnotes to, like `^1`.
 * @property {boolean} hasBraceExpressions Whether the syntax has expressions like those of MDX.
 */

/**
 * Reader that finds the blocks with inline content. It goes through the lines once, and keeps track
 * of what is open: the list items, the footnote, the fenced code block, the paragraph and the
 * table.
 */
class InlineBlockReader {
  /** @type {Block[]} */
  blocks = [];

  /**
   * Paragraph the next line can continue.
   * @type {Block | undefined}
   */
  paragraph;

  /**
   * Whether the paragraph goes on after its blockquote, list item or footnote, where it can’t be a
   * table.
   */
  isLazy = false;

  /**
   * Container of the line the last paragraph or table starts on.
   * @type {string | undefined}
   */
  blockContainer;

  /** Blockquote level of that line, or the one the last fenced code block starts on. */
  blockDepth = 0;

  /** Start of the last line, without the container markers and the lines syntax on it starts on. */
  previousStart = 0;

  /**
   * Nested list items the current line is in.
   * @type {ListItem[]}
   */
  listItems = [];

  /** Whether the last line is a list item without content, which ends at a blank line. */
  isListItemEmpty = false;

  /**
   * Regular expression to match the closing fence of the code block the line is in.
   * @type {RegExp | undefined}
   */
  closingFenceRegex;

  isInFootnote = false;

  isInTable = false;

  /** Start index of the next line. */
  lineStart = 0;

  /** Index of the first syntax that starts after the current line. */
  tokenIndex = 0;

  /**
   * Create a reader.
   * @param {ReaderOptions} options Options.
   */
  constructor(options) {
    this.options = options;
  }

  /**
   * Take the next line apart, and move on to the one after it.
   * @param {string} text Line.
   * @returns {Line} Line.
   */
  parseLine(text) {
    const { tokens, getContainer } = this.options;
    const { lineStart, tokenIndex: firstTokenIndex } = this;
    const markers = getContainerMarkers(text);
    const item = trimLine(text, markers.length);
    const [footnoteLabel] = item.content.match(FOOTNOTE_LABEL_REGEX) ?? [];

    // The label of a footnote is a container marker as well
    const { content, offset } = footnoteLabel
      ? trimLine(text, item.offset + footnoteLabel.length)
      : item;

    while (tokens[this.tokenIndex]?.start < lineStart + text.length) {
      this.tokenIndex += 1;
    }

    this.lineStart += text.length + 1;

    return {
      text,
      markers,
      item,
      footnoteLabel,
      content,
      start: lineStart + offset,
      end: lineStart + offset + content.length,
      container: getContainer(lineStart),
      depth: getBlockquoteLevel(markers),
      quoteColumns: getQuoteColumns(text),
      hasListMarker: /[-+*.)]/.test(markers),
      isIndented: /^(?: {4}| {0,3}\t)/.test(text.slice(text.lastIndexOf('>', offset) + 1)),
      tokens: tokens.slice(firstTokenIndex, this.tokenIndex),
    };
  }

  /**
   * Check if the line is in the innermost list item, or there is none.
   * @param {Line} line Line.
   * @returns {boolean} Result.
   */
  isInListItem({ quoteColumns }) {
    const { column, depth } = this.listItems.at(-1) ?? { column: 0, depth: 0 };

    return quoteColumns[depth] >= column;
  }

  /**
   * Read a line after the opening fence of a code block, which ends at the closing fence or with
   * the container it’s in.
   * @param {Line} line Line.
   * @param {RegExp} closingFenceRegex Regular expression to match the closing fence.
   * @returns {boolean} Whether the line is a part of the block.
   */
  readFencedLine(line, closingFenceRegex) {
    const { blockDepth } = this;
    const [quoteMarkers] = /** @type {RegExpMatchArray} */ (line.text.match(/^(?:[ \t]*>)*/));

    // Any marker after those of the quotes the code block is in is a part of the code
    const { content: code } = trimLine(
      line.text.replace(/^(?:[ \t]*>)+/, (match) => match.split('>').slice(blockDepth).join('>')),
      0,
    );

    const isInCode =
      getBlockquoteLevel(quoteMarkers) >= blockDepth &&
      (!code || (this.isInListItem(line) && (!this.isInFootnote || line.isIndented)));

    if (!isInCode || closingFenceRegex.test(code)) {
      this.closingFenceRegex = undefined;
    }

    return isInCode;
  }

  /**
   * Tell what the line is.
   * @param {Line} line Line.
   * @returns {LineRole} Role.
   */
  getRole(line) {
    const { value, hasBraceExpressions } = this.options;
    const { text, content, depth, hasListMarker, tokens } = line;

    // A line like `2024. Foo` or `*` is a part of the paragraph, unless it’s after the list item
    // the paragraph is in
    const isListItem =
      hasListMarker &&
      (!this.paragraph ||
        depth !== this.blockDepth ||
        !this.isInListItem(line) ||
        INTERRUPTING_LIST_ITEM_REGEX.test(text));

    // A fence ends the paragraph, unless it’s after a marker that is a part of the paragraph
    const [, fence] =
      (hasListMarker && !isListItem ? undefined : content.match(OPENING_FENCE_REGEX)) ?? [];

    const isSyntaxOnly =
      !content ||
      (!content.replaceAll(SYNTAX_FILL_PLACEHOLDER, '').replace(/[ \t]/g, '') &&
        !isParagraphSyntax(value, tokens, hasBraceExpressions));

    return { isListItem, fence, isSyntaxOnly };
  }

  /**
   * Check if the paragraph above ends before the line. Any line that doesn’t end it is a part of
   * it, even if it’s not in the same list item or footnote.
   * @param {Line} line Line.
   * @param {LineRole} role Role.
   * @returns {boolean} Result, which is `true` if there’s no paragraph.
   */
  isParagraphEnd(
    { content, footnoteLabel, depth, hasListMarker },
    { isListItem, fence, isSyntaxOnly },
  ) {
    return (
      !this.paragraph ||
      isListItem ||
      !!fence ||
      (!hasListMarker &&
        (isSyntaxOnly ||
          !!footnoteLabel ||
          depth > this.blockDepth ||
          SINGLE_LINE_BLOCK_REGEX.test(content)))
    );
  }

  /**
   * Enter the list items that start on the line.
   * @param {Line} line Line.
   */
  openListItems({ text, markers, item }) {
    const prefix = item.content ? text.slice(0, item.offset) : markers;
    let position = 0;
    let positionColumn = 0;
    let depth = 0;

    [...prefix.matchAll(/([^ \t\r>]+)([ \t]*)/g)].forEach(
      ({ 0: match, 1: marker, 2: space, index }) => {
        const quotes = prefix.slice(position, index);
        const markerColumn = getColumn(quotes + marker, positionColumn);

        position = index + match.length;
        positionColumn = getColumn(space, markerColumn);
        depth += getBlockquoteLevel(quotes);

        // The content of an item that starts with an empty line is one column after the marker
        this.listItems.push({ column: space ? positionColumn : markerColumn + 1, depth });
      },
    );
  }

  /**
   * Leave the list items and the footnote the line isn’t in, and enter those that start on it.
   * @param {Line} line Line.
   * @param {LineRole} role Role.
   */
  updateContainers(line, role) {
    const { markers, item, footnoteLabel, content, isIndented } = line;
    const isParagraphEnd = this.isParagraphEnd(line, role);

    if (isParagraphEnd && (markers || item.content)) {
      while (!this.isInListItem(line)) {
        this.listItems.pop();
      }
    }

    this.isListItemEmpty = role.isListItem && !item.content;

    if (role.isListItem) {
      this.openListItems(line);
    }

    if (footnoteLabel) {
      this.options.labels.add(normalizeLabel(footnoteLabel.slice(1, -2)));
      this.isInFootnote = true;
    } else if (isParagraphEnd && content && !isIndented) {
      this.isInFootnote = false;
    }
  }

  /**
   * Close the paragraph or the table that is open.
   */
  closeBlock() {
    this.paragraph = undefined;
    this.isInTable = false;
  }

  /**
   * Add the cells of a table row.
   * @param {number} start Start index of the row.
   * @param {number} end End index of the row.
   */
  addCells(start, end) {
    findCells(this.options.value, start, end).forEach((cell) => {
      this.blocks.push(cell);
    });
  }

  /**
   * Check if the line is the delimiter row of a table whose header row is the last line of the
   * given paragraph.
   * @param {Line} line Line.
   * @param {Block} paragraph Paragraph.
   * @returns {boolean} Result.
   */
  isDelimiterRow({ content, start, end }, paragraph) {
    const { value } = this.options;

    return (
      /[|:]/.test(content) &&
      TABLE_DELIMITER_ROW_REGEX.test(content) &&
      findCells(value, start, end).length ===
        findCells(value, this.previousStart, paragraph.end).length
    );
  }

  /**
   * Start a table with the last line of the given paragraph as the header row.
   * @param {Block} paragraph Paragraph.
   */
  openTable(paragraph) {
    const { end } = paragraph;

    if (paragraph.start < this.previousStart) {
      paragraph.end = this.previousStart;
    } else {
      this.blocks.pop();
    }

    this.addCells(this.previousStart, end);
    this.paragraph = undefined;
    this.isInTable = true;
  }

  /**
   * Add the line to the block that is open, or start another one.
   * @param {Line} line Line.
   * @param {LineRole} role Role.
   */
  readContent(line, { isListItem, fence, isSyntaxOnly }) {
    const { paragraph } = this;
    const { content, start, end, container, depth, hasListMarker, footnoteLabel } = line;

    // Whether the line is in the same container as the last paragraph or table
    const isContinuation =
      container === this.blockContainer &&
      !hasListMarker &&
      !footnoteLabel &&
      (!this.isInFootnote || line.isIndented);

    if (paragraph && hasListMarker && !isListItem) {
      paragraph.end = end;
      this.isLazy = true;
    } else if (isSyntaxOnly) {
      this.closeBlock();
    } else if (
      paragraph &&
      !this.isLazy &&
      isContinuation &&
      this.isDelimiterRow(line, paragraph)
    ) {
      this.openTable(paragraph);
    } else if (fence) {
      this.closingFenceRegex = new RegExp(`^${fence[0]}{${fence.length},}$`);
      this.blockDepth = depth;
      this.closeBlock();
    } else if (SINGLE_LINE_BLOCK_REGEX.test(content)) {
      this.blocks.push({ start, end });
      this.closeBlock();
    } else if (paragraph && isContinuation && SETEXT_UNDERLINE_REGEX.test(content)) {
      this.paragraph = undefined;
    } else if (this.isInTable && isContinuation) {
      this.addCells(start, end);
    } else if (paragraph && !isListItem && !footnoteLabel && depth <= this.blockDepth) {
      paragraph.end = end;
      this.isLazy ||= !isContinuation;
    } else {
      this.paragraph = { start, end, isParagraph: true };
      this.blocks.push(this.paragraph);
      this.blockContainer = container;
      this.blockDepth = depth;
      this.isLazy = false;
      this.isInTable = false;
    }
  }

  /**
   * Remember where the line starts. Syntax can be over lines, and only the last one can be the
   * header row of a table.
   * @param {Line} line Line.
   */
  updatePreviousStart({ start, end }) {
    const { value } = this.options;
    const lastLineStart = value.lastIndexOf('\n', end - 1) + 1;

    this.previousStart =
      lastLineStart > start
        ? lastLineStart +
          /** @type {RegExpMatchArray} */ (value.slice(lastLineStart, end).match(/^[ \t>]*/))[0]
            .length
        : start;
  }

  /**
   * Read a line.
   * @param {string} text Line.
   */
  readLine(text) {
    const line = this.parseLine(text);

    if (this.closingFenceRegex && this.readFencedLine(line, this.closingFenceRegex)) {
      return;
    }

    if (this.isListItemEmpty && !line.hasListMarker && !line.item.content) {
      this.listItems.pop();
    }

    const role = this.getRole(line);

    this.updateContainers(line, role);
    this.readContent(line, role);
    this.updatePreviousStart(line);
  }

  /**
   * Read all the lines.
   * @returns {Block[]} Blocks in order.
   */
  read() {
    this.options.maskedValue.split('\n').forEach((text) => {
      this.readLine(text);
    });

    return this.blocks;
  }
}

/**
 * Find the blocks with inline content: paragraphs, headings and table cells.
 * @param {ReaderOptions} options Options.
 * @returns {Block[]} Blocks in order.
 */
export const findInlineBlocks = (options) => new InlineBlockReader(options).read();
