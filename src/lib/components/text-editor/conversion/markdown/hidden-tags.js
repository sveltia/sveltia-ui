/**
 * Hiding the tags in links and code spans over lines, which the editor can’t read, as Lexical reads
 * Markdown line by line. They become text, and the tags in them would become real ones. The same
 * goes for MDX expressions and backticks in links.
 */

import { getLinkSyntax } from '../../syntaxes/link-syntax.js';
import { LESS_THAN_PLACEHOLDER } from '../placeholder-chars.js';
import {
  endsParagraph,
  interruptsParagraph,
  TABLE_DELIMITER_ROW_REGEX,
  TABLE_ROW_LINE_REGEX,
} from './block-structure.js';
import { mapOutsideCodeBlocks } from './code-blocks.js';
import { findCodeSpans, mapCodeSpans } from './code-spans.js';
import { findSyntaxTokens } from './custom-syntax/tokens.js';
import { getBlockquoteLevel, groupParagraphLines, isInSameBlockquote } from './formatting.js';
import { HIDDEN_CHARS } from './placeholders.js';
import { LIST_MARKER, MARKER_END, UNESCAPED_LOOKBEHIND, matchAt } from './syntax.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from '../../syntaxes/types.js';
 */

/**
 * Whitespace with up to one line break. Each part can only match one way, so a long run of spaces
 * doesn’t take quadratic time.
 */
const LINK_SPACE = String.raw`[ \t]*(?:\n[ \t]*)?`;

/**
 * Regular expression to match the destination and the title of a link, either of which can be
 * missing, up to the closing parenthesis. They’re in a paragraph, without any blank line.
 * @see https://spec.commonmark.org/0.31.2/#links
 */
const LINK_RESOURCE_REGEX = new RegExp(
  [
    String.raw`${LINK_SPACE}(?!\s)(?:<[^<>\n]*>|[^\s<]\S*?)?`,
    String.raw`(?:(?=\s)${LINK_SPACE}`,
    String.raw`(?:"(?:[^"\\]|\\[^])*"|'(?:[^'\\]|\\[^])*'|\((?:[^()\\]|\\[^])*\)))?`,
    String.raw`(?=${LINK_SPACE}\))`,
  ].join(''),
  'y',
);

/**
 * Regular expression to match the end of a link text and the opening parenthesis after it.
 */
const LINK_RESOURCE_START_REGEX = new RegExp(String.raw`(?=\])${UNESCAPED_LOOKBEHIND}\]\(`, 'g');

/**
 * Replace the destinations and the titles of the links in a paragraph.
 * @param {string} paragraph Paragraph.
 * @param {(resource: string, offset: number) => string} replace Function to get the replacement of
 * a destination with its title.
 * @returns {string} Paragraph.
 */
const replaceLinkResources = (paragraph, replace) => {
  let result = '';
  let copied = 0;
  // End of a destination that has been found not to be closed, so it’s not read again from each
  // `](` in it
  let unclosedEnd = 0;

  [...paragraph.matchAll(LINK_RESOURCE_START_REGEX)].forEach(({ index }) => {
    const start = index + 2;

    if (start < copied || (start < unclosedEnd && paragraph[start] !== '<')) {
      return;
    }

    const [resource] = matchAt(LINK_RESOURCE_REGEX, paragraph, start) ?? [];

    if (resource === undefined) {
      if (start >= unclosedEnd) {
        unclosedEnd =
          start + /** @type {RegExpMatchArray} */ (paragraph.slice(start).match(/^\S*/))[0].length;
      }
    } else {
      result += paragraph.slice(copied, start) + replace(resource, start);
      copied = start + resource.length;
    }
  });

  return result + paragraph.slice(copied);
};

/**
 * Regular expression to match the first line of an indented code block.
 * @see https://spec.commonmark.org/0.31.2/#indented-code-blocks
 */
const INDENTED_CODE_REGEX = /^(?: {4}|\t)/;
/**
 * Regular expression to match the first line of a list item.
 */
const LIST_ITEM_REGEX = new RegExp(`^ {0,3}${LIST_MARKER}${MARKER_END}`);

/**
 * Count the cells of a table row, split by the pipes that aren’t escaped.
 * @param {string} row Row.
 * @returns {number} Count.
 * @see https://github.github.com/gfm/#tables-extension-
 */
const countCells = (row) =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/).length;

/**
 * @typedef {object} MarkdownParagraph
 * @property {number[]} indexes Indexes of its lines.
 * @property {boolean} isCode Whether it’s an indented code block.
 */

/**
 * Group the lines of a part of a Markdown string outside fenced code blocks into paragraphs,
 * reading each line without its blockquote markers. Other blocks over lines, like a list item,
 * count as well. A line that starts with a pipe is only a table row after a delimiter row.
 * @param {string[]} lines Lines.
 * @returns {{ prefixes: string[], contents: string[], paragraphs: MarkdownParagraph[] }} Blockquote
 * prefix of each line, each line without it, and the paragraphs, in order.
 */
