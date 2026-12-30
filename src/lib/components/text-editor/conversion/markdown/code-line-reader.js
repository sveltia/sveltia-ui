/**
 * Reading Markdown line by line to find the code the editor has as text; see `indented-code.js`.
 * It has to be certain what each renderer takes for code, so a line is only code for all of them if
 * CommonMark, GitHub Flavored Markdown and kramdown agree.
 */

import {
  createHtmlBlockReader,
  endsParagraph,
  interruptsParagraph,
  SETEXT_UNDERLINE_REGEX,
} from './block-structure.js';
import { FOOTNOTE_COLUMN, getColumn, getIndent, getItemColumn } from './columns.js';
import { createElementReader } from './element-reader.js';
import { findHighlightedLines } from './highlight-tags.js';
import { FOOTNOTE_LABEL, LIST_MARKER, MARKER_END, matchAt, OPENING_FENCE } from './syntax.js';
import { createBreakCheck } from './thematic-breaks.js';

/**
 * Whether a line is in a code block the editor has as text.
 * @typedef {object} IndentedCodeLine
 * @property {boolean} isCode Whether CommonMark reads the line as code.
 * @property {boolean} isCertain Whether any other renderer does as well, with or without its own
 * syntax, like the footnotes of GitHub Flavored Markdown and the HTML elements of kramdown, which
 * run over blank lines.
 * @property {boolean} [isNested] Whether the only reason it isn’t certain is that it’s in a
 * blockquote in another container.
 * @property {number} [quoteLength] Length of what comes before the code in a blockquote, if any.
 * @property {boolean} [isPartial] Whether the line has anything else that can’t be told from the
 * code, like the marker of a list item, so it can’t be kept as a whole.
 * @property {boolean} [isOpening] Whether the line isn’t code, but has the opening fence of a code
 * block after the marker of a definition or a footnote.
 * @property {boolean} [isInDefinition] Whether it’s only code for a renderer that reads the
 * definitions of kramdown, as the block starts on the line of one, rather than of a footnote.
 * @property {boolean} [isCodeInNote] Whether the line isn’t code for every renderer, but is for one
 * that reads the definition or the footnote it’s in.
 * @property {boolean} [isFenced] Whether the line is in a fenced code block the editor has as such.
 * @property {boolean} [isParagraphFence] Whether the line isn’t code, but looks like the fence of a
 * code block, while it goes on in a paragraph as it has too much indentation.
 */

/**
 * Block that the indented lines after it can be part of.
 * @typedef {object} Container
 * @property {number} column Column its content starts at.
 * @property {boolean} isNumbered Whether it’s an item of a numbered list.
 * @property {boolean} isEmpty Whether there’s nothing in it yet.
 * @property {boolean} isUnclear Whether there’s nothing after its marker, or more whitespace than
 * needed, or it’s in a list that starts right after the label of a footnote. Renderers don’t agree
 * on what’s in it then.
 * @property {boolean} [isAfterLabel] Whether it’s in such a list. Kramdown takes the whitespace
 * after the label for a part of the indentation.
 */

/**
 * Fenced code block that is open.
 * @typedef {object} OpenFence
 * @property {string} fence Fence.
 * @property {number} index Index of the line it starts at.
 * @property {boolean} isUnclear Whether some renderers, like kramdown, may not read it.
 * @property {number[] | undefined} codeLines Indexes of the lines in it that aren’t blank, if the
 * editor has it as text.
 * @property {boolean} isInDefinition Whether it starts on the line of a definition of kramdown.
 */

/**
 * Result of reading the markers at the start of a line.
 * @typedef {object} MarkerResult
 * @property {string} rest Text after the markers.
 * @property {boolean} isCode Whether it’s code.
 * @property {boolean} hasNote Whether there’s a definition or a footnote among them.
 * @property {boolean} hasLabel Whether there’s a footnote.
 */

