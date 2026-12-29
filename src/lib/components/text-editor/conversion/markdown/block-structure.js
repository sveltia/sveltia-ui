/**
 * Regular expressions and helpers to read the block structure of a Markdown string, like the
 * headings, the HTML blocks and the lines that end a paragraph.
 */

import { HTML_BLOCK_PLACEHOLDER } from '../placeholder-chars.js';
import {
  ATX_HEADING_MARKER,
  CODE_FENCE,
  DEFINITION_DESTINATION,
  DEFINITION_LABEL,
  HTML_TAG_SOURCE,
  LIST_MARKER,
  MARKER_END,
  SETEXT_UNDERLINE,
  THEMATIC_BREAK,
  WHITESPACE_OR_PUNCTUATION,
} from './syntax.js';

/**
 * Regular expression to match a setext heading underline, like `===` or `---`.
 */
export const SETEXT_UNDERLINE_REGEX = new RegExp(`^ {0,3}${SETEXT_UNDERLINE}`);
/**
 * Regular expression to match an ATX heading, like `## Heading`.
 */
export const ATX_HEADING_REGEX = new RegExp(`^ {0,3}${ATX_HEADING_MARKER}${MARKER_END}`);

/**
 * Regular expression to match a thematic break, like `***` or `- - -`.
 */
const THEMATIC_BREAK_REGEX = new RegExp(`^ {0,3}${THEMATIC_BREAK}`);

/**
 * Names of the HTML elements that start an HTML block that can interrupt a paragraph, as opposed to
 * inline HTML, like `<span>`, which a paragraph can start with.
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 */
const HTML_BLOCK_TAG_NAMES = [
  'address',
  'article',
  'aside',
  'base',
  'basefont',
  'blockquote',
  'body',
  'caption',
  'center',
  'col',
  'colgroup',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'frame',
  'frameset',
  'h[1-6]',
  'head',
  'header',
  'hr',
  'html',
  'iframe',
  'legend',
  'li',
  'link',
  'main',
  'menu',
  'menuitem',
  'nav',
  'noframes',
  'ol',
  'optgroup',
  'option',
  'p',
  'param',
  'search',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'title',
  'tr',
  'track',
  'ul',
];

/**
 * Start and end conditions of the HTML blocks that can interrupt a paragraph: a raw text element, a
 * comment, a processing instruction, a declaration, a CDATA section or a block element. The start
 * is what follows the `<` at the start of the line. The end of the block is the line that matches
 * the end condition, or the line before a blank line if there’s none.
 * @type {[string, RegExp | null][]}
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 */
const HTML_BLOCK_CONDITION_SOURCES = [
  ['(?:script|pre|style|textarea)(?:[ \\t>]|$)', /<\/(?:pre|script|style|textarea)>/i],
  ['!--', /-->/],
  ['\\?', /\?>/],
  ['![A-Za-z]', />/],
  ['!\\[CDATA\\[', /\]\]>/],
  [`/?(?:${HTML_BLOCK_TAG_NAMES.join('|')})(?:[ \\t>]|/>|$)`, null],
];

/**
 * Regular expression to match the start of an HTML block that can interrupt a paragraph; see
 * {@link HTML_BLOCK_CONDITION_SOURCES}.
 */
const HTML_BLOCK_START_REGEX = new RegExp(
  `<(?:${HTML_BLOCK_CONDITION_SOURCES.map(([start]) => start).join('|')})`,
  'i',
);

/**
 * Start and end conditions of the HTML blocks that can interrupt a paragraph, with the start as a
 * regular expression to match a line; see {@link HTML_BLOCK_CONDITION_SOURCES}.
 * @type {[RegExp, RegExp | null][]}
 */
const HTML_BLOCK_CONDITIONS = HTML_BLOCK_CONDITION_SOURCES.map(([start, end]) => [
  new RegExp(`^ {0,3}<(?:${start})`, 'i'),
  end,
]);

/**
 * Check if the given line starts an HTML block that can interrupt a paragraph.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
export const startsHtmlBlock = (line) => HTML_BLOCK_CONDITIONS.some(([start]) => start.test(line));

/**
 * Regular expression to match a line that starts an HTML block that can’t interrupt a paragraph.
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 */
const STANDALONE_HTML_TAG_REGEX = new RegExp(
  `^ {0,3}(?!</?(?:pre|script|style|textarea)\\b)(?:${HTML_TAG_SOURCE})[ \\t]*$`,
  'i',
);

/**
 * Regular expression to match a line that doesn’t continue a paragraph: an ATX heading, a
 * blockquote, a list item, a code fence, a table row, an HTML block, an indented code block, a
 * thematic break or a setext heading underline.
 */
