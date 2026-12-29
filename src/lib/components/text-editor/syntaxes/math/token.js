/**
 * Reading TeX math written between dollar signs: `$…$` within a line or a paragraph, and `$$…$$`,
 * which can also be a block of its own.
 */

import { startsHtmlBlock, TABLE_ROW_REGEX } from '../../conversion/markdown/block-structure.js';
import { LINK_DESTINATION_REGEX } from '../../conversion/markdown/custom-syntax/tokens.js';
import {
  ATX_HEADING_MARKER,
  AUTOLINK_REGEX,
  CODE_FENCE,
  INLINE_HTML_REGEX,
  LIST_MARKER,
  MARKER_END,
  matchAt,
  matchCodeSpan,
  THEMATIC_BREAK,
  UNESCAPED_LOOKBEHIND,
} from '../../conversion/markdown/syntax.js';

/**
 * @import { TextEditorSyntaxTokenReader } from '#lib/typedefs.js';
 */

/**
 * Regular expression to match a line that doesn’t go on with the paragraph before it, so inline
 * math can’t run into it.
 */
const BLOCK_START_REGEX = new RegExp(
  [
    String.raw`^[ \t]*$`,
    `^ {0,3}(?:${ATX_HEADING_MARKER}${MARKER_END}|${THEMATIC_BREAK}|${CODE_FENCE}|>)`,
    // A list item can be nested at any depth
    `^[ \\t]*${LIST_MARKER}${MARKER_END}`,
    String.raw`^ {0,3}(?:=+|-+)[ \t]*$`,
  ].join('|'),
);

/**
 * Check if the given line doesn’t go on with the paragraph before it.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
const isBlockStart = (line) => BLOCK_START_REGEX.test(line) || startsHtmlBlock(line);
/**
 * Regular expression to match a heading, which ends at the end of its line.
 */
const HEADING_LINE_REGEX = new RegExp(`^(?:[ \\t]*>)*[ \\t]*${ATX_HEADING_MARKER}${MARKER_END}`);
/**
 * Regular expression to match what can come before math that starts a line: blockquote markers,
 * list item markers and whitespace.
 */
const LINE_PREFIX_REGEX = new RegExp(`^(?:[ \\t]*>)*[ \\t]*(?:${LIST_MARKER}[ \\t]+)*$`);
/**
 * Regular expression to match text that ends with a `$` that isn’t escaped.
 */
const AFTER_DOLLAR_REGEX = new RegExp(String.raw`${UNESCAPED_LOOKBEHIND}\$$`);
/**
 * Get the line the given index is on, up to the index.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {string} Start of the line.
 */
const getLineStart = (text, index) => text.slice(text.lastIndexOf('\n', index - 1) + 1, index);

/**
 * Get the line that starts at the given index.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {string} Rest of the line.
 */
const getLineRest = (text, index) => {
  const end = text.indexOf('\n', index);

  return text.slice(index, end === -1 ? undefined : end);
};

/**
 * Sticky regular expression to match an HTML tag or comment.
 */
const HTML_TAG_REGEX = new RegExp(INLINE_HTML_REGEX, 'y');

/**
 * Sticky regular expressions to match what else a `$` can’t close math in: a link destination, with
 * its title, an autolink and an HTML tag.
 */
const SKIPPED_REGEXES = [
  new RegExp(
    [
      LINK_DESTINATION_REGEX.source,
      String.raw`(?:[ \t]+(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'))?`,
    ].join(''),
    'y',
  ),
  new RegExp(AUTOLINK_REGEX, 'y'),
  HTML_TAG_REGEX,
];

/**
 * Get the length of the code span or the run of backticks at the given index. A code span ends
 * within the block it starts in.
 * @param {string} text Text.
 * @param {number} index Index of the first backtick.
 * @param {object} block Block the backtick is in.
 * @param {boolean} block.isInHeading Whether it’s a heading.
 * @param {boolean} block.isInTable Whether it’s a table.
 * @returns {number} Length.
 */
const getCodeSpanLength = (text, index, { isInHeading, isInTable }) => {
  const { runLength, span } = matchCodeSpan(text, index);

  const isSpan =
    !!span &&
    !(isInTable && span.includes('|')) &&
    !(isInHeading && span.includes('\n')) &&
    !span
      .split('\n')
      .slice(1)
      .some((line) => isInTable || isBlockStart(line));

  return isSpan ? span.length : runLength;
};

/**
 * Last line looked at, as the ones after a `$` are read again for each `$` in it.
 * @type {{ text: string, start: number, isInHeading: boolean, isInTable: boolean } | undefined}
 */
let lastLine;

/**
 * Check if the line at the given index is a heading or a table row.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {{ isInHeading: boolean, isInTable: boolean }} Result.
 */
const getLineBlock = (text, index) => {
  const start = text.lastIndexOf('\n', index - 1) + 1;

  if (lastLine?.start !== start || lastLine.text !== text) {
    const line = getLineRest(text, start);

    lastLine = {
      text,
      start,
      isInHeading: HEADING_LINE_REGEX.test(line),
      isInTable: TABLE_ROW_REGEX.test(line.replace(/^(?:[ \t]*>)*[ \t]*/, '')),
    };
  }

  return lastLine;
};

/**
 * Find the next delimiter that isn’t escaped.
 * @param {string} text Text.
 * @param {number} from Index to start at.
 * @param {string} delimiter `$` or `$$`.
 * @param {object} options Options.
 * @param {boolean} options.isWithinParagraph Whether the search stops where the paragraph, the
 * heading or the table cell ends.
 * @returns {number} Index, or `-1` if there is none.
 */