/**
 * Options for reading lines.
 * @typedef {object} ReaderOptions
 * @property {(index: number) => boolean} isExpected Function to check if the line at the given
 * index is supposed to be code. If it’s not, it’s read as ordinary text, as it will be escaped.
 * @property {boolean} hasCodeBlocks Whether the editor has a fenced code block that isn’t on the
 * line of a list item as such, rather than as text.
 * @property {boolean} [isInParagraph] Whether the first line goes on in a paragraph.
 * @property {number} [quoteDepth] How many times the lines are quoted.
 */

/**
 * Regular expression to match the marker of a list item, a definition of kramdown or a footnote.
 */
const CONTAINER_REGEX = new RegExp(`(?:${LIST_MARKER}|:)${MARKER_END}|${FOOTNOTE_LABEL}`, 'y');
/**
 * Regular expression to match the marker of a list item, or of a definition of kramdown, at the
 * start of a line.
 */
const MARKER_REGEX = new RegExp(`^(?:${LIST_MARKER}|:)${MARKER_END}`);

/**
 * Regular expression to match a list item that can’t interrupt a paragraph.
 */
const PARAGRAPH_MARKER_REGEX = new RegExp(
  `^(?!0*1[.)])\\d+[.)]${MARKER_END}|^${LIST_MARKER}[ \\t]*$`,
);

/**
 * Regular expression to match the fence of a code block.
 */
const FENCE_REGEX = new RegExp(`^${OPENING_FENCE}`);
/**
 * Regular expression to match the opening fence that kramdown reads, with at most one word.
 */