export const findParagraphs = (lines) => {
  let isInTable = false;

  /**
   * Check if a line continues the paragraph before it.
   * @param {number} index Index of the line.
   * @param {object} context Context.
   * @param {string[]} context.contents Lines without their blockquote markers.
   * @param {string[]} context.prefixes Blockquote markers of each line.
   * @param {number} context.level Blockquote level of the paragraph.
   * @returns {boolean} Result.
   */
  const canContinue = (index, { contents, prefixes, level }) => {
    const content = contents[index];
    const isSameQuote = isInSameBlockquote(level, prefixes[index]);

    // A delimiter row comes right after the header row. A row is in the same blockquote, not a
    // lazy continuation line
    isInTable =
      isSameQuote &&
      getBlockquoteLevel(prefixes[index]) === level &&
      ((TABLE_DELIMITER_ROW_REGEX.test(content) &&
        contents[index - 1].includes('|') &&
        countCells(content) === countCells(contents[index - 1])) ||
        (isInTable && !!content.trim()));

    return (
      isSameQuote &&
      !isInTable &&
      !endsParagraph(contents[index - 1]) &&
      (!interruptsParagraph(content) || TABLE_ROW_LINE_REGEX.test(content))
    );
  };

  const { prefixes, contents, paragraphs } = groupParagraphLines(lines, canContinue);
  // Whether the last block that isn’t blank is in a list item, where an indented block is text
  let isInListItem = false;

  return {
    prefixes,
    contents,
    paragraphs: paragraphs.map((indexes) => {
      const first = contents[indexes[0]];

      // A block that starts with an indented line is code
      if (INDENTED_CODE_REGEX.test(first)) {
        return { indexes, isCode: !isInListItem };
      }

      // A line in a list item after the first one is indented as well
      if (first.trim()) {
        isInListItem = LIST_ITEM_REGEX.test(first) || (isInListItem && /^[ \t]/.test(first));
      }

      return { indexes, isCode: false };
    }),
  };
};

/**
 * Apply a function to the paragraphs in a Markdown string, without the markers of the
 * blockquote they’re in; see {@link findParagraphs}. Code is kept as is.
 * @param {string} value Markdown string.
 * @param {(paragraph: string) => string} callback Function that returns a processed paragraph. It
 * must keep the line breaks.
 * @returns {string} Processed Markdown string.
 */
const mapParagraphs = (value, callback) =>
  mapOutsideCodeBlocks(value, (part) => {
    const { prefixes, contents, paragraphs } = findParagraphs(part.split('\n'));

    return paragraphs
      .flatMap(({ indexes, isCode }) => {
        const paragraph = indexes.map((index) => contents[index]);

        return isCode ? paragraph : callback(paragraph.join('\n')).split('\n');
      })
      .map((content, index) => `${prefixes[index]}${content}`)
      .join('\n');
  });

/**
 * Hide the tags in a piece of Markdown with a placeholder if it’s over lines.
 * @param {string} markdown Markdown.
 * @returns {string} Processed Markdown.
 */
const hideTags = (markdown) =>
  markdown.includes('\n') ? markdown.replaceAll('<', LESS_THAN_PLACEHOLDER) : markdown;

/**
 * Hide the characters in the destination or the title of a link that Lexical or the MDX import
 * would read as other syntax: a `<` and a `{`, which would start a tag or an expression, and a
 * backtick, which Lexical would pair with another one as a code span, while CommonMark reads the
 * link first. That’s needed where the link is over lines, which Lexical can’t import, or has a
 * backtick. All of them are hidden then, as the text may not be a link after all, like `` a](`<b>`)
 * ``, where the code span would otherwise go. The link imported by Lexical gets them back.
 * @param {string} resource Destination and title.
 * @param {TextEditorSyntax} [syntax] Syntax of the editor.
 * @returns {string} Processed destination and title.
 */
const hideLinkSyntax = (resource, syntax) => {
  if (!/[\n`]/.test(resource)) {
    return resource;
  }

  /**
   * Hide the characters in a piece of the resource.
   * @param {string} piece Piece.
   * @returns {string} Processed piece.
   */
  const hide = (piece) =>
    HIDDEN_CHARS.reduce(
      (result, [char, placeholder]) => result.replaceAll(char, placeholder),
      piece,
    );

  // The syntax of a template language is left to be read. In MDX, these characters are text here
  const linkSyntax = getLinkSyntax(syntax);

  const tokens =
    linkSyntax && !(/** @type {BuiltinSyntax} */ (linkSyntax).hasInertLinks)
      ? findSyntaxTokens(resource, linkSyntax).tokens
      : [];

  let result = '';
  let index = 0;

  tokens.forEach(({ start, end }) => {
    result += hide(resource.slice(index, start)) + resource.slice(start, end);
    index = end;
  });

  return result + hide(resource.slice(index));
};

/**
 * Hide the tags and other syntax in the destination and the title of links; see
 * {@link hideLinkSyntax}.
 * @param {string} value Markdown string to process.
 * @param {TextEditorSyntax} [syntax] Syntax of the editor.
 * @returns {string} Processed Markdown string.
 */
export const hideTagsInLinks = (value, syntax) =>
  value.includes('](') && (/`/.test(value) || (/[<{]/.test(value) && value.includes('\n')))
    ? mapParagraphs(value, (paragraph) => {
        const codeSpans = paragraph.includes('`') ? findCodeSpans(paragraph) : [];

        // A `](` in a code span, like `` `a[0](` ``, doesn’t start a link
        return replaceLinkResources(paragraph, (resource, offset) =>
          codeSpans.some(({ start, end }) => start < offset - 2 && offset <= end)
            ? resource
            : hideLinkSyntax(resource, syntax),
        );
      })
    : value;

/**
 * Hide the tags in the code spans that are still over lines after `splitMultilineFormatting()`.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 */
export const hideTagsInCodeSpans = (value) =>
  value.includes('<') && /`[^`]*\n/.test(value)
    ? mapParagraphs(value, (paragraph) => mapCodeSpans(paragraph, { inside: hideTags }))
    : value;
