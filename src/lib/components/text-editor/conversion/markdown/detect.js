/**
 * Telling Markdown from ordinary text, to convert it when it’s pasted as plain text.
 */

import { TABLE_DELIMITER_ROW_REGEX } from './block-structure.js';
import { findCodeBlocks } from './code-blocks.js';
import { mapCodeSpans } from './code-spans.js';
import { LINK_RESOURCE_SOURCE } from './link-image-syntax.js';
import { UNESCAPED_LOOKBEHIND } from './syntax.js';

/**
 * Regular expression to match an ATX heading with text, capturing the opening sequence.
 */
const HEADING_REGEX = /^ {0,3}(#{1,6})[ \t]+[^\s#]/;
/**
 * Regular expression to match a task list item with text.
 */
const TASK_REGEX = /^[ \t]*[-+*][ \t]+\[[ xX]\][ \t]+\S/;
/**
 * Regular expression to match a list item with text that isn’t indented, capturing the bullet, or
 * the number and the delimiter.
 */
const LIST_ITEM_REGEX = /^(?:([-+*])|(\d{1,9})([.)]))[ \t]+\S/;

/**
 * Regular expression to match an inline link or image, capturing the destination in angle brackets
 * or without them. It can’t follow a word character or a closing bracket, as `handlers[name](a.b)`
 * is code.
 */
const LINK_REGEX = new RegExp(
  [
    String.raw`(?<![\w)\]])(?=!?\[)${UNESCAPED_LOOKBEHIND}`,
    String.raw`(?:!\[[^\[\]\n]*|\[[^\[\]\n]+)\]${LINK_RESOURCE_SOURCE}`,
  ].join(''),
  'g',
);

/**
 * Regular expression to match bold text with asterisks on a line. The asterisks can’t be next to a
 * word character, a slash or another asterisk on the outside, nor a slash on the inside, as
 * `2**3**4` is code and `**\/a/**` is a file path pattern.
 */
const BOLD_REGEX = new RegExp(
  [
    String.raw`(?<![\w*/])(?=\*\*)${UNESCAPED_LOOKBEHIND}\*\*(?![\s*/])`,
    String.raw`[^*\n]+(?<![\s/\\])\*\*(?![\w*/])`,
  ].join(''),
);

/**
 * Check if the lines have an ATX heading. A `#` line right before another line is more likely to be
 * a comment in a shell script or a configuration file, so it only counts on its own.
 * @param {string[]} lines Lines.
 * @returns {boolean} Result.
 */
const hasHeading = (lines) =>
  lines.some((line, index) => {
    const [, marker] = line.match(HEADING_REGEX) ?? [];

    return !!marker && (marker.length > 1 || !lines[index + 1]?.trim());
  });

/**
 * Check if the lines have a table: a row with a pipe followed by a delimiter row with one.
 * @param {string[]} lines Lines.
 * @returns {boolean} Result.
 */
const hasTable = (lines) =>
  lines.some(
    (line, index) =>
      index > 0 &&
      line.includes('|') &&
      lines[index - 1].includes('|') &&
      TABLE_DELIMITER_ROW_REGEX.test(line),
  );

/**
 * Check if the lines have a list: a task list item, or two items in a row, with only blank lines
 * between them if any. The items need the same bullet, or numbers that count up from 0 or 1, as a
 * single one can be anything, like a date or a line of dialogue.
 * @param {string[]} lines Lines.
 * @returns {boolean} Result.
 */
const hasList = (lines) => {
  /** @type {RegExpMatchArray | null} */
  let previous = null;

  return lines.some((line) => {
    if (!line.trim()) {
      return false;
    }

    const item = line.match(LIST_ITEM_REGEX);

    const isNextItem =
      !!item &&
      !!previous &&
      item[1] === previous[1] &&
      item[3] === previous[3] &&
      (!!item[1] || (Number(previous[2]) <= 1 && Number(item[2]) === Number(previous[2]) + 1));

    previous = item;

    return isNextItem || TASK_REGEX.test(line);
  });
};

/**
 * Check if the text has an inline link or image. The destination has to look like a URL, a path, a
 * file name or an anchor, as `[a](b)` can be code.
 * @param {string} text Text without code.
 * @returns {boolean} Result.
 */
const hasLink = (text) =>
  [...text.matchAll(LINK_REGEX)].some(([, bracketed, bare]) => /[./#:]/.test(bracketed ?? bare));

/**
 * Check if the text has bold text, or an inline link or image. Syntax in inline code doesn’t count,
 * as it’s only an example of it.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
const hasInlineSyntax = (text) => {
  const outsideCode = mapCodeSpans(text, {
    /**
     * Blank out a code span.
     * @returns {string} Space.
     */
    inside: () => ' ',
  });

  return BOLD_REGEX.test(outsideCode) || hasLink(outsideCode);
};

/**
 * Check if the given plain text is clearly Markdown: it has a heading, an inline link or image,
 * bold text, a list, a table or a fenced code block. Anything that can well be ordinary text or
 * code is left out, like a single `*`, `_` or `-`, inline code, a quote, a URL and HTML tags,
 * because the text would be changed by the conversion without the user asking for it.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
export const isClearlyMarkdown = (text) => {
  const lines = text.split(/\r\n?|\n/);

  return (
    findCodeBlocks(lines).some(({ closed }) => closed) ||
    hasHeading(lines) ||
    hasTable(lines) ||
    hasList(lines) ||
    hasInlineSyntax(lines.join('\n'))
  );
};

/**
 * Check if the given plain text is a single line that is clearly Markdown with inline syntax, for a
 * place that can’t have blocks, like a table cell. See {@link isClearlyMarkdown}.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
export const isClearlyInlineMarkdown = (text) =>
  !/[\r\n]/.test(text.trim()) && hasInlineSyntax(text);