const NON_PARAGRAPH_LINE_REGEX = new RegExp(
  [
    ATX_HEADING_REGEX.source,
    `^ {0,3}(?:>|${LIST_MARKER}${MARKER_END}|${CODE_FENCE}|\\|)`,
    `^ {0,3}${HTML_BLOCK_START_REGEX.source}`,
    /^(?: {4}|\t)/.source,
    THEMATIC_BREAK_REGEX.source,
    SETEXT_UNDERLINE_REGEX.source,
  ].join('|'),
  'i',
);

/**
 * Regular expression to match a table row, which starts with a pipe.
 */
export const TABLE_ROW_LINE_REGEX = /^ {0,3}\|/;

/**
 * Regular expression to match a line the editor imports as a table row, capturing the cells. Unlike
 * in GitHub Flavored Markdown, it needs a pipe at both ends and can’t be indented.
 */
export const TABLE_ROW_REGEX = /^\|(.+)\|[ \t]*$/;

/**
 * Regular expression to match a link reference definition on a single line.
 * @see https://spec.commonmark.org/0.31.2/#link-reference-definitions
 */
const LINK_DEFINITION_REGEX = new RegExp(
  [
    String.raw`^ {0,3}(?!\[\^)${DEFINITION_LABEL}[ \t]*${DEFINITION_DESTINATION}`,
    String.raw`(?:[ \t]+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?[ \t]*$`,
  ].join(''),
);

/**
 * Regular expression source to match a `*` that closes italic text, as per the CommonMark flanking
 * rules.
 */
const ITALIC_CLOSING = [
  String.raw`(?<!\s)(?:(?<!${WHITESPACE_OR_PUNCTUATION})\*|\*(?=${WHITESPACE_OR_PUNCTUATION}|$))`,
  String.raw`(?!\*)`,
].join('');

/**
 * Regular expression to match the start of an abbreviation definition, like `*[HTML]: Hyper Text`,
 * which kramdown and PHP Markdown Extra read. A bullet list item has a space after the `*`. A line
 * whose next `*` closes the first one, like `*[Note]:* text`, starts with italic text instead. The
 * `**` of bold text is skipped. One in the label, like in `*[a*b]: c`, doesn’t matter, as kramdown
 * reads the definition first.
 * @see https://kramdown.gettalong.org/syntax.html#abbreviations
 */
export const ABBREVIATION_DEFINITION_REGEX = new RegExp(
  [
    String.raw`^ {0,3}\*(?!${DEFINITION_LABEL}(?:[^*\\]|\\.|\*\*)*${ITALIC_CLOSING})`,
    DEFINITION_LABEL,
  ].join(''),
  'u',
);

/**
 * Placeholder put at the start of an abbreviation definition, and of the text after syntax in it.
 * It’s the one for an HTML block twice, so it’s removed along with it, but the definition can be
 * told from a line of an HTML block.
 */
export const ABBREVIATION_PLACEHOLDER = HTML_BLOCK_PLACEHOLDER.repeat(2);

/**
 * Regular expression to match italic text at the start of a line, which can go on in the next lines
 * of the paragraph.
 */
const LINE_START_ITALIC_REGEX = new RegExp(
  String.raw` {0,3}\*(?:[^*\\\n]|\\[^\n]|\\?\n(?![ \t]*(?:\n|$))|\*\*)*${ITALIC_CLOSING}`,
  'uy',
);

/**
 * Regular expression to match the delimiter row of a table, like `| --- | :-: |`. It has a pipe, so
 * a line like `--` isn’t one.
 * @see https://github.github.com/gfm/#delimiter-row
 */