const KRAMDOWN_FENCE_REGEX = /^(?:`+|~+)[ \t]*[^ \t]*[ \t]*$/;

/**
 * Regular expression to match the marker of a definition or a footnote, which not every renderer
 * reads.
 */
export const NOTE_MARKER_REGEX = new RegExp(`^(?::(?:[ \\t]|$)|${FOOTNOTE_LABEL})`);

/**
 * Regular expression to match a line that ends a paragraph, but not that of a container it isn’t
 * in, where it goes on in the paragraph: a table row, or the underline of a heading. So does a
 * definition or a footnote, unless the renderer reads them.
 */
const LAZY_LINE_REGEX = new RegExp(`^(?:\\||(?:=+|--)[ \\t]*$)|${NOTE_MARKER_REGEX.source}`);
/**
 * Regular expression to match the indentation of a line that starts a code block in kramdown, which
 * doesn’t take a tab after a space.
 */
const KRAMDOWN_INDENT_REGEX = /^(?: {4}|\t)/;
/**
 * Regular expression to match nothing but attribute lists of kramdown.
 */
const ATTRIBUTE_LISTS_REGEX = /^(?:\{:[^{}]*\}[ \t]*)+$/;
/**
 * Regular expression to match a line that ends the lines without indentation in a code block of
 * kramdown.
 */
const LAZY_CODE_END_REGEX = /^(?:<|\{:|\^)/;
/**
 * Regular expression to match the marker of a blockquote.
 */
const QUOTE_REGEX = /^[ \t]*>/;
/**
 * Regular expression to match what comes before the text on a line: the whitespace, and the markers
 * of the quotes it’s in along with those of the list items they’re in.
 */
const LINE_START_REGEX = new RegExp(`^[ \\t]*(?:(?:${LIST_MARKER}[ \\t]+)*(?:>[ \\t]*)+)?`);
/**
 * How many levels of blockquote are read.
 */
const MAX_QUOTE_DEPTH = 20;
/** @type {IndentedCodeLine} */
const NO_CODE = { isCode: false, isCertain: false };
/** @type {IndentedCodeLine} */
const CODE_IN_NOTE = { ...NO_CODE, isCodeInNote: true };

/**
 * Reader that finds the lines of the code blocks the editor has as text. It goes through the lines
 * once, and keeps track of what is open: the list items and the like, the fenced code block, the
 * HTML and the paragraph.
 */
class CodeLineReader {
  /** @type {IndentedCodeLine[]} */
  codeLines;

  /**
   * Whether a paragraph can go on after each line.
   * @type {boolean[]}
   */
  paragraphLines = [];

  elements = createElementReader();

  htmlBlock = createHtmlBlockReader();

  /** @type {Container[]} */
  containers = [];

  /** @type {OpenFence | undefined} */
  openFence;

  /** Index of the last line of the blockquote that has been read. */
  quoteEnd = -1;

  isInParagraph = false;

  /** Whether that’s the paragraph of a blockquote above. */
  isInQuoteParagraph = false;

  isAfterBlankLine = true;

  isInCode = false;

  /** Whether kramdown may not read the current code block, as there’s no blank line above it. */
  isCodeUnclear = false;

  /** Whether a code block of kramdown goes on, which can have lines without indentation. */
  isInLazyCode = false;

  /** Whether a list may not have ended for every renderer. */
  isListEndUnclear = false;

  /**
   * Whether the line is in a paragraph for a renderer that doesn’t read a definition or a footnote.
   */
  isInNoteText = false;

  /**
   * Create a reader.
   * @param {string[]} lines Lines of a Markdown string.
   * @param {ReaderOptions} options Options.
   */
  constructor(lines, { isExpected, hasCodeBlocks, isInParagraph = false, quoteDepth = 0 }) {
    this.lines = lines;
    this.isExpected = isExpected;
    this.hasCodeBlocks = hasCodeBlocks;
    this.quoteDepth = quoteDepth;
    this.codeLines = lines.map(() => NO_CODE);
    this.highlightedLines = quoteDepth ? new Set() : findHighlightedLines(lines);
    this.isInParagraph = isInParagraph;
    this.isAfterBlankLine = !isInParagraph;
  }

  /**
   * End the fenced code block that is open.
   * @param {boolean} isCertain Whether every renderer reads it.
   */
  closeFence(isCertain) {
    this.openFence?.codeLines?.forEach((index) => {
      this.codeLines[index] = {
        isCode: true,
        isCertain,
        isInDefinition: this.openFence?.isInDefinition,
      };
    });
    this.openFence = undefined;
  }

  /**
   * Read a line in the fenced code block that is open.
   * @param {OpenFence} block Code block.
   * @param {number} index Index of the line.
   * @param {number} offset Column of the text in the container.
   */
  readFencedLine(block, index, offset) {
    const { fence, isUnclear, codeLines: fencedLines } = block;
    const code = this.lines[index].trim();

    fencedLines?.push(index);

    if (!fencedLines) {
      this.codeLines[index] = { ...NO_CODE, isFenced: true };
    }

    if (offset < 4 && code.startsWith(fence) && !code.replaceAll(fence[0], '')) {
      this.closeFence(
        !isUnclear &&
          !this.isListEndUnclear &&
          !this.elements.isOpen() &&
          // Kramdown needs the same fence without any more indentation. The block would go on, or
          // not be one, otherwise
          code === fence &&
          !offset &&
          // It reads one of backticks as a code span, which ends at the same number of them or at a
          // blank line
          (fence.startsWith('~') ||
            (fencedLines?.length === index - block.index &&
              fencedLines.every(
                (codeIndex) => codeIndex === index || !this.lines[codeIndex].includes(fence),
              ))),
      );
    }
  }

  /**
   * Read the blockquote that starts at the given line.
   * @param {number} start Index of the line.
   * @param {number} firstLength Length of what comes before the content on that line.
   * @param {object} note What starts on that line, so the quote is in it, although not for every
   * renderer.
   * @param {boolean} note.hasNote Whether a definition or a footnote does.
   * @param {boolean} note.hasLabel Whether a footnote does.
   */
  readQuote(start, firstLength, { hasNote, hasLabel }) {
    const column = this.containers.at(-1)?.column ?? 0;
    const prefixLengths = [firstLength];

    // A line with less indentation is out of the item the quote is in
    for (let index = start + 1; index < this.lines.length; index += 1) {
      const [prefix] = this.lines[index].match(QUOTE_REGEX) ?? [];
      const indent = prefix ? getColumn(prefix.slice(0, -1)) : -1;

      if (!prefix || indent < column || indent > column + 3) {
        break;
      }

      prefixLengths.push(prefix.length);
    }

    const spaces = prefixLengths.map((length, index) => {
      const line = this.lines[start + index];
      const end = length + line.slice(length).search(/[^ \t]|$/);

      return { end, space: line.slice(length, end) };
    });

    const contentLines = spaces.map(({ end, space }, index) => {
      const quoteColumn = getColumn(this.lines[start + index].slice(0, prefixLengths[index]));
      const width = getColumn(space, quoteColumn) - quoteColumn;

      return `${' '.repeat(Math.max(width - 1, 0))}${this.lines[start + index].slice(end)}`;
    });

    const isUnclear =
      hasNote ||
      this.isInParagraph ||
      this.isInLazyCode ||
      this.isListEndUnclear ||
      this.elements.isOpen();

    const isNested = !!this.containers.length || !!this.quoteDepth;

    const quote =
      this.quoteDepth < MAX_QUOTE_DEPTH
        ? new CodeLineReader(contentLines, {
            /**
             * Check if a line in the quote is supposed to be code.
             * @param {number} index Index of the line in the quote.
             * @returns {boolean} Result.
             */
            isExpected: (index) => this.isExpected(start + index),
            hasCodeBlocks: false,
            // A quote whose paragraph has gone on without the marker goes on as well
            isInParagraph: this.isInQuoteParagraph,
            quoteDepth: this.quoteDepth + 1,
          }).read()
        : undefined;

    prefixLengths.forEach((length, index) => {
      const codeLine = quote?.codeLines[index] ?? NO_CODE;
      const { space } = spaces[index];
      const isOutermost = !this.quoteDepth && this.lines[start + index].startsWith('>');

      this.codeLines[start + index] =
        codeLine.isCode && (hasNote || !this.isInNoteText)
          ? {
              isCode: true,
              isCertain: codeLine.isCertain && !isUnclear && !isNested && !space.includes('\t'),
              isNested:
                (codeLine.isCertain || codeLine.isNested) && !isUnclear && !space.includes('\t'),
              isPartial: codeLine.isPartial || space.includes('\t'),
              isInDefinition: hasNote && !hasLabel,
              // The editor only takes a marker with a space for a quote, and has any other as text
              quoteLength:
                length +
                (space && (isOutermost || codeLine.quoteLength !== undefined) ? 1 : 0) +
                (codeLine.quoteLength ?? 0),
            }
          : codeLine.isCode
            ? CODE_IN_NOTE
            : NO_CODE;
      this.paragraphLines[start + index] = quote?.paragraphLines[index] ?? true;
    });

    this.quoteEnd = start + prefixLengths.length - 1;
    this.isInParagraph = this.paragraphLines[this.quoteEnd];
    this.isInQuoteParagraph = this.isInParagraph;
  }

  /**
   * Read the markers of the containers at the start of a line.
   * @param {string} text Line without the indentation.
   * @param {number} indent Column the text starts at.
   * @returns {MarkerResult} Text after the markers, and what’s known about it.
   */
  readMarkers(text, indent) {
    const isBreak = createBreakCheck(text);
    let index = 0;
    // Column in the line, which a tab depends on
    let column = indent;
    // Difference between that and the column in the footnote on the line, if any
    let offset = 0;
    let isCode = false;
    let hasNote = false;
    let hasLabel = false;

    while (!isCode && !isBreak(index)) {
      const [marker] = matchAt(CONTAINER_REGEX, text, index) ?? [];

      if (!marker) {
        break;
      }

      const [padding] = /** @type {RegExpMatchArray} */ (
        matchAt(/[ \t]*/y, text, index + marker.length)
      );

      const markerEnd = column + marker.length;
      const contentColumn = getColumn(padding, markerEnd);

      if (!index) {
        this.containers = this.containers.filter((item) => item.column <= indent);
      }

      index += marker.length + padding.length;

      const isEmpty = index === text.length;
      const isLabel = marker.startsWith('[');

      // All the whitespace after a label is before the content, unlike after any other marker
      column = isLabel ? contentColumn : getItemColumn(markerEnd, contentColumn, isEmpty);
      // Any whitespace that isn’t before the content is a part of it
      isCode = !isEmpty && column !== contentColumn;

      const parent = this.containers.at(-1);
      const isAfterLabel = hasLabel || !!parent?.isAfterLabel;

      if (isLabel) {
        hasLabel = true;
        // What’s after the label, like a list item, starts at that column as well
        offset = (parent?.column ?? 0) + FOOTNOTE_COLUMN - column;
      }

      this.containers.push({
        column: column + offset,
        isNumbered: /^\d/.test(marker),
        isEmpty,
        isUnclear: isEmpty || isCode || isAfterLabel,
        isAfterLabel,
      });
      this.htmlBlock = createHtmlBlockReader();
      hasNote ||= NOTE_MARKER_REGEX.test(marker);
    }

    this.isInNoteText ||= hasNote;

    const rest = text.slice(index);

    // Kramdown takes an attribute list at the start for that of the item
    if (index && ATTRIBUTE_LISTS_REGEX.test(rest)) {
      /** @type {Container} */ (this.containers.at(-1)).isUnclear = true;
    }

    return { rest, isCode, hasNote, hasLabel };
  }

  /**
   * Read a blank line.
   */
  readBlankLine() {
    this.htmlBlock.isInBlock('');
    this.isInNoteText = false;
    this.isAfterBlankLine = true;
    this.isInParagraph = false;
    this.isInQuoteParagraph = false;

    // There can’t be anything after a blank line in an empty item, other than in kramdown
    while (!this.openFence && this.containers.at(-1)?.isEmpty) {
      this.containers.pop();
      this.isListEndUnclear = true;
    }
  }

  /**
   * End the items a line isn’t in, unless it goes on in the paragraph of the innermost one.
   * @param {string} text Line without the indentation.
   * @param {Container | undefined} container Innermost item the line is in.
   */
  closeContainers(text, container) {
    if (container === this.containers.at(-1)) {
      if (!container && this.isAfterBlankLine) {
        this.isListEndUnclear = false;
      }

      return;
    }

    if (this.isInParagraph && LAZY_LINE_REGEX.test(text)) {
      this.isListEndUnclear = true;
    } else if (
      !this.isInParagraph ||
      interruptsParagraph(text) ||
      // This only goes on in a paragraph right in what the line is in
      PARAGRAPH_MARKER_REGEX.test(text)
    ) {
      const [{ isNumbered }] = this.containers.splice(
        container ? this.containers.indexOf(container) + 1 : 0,
      );

      // Kramdown can take any line but another item of the list for a part of the item
      this.isListEndUnclear ||=
        !this.isAfterBlankLine &&
        (!MARKER_REGEX.test(text) || endsParagraph(text) || /^\d/.test(text) !== isNumbered);
      this.htmlBlock = createHtmlBlockReader();
      this.isInParagraph = false;
    }
  }

  /**
   * Read a line of an indented code block.
   * @param {string} line Line.
   * @param {number} index Index of the line.
   * @param {Container | undefined} container Innermost item the line is in.
   */
  readIndentedLine(line, index, container) {
    const isInnermost = container === this.containers.at(-1);

    this.isCodeUnclear =
      this.isAfterBlankLine || this.isInCode ? this.isCodeUnclear && !this.isAfterBlankLine : true;

    const isCertain =
      this.isInLazyCode ||
      (!this.isCodeUnclear &&
        !this.isListEndUnclear &&
        !this.elements.isOpen() &&
        isInnermost &&
        !container?.isUnclear &&
        (container ? /^ {4}/ : KRAMDOWN_INDENT_REGEX).test(line));

    this.codeLines[index] = { isCode: true, isCertain: isCertain && !this.isInNoteText };
    this.isInLazyCode ||= isCertain && !container;
    this.isAfterBlankLine = false;
    this.isInCode = true;

    // The items the code isn’t in end
    if (!isInnermost) {
      this.containers.length = container ? this.containers.indexOf(container) + 1 : 0;
      this.isListEndUnclear = true;
    }
  }

  /**
   * Read a line of text, after any markers of the containers that start on it.
   * @param {string} line Line.
   * @param {number} index Index of the line.
   * @param {object} context Where the line is.
   * @param {number} context.indent Column the text starts at.
   * @param {Container | undefined} context.container Innermost item the line is in.
   */
  readText(line, index, { indent, container }) {
    const isInnermost = container === this.containers.at(-1);
    const offset = indent - (container?.column ?? 0);
    const text = line.slice(line.search(/[^ \t]/));

    this.isInLazyCode &&= !this.isAfterBlankLine && !LAZY_CODE_END_REGEX.test(text);

    // Some renderers take such an item right after code for a paragraph
    this.isInNoteText ||= this.isInCode && PARAGRAPH_MARKER_REGEX.test(text);
    this.isInCode = false;

    // The paragraph goes on, even if the line looks like a list item, other than in kramdown
    if (offset > 3 && !this.htmlBlock.isOpen()) {
      this.isListEndUnclear ||= MARKER_REGEX.test(text);
      this.elements.read(text);

      if (FENCE_REGEX.test(text)) {
        this.codeLines[index] = { ...NO_CODE, isParagraphFence: true };
      }

      return;
    }

    this.closeContainers(text, container);

    const wasInParagraph = this.isInParagraph;
    const isLazy = !isInnermost && this.isInParagraph;
    const isInHtml = this.htmlBlock.isOpen();
    let rest = text;
    let isCode = false;
    let hasNote = false;
    let hasLabel = false;

    // Kramdown reads a list in HTML, but not in a paragraph unless that’s in an item
    this.isListEndUnclear ||=
      MARKER_REGEX.test(text) &&
      (isInHtml ||
        (wasInParagraph && (!container || !isInnermost || PARAGRAPH_MARKER_REGEX.test(text))));

    if (
      !isInHtml &&
      !(this.isInParagraph && !this.isInQuoteParagraph && PARAGRAPH_MARKER_REGEX.test(text)) &&
      !(isLazy && NOTE_MARKER_REGEX.test(text))
    ) {
      ({ rest, isCode, hasNote, hasLabel } = this.readMarkers(text, indent));
    }

    const hasMarker = rest !== text;

    this.isInParagraph &&= !hasMarker;
    this.isInQuoteParagraph &&= this.isInParagraph;
    this.isAfterBlankLine = false;

    if (!rest) {
      return;
    }

    if (isCode) {
      this.codeLines[index] = this.isInNoteText
        ? CODE_IN_NOTE
        : { isCode: true, isCertain: false, isPartial: true };
      this.isInCode = true;
      this.isCodeUnclear = true;

      return;
    }

    if (!isInHtml && rest.startsWith('>')) {
      this.readQuote(index, line.length - rest.length + 1, { hasNote, hasLabel });

      return;
    }

    this.readContent(rest, index, {
      offset,
      hasMarker,
      hasNote,
      hasLabel,
      isLazy,
    });
  }

  /**
   * Read the content of a line that isn’t in a blockquote.
   * @param {string} rest Text after the markers.
   * @param {number} index Index of the line.
   * @param {object} context Where the text is.
   * @param {number} context.offset Column of the line in its container.
   * @param {boolean} context.hasMarker Whether a container starts on the line.
   * @param {boolean} context.hasNote Whether a definition or a footnote does.
   * @param {boolean} context.hasLabel Whether a footnote does.
   * @param {boolean} context.isLazy Whether the line goes on in the paragraph of an item it’s not
   * in.
   */
  readContent(rest, index, { offset, hasMarker, hasNote, hasLabel, isLazy }) {
    const isInHtmlBlock = this.htmlBlock.isInBlock(`${' '.repeat(Math.min(offset, 4))}${rest}`);

    this.elements.read(rest);

    const [fence] = (!isInHtmlBlock && rest.match(FENCE_REGEX)) || [];

    if (fence) {
      if (hasNote) {
        this.codeLines[index] = { ...NO_CODE, isOpening: true };
      }

      this.openFence = {
        fence,
        index,
        isInDefinition: hasNote && !hasLabel,
        isUnclear:
          this.isInParagraph ||
          this.isInNoteText ||
          !!this.containers.at(-1)?.isUnclear ||
          !KRAMDOWN_FENCE_REGEX.test(rest),
        // The closing fence of a block on the line of a definition or a footnote would otherwise be
        // read as an opening one, along with everything after it
        codeLines:
          hasNote || ((hasMarker || !this.hasCodeBlocks) && !this.isInNoteText) ? [] : undefined,
      };
    }

    this.isInParagraph =
      !isInHtmlBlock &&
      !fence &&
      !endsParagraph(rest) &&
      !(
        this.isInParagraph &&
        !isLazy &&
        !this.isInQuoteParagraph &&
        SETEXT_UNDERLINE_REGEX.test(rest)
      );
    this.isInQuoteParagraph &&= this.isInParagraph;
  }

  /**
   * Read a line that isn’t blank.
   * @param {string} line Line.
   * @param {number} index Index of the line.
   */
  readLine(line, index) {
    const indent = getIndent(line);
    const container = this.containers.findLast(({ column }) => column <= indent);
    const isInnermost = container === this.containers.at(-1);
    const offset = indent - (container?.column ?? 0);

    if (container && isInnermost) {
      container.isEmpty = false;
    }

    // A code block ends with the item it’s in
    if (this.openFence && isInnermost) {
      this.readFencedLine(this.openFence, index, offset);
      this.isAfterBlankLine = false;

      return;
    }

    this.closeFence(false);

    // After a blank line, a code block needs its indentation
    this.isInLazyCode &&= !this.isAfterBlankLine || KRAMDOWN_INDENT_REGEX.test(line);

    // An HTML block ends with the item it’s in as well
    if (offset > 3 && !this.isInParagraph && !(isInnermost && this.htmlBlock.isOpen())) {
      this.readIndentedLine(line, index, container);
    } else {
      this.readText(line, index, { indent, container });
    }
  }

  /**
   * Read all the lines.
   * @returns {{ codeLines: IndentedCodeLine[], paragraphLines: boolean[] }} Result for each line,
   * and whether a paragraph can go on after each of them.
   */
  read() {
    this.lines.forEach((line, index) => {
      if (this.highlightedLines.has(index)) {
        this.codeLines[index] = { isCode: true, isCertain: false };
        this.isAfterBlankLine = false;
        this.isInParagraph = false;
        this.isListEndUnclear = true;
      } else if (index > this.quoteEnd) {
        if (/^[ \t]*$/.test(line)) {
          this.readBlankLine();
        } else {
          const [start] = /** @type {RegExpMatchArray} */ (line.match(LINE_START_REGEX));

          this.readLine(this.isExpected(index) && !this.openFence ? `${start}a` : line, index);
        }

        this.paragraphLines[index] ??= this.isInParagraph;
      }
    });

    this.closeFence(false);

    return { codeLines: this.codeLines, paragraphLines: this.paragraphLines };
  }
}

/**
 * Find the lines of the code blocks the editor has as text.
 * @param {string[]} lines Lines of a Markdown string.
 * @param {ReaderOptions} options Options.
 * @returns {IndentedCodeLine[]} Result for each line.
 */
export const readCodeLines = (lines, options) =>
  new CodeLineReader(lines, options).read().codeLines;