const findDelimiter = (text, from, delimiter, { isWithinParagraph }) => {
  /** @type {{ isInHeading: boolean, isInTable: boolean } | undefined} */
  let block;

  /**
   * Get the block the search starts in, which is only looked at if it matters, as the line can be
   * long.
   * @returns {{ isInHeading: boolean, isInTable: boolean }} Block.
   */
  const getBlock = () => {
    block ??= getLineBlock(text, from);

    return block;
  };

  for (let index = from; index < text.length; index += 1) {
    const char = text[index];

    const skipped =
      isWithinParagraph && (char === ']' || char === '<')
        ? SKIPPED_REGEXES.map((regExp) => matchAt(regExp, text, index)).find(Boolean)
        : undefined;

    if (skipped) {
      index += skipped[0].length - 1;
    } else if (char === '\\') {
      // A backslash at the end of a line escapes nothing, so the line break is still checked
      index += text[index + 1] === '\n' ? 0 : 1;
    } else if (isWithinParagraph && char === '`') {
      // A `$` in code isn’t a delimiter
      index += getCodeSpanLength(text, index, getBlock()) - 1;
    } else if (text.startsWith(delimiter, index)) {
      return index;
    } else if (isWithinParagraph && char === '|' && getBlock().isInTable) {
      return -1;
    } else if (isWithinParagraph && char === '\n') {
      if (
        getBlock().isInHeading ||
        getBlock().isInTable ||
        isBlockStart(getLineRest(text, index + 1))
      ) {
        return -1;
      }
    }
  }

  return -1;
};

/**
 * Get the end of the display math that starts at the given index.
 * @param {string} text Text.
 * @param {number} start Index of the opening `$$`.
 * @returns {number} Index after the closing `$$`, or `-1` if it’s not math.
 */
const getDisplayEnd = (text, start) => {
  // With its delimiters on lines of their own, a block can have any line within it
  if (LINE_PREFIX_REGEX.test(getLineStart(text, start))) {
    const close = findDelimiter(text, start + 2, '$$', { isWithinParagraph: false });

    if (close !== -1 && !getLineRest(text, close + 2).trim()) {
      const content = text.slice(start + 2, close);
      const isFenced = /^[ \t]*\n/.test(content) && /\n(?:[ \t]*>)*[ \t]*$/.test(content);

      if (content.trim() && isFenced) {
        return close + 2;
      }
    }
  }

  const close = findDelimiter(text, start + 2, '$$', { isWithinParagraph: true });

  return close !== -1 && text.slice(start + 2, close).trim() ? close + 2 : -1;
};

/**
 * Get the end of the inline math that starts at the given index. As in Pandoc, the opening `$` is
 * followed by a character other than whitespace, and the closing one comes after such a character
 * and isn’t followed by a digit, so amounts of money like `$5 and $10` are not math.
 * @param {string} text Text.
 * @param {number} start Index of the opening `$`.
 * @returns {number} Index after the closing `$`, or `-1` if it’s not math.
 */
const getInlineEnd = (text, start) => {
  if (!/^[^\s$]/.test(text.slice(start + 1, start + 2))) {
    return -1;
  }

  const close = findDelimiter(text, start + 1, '$', { isWithinParagraph: true });

  return close !== -1 && !/\s/.test(text[close - 1]) && !/^[\d$]/.test(text.slice(close + 1))
    ? close + 1
    : -1;
};

/**
 * Last tags looked at in the last two texts, as a text is read from its start, with and without
 * what follows it: where the text has been searched up to, and the start and end of the last tag.
 * @type {{ text: string, searched: number, start: number, end: number }[]}
 */
let lastTags = [];

/**
 * Check if the given index is within an HTML tag or comment, like a `$` in an attribute value.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {boolean} Result.
 */
const isWithinTag = (text, index) => {
  let last = lastTags.find((tag) => tag.text === text);

  if (!last || last.searched > index + 1) {
    last = { text, searched: 0, start: -1, end: 0 };
  }

  const offset = text.slice(last.searched, index + 1).lastIndexOf('<');

  if (offset !== -1) {
    last.start = last.searched + offset;
    last.end = last.start + (matchAt(HTML_TAG_REGEX, text, last.start)?.[0].length ?? 0);
  }

  last.searched = index + 1;
  lastTags = [last, ...lastTags.filter((tag) => tag.text !== text)].slice(0, 2);

  return last.end > index;
};

/**
 * Read the math token at the given index.
 * @param {string} text Text.
 * @param {number} start Index.
 * @returns {ReturnType<TextEditorSyntaxTokenReader>} Token, or `null` if there is no math. Math is
 * never unreadable: an unmatched `$` is text.
 */
export const readMathToken = (text, start) => {
  // A `$` in the middle of a run of them doesn’t start math, unless the one before it is escaped
  if (
    text[start] !== '$' ||
    AFTER_DOLLAR_REGEX.test(text.slice(Math.max(0, start - 100), start)) ||
    isWithinTag(text, start)
  ) {
    return null;
  }

  const end = text[start + 1] === '$' ? getDisplayEnd(text, start) : getInlineEnd(text, start);

  return end === -1 ? null : { type: 'expression', start, end };
};

/**
 * Check if the given source is an equation and nothing else.
 * @param {string} source Source.
 * @returns {boolean} Result.
 */
export const isMathSource = (source) => readMathToken(source, 0)?.end === source.length;