export const TABLE_DELIMITER_ROW_REGEX =
  /^(?=.*\|) {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/**
 * Regular expression to match a line that is a block on its own, so the line after it isn’t in a
 * paragraph: an ATX heading or a thematic break. A setext heading underline is one as well, but
 * only after a paragraph line.
 */
const SINGLE_LINE_BLOCK_REGEX = new RegExp(
  [ATX_HEADING_REGEX.source, THEMATIC_BREAK_REGEX.source].join('|'),
);

/**
 * Regular expression to match a line that ends the paragraph before it: a line that doesn’t
 * continue a paragraph, other than an indented line, which does.
 */
const PARAGRAPH_INTERRUPTION_REGEX = new RegExp(
  NON_PARAGRAPH_LINE_REGEX.source.replace(`|${/^(?: {4}|\t)/.source}`, ''),
  'i',
);

/**
 * Check if a line is blank. Any other whitespace than spaces and tabs, like a full-width space, is
 * text in Markdown.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
const isBlankLine = (line) => !/[^ \t]/.test(line);

/**
 * Check if the given line is paragraph text: a line that isn’t blank and doesn’t start another
 * block, or continue one like an indented code block.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
export const isParagraphLine = (line) => !isBlankLine(line) && !NON_PARAGRAPH_LINE_REGEX.test(line);

/**
 * Check if a paragraph can’t continue after the given line: a blank line, or a block on its own,
 * like a heading or a thematic break.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
export const endsParagraph = (line) => isBlankLine(line) || SINGLE_LINE_BLOCK_REGEX.test(line);

/**
 * Find the link reference definitions among the given lines. One can’t interrupt a paragraph, where
 * it’s text.
 * @param {string[]} lines Lines of a part of a Markdown string outside fenced code blocks.
 * @returns {boolean[]} Whether each line is a definition.
 */
export const findLinkDefinitionLines = (lines) => {
  let canStart = true;

  return lines.map((line) => {
    const isDefinition = canStart && LINK_DEFINITION_REGEX.test(line);

    canStart = isDefinition || endsParagraph(line);

    return isDefinition;
  });
};

/**
 * Check if the given line can’t continue the paragraph before it: a blank line, or a line that
 * starts another block, like a list item, a heading or a table row. An indented line continues it.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
export const interruptsParagraph = (line) =>
  isBlankLine(line) || PARAGRAPH_INTERRUPTION_REGEX.test(line);

/**
 * Check if one of the lines in a range of a Markdown string is an abbreviation definition. A line
 * that only starts like one is italic text if its first `*` is closed on a later line.
 * @param {string} value Markdown string.
 * @param {number} start Start of the first line.
 * @param {number} end End of the range, which can be within the last line.
 * @returns {boolean} Result.
 */
export const hasAbbreviationDefinition = (value, start, end) => {
  const lineEnd = value.indexOf('\n', end);
  let nextLineStart = start;

  return value
    .slice(start, lineEnd === -1 ? undefined : lineEnd)
    .split('\n')
    .some((line) => {
      LINE_START_ITALIC_REGEX.lastIndex = nextLineStart;
      nextLineStart += line.length + 1;

      const [definition] = line.match(ABBREVIATION_DEFINITION_REGEX) ?? [];

      if (!definition) {
        return false;
      }

      const [italic] = LINE_START_ITALIC_REGEX.exec(value) ?? [];

      return (
        !italic ||
        italic.length < definition.length ||
        italic.split('\n').slice(1).some(interruptsParagraph)
      );
    });
};

/**
 * Create a reader that tells line by line if a part of a Markdown string is in an HTML block, which
 * is raw HTML, without any Markdown syntax.
 * @returns {{ isInBlock: (line: string) => boolean, isOpen: () => boolean }} Function to read the
 * next line and check if it’s in an HTML block, and function to check if the block can go on in the
 * line after it.
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 */
export const createHtmlBlockReader = () => {
  /**
   * End condition of the current HTML block: a regular expression, `null` for a blank line, or
   * `undefined` if the line is not in an HTML block.
   * @type {RegExp | null | undefined}
   */
  let end;
  let isInParagraph = false;

  return {
    /**
     * Check if the block can go on in the next line.
     * @returns {boolean} Result.
     */
    isOpen: () => end !== undefined,
    /**
     * Read the next line, and check if it’s in an HTML block.
     * @param {string} line Line.
     * @returns {boolean} Result.
     */
    isInBlock: (line) => {
      const isBlank = isBlankLine(line);

      if (end === null && isBlank) {
        end = undefined;
      }

      if (end === undefined) {
        const condition = HTML_BLOCK_CONDITIONS.find(([start]) => start.test(line));

        if (condition) {
          [, end] = condition;
        } else if (!isInParagraph && STANDALONE_HTML_TAG_REGEX.test(line)) {
          end = null;
        } else {
          // A heading or a thematic break doesn’t leave a paragraph open, so a standalone tag after
          // it starts an HTML block. A line like `===` is a heading underline only after a
          // paragraph line, and paragraph text otherwise
          isInParagraph =
            !endsParagraph(line) &&
            // Out of a paragraph, an indented line is code
            (isInParagraph ? !SETEXT_UNDERLINE_REGEX.test(line) : !/^(?: {4}| {0,3}\t)/.test(line));

          return false;
        }
      }

      if (end?.test(line)) {
        end = undefined;
      }

      isInParagraph = false;

      return true;
    },
  };
};

/**
 * Find the lines of a part of a Markdown string that are in an HTML block.
 * @param {string[]} lines Lines of a part of a Markdown string outside fenced code blocks.
 * @returns {boolean[]} Whether each line is in an HTML block.
 */
export const findHtmlBlockLines = (lines) => {
  const { isInBlock } = createHtmlBlockReader();

  return lines.map((line) => isInBlock(line));
};
