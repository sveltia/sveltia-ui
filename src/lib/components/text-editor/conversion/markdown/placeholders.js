/**
 * Placeholders added to Markdown before it’s imported, so Lexical reads it as CommonMark does,
 * and removed from the imported text.
 */

import {
  CODE_SPACE_PLACEHOLDER,
  CODE_TAB_PLACEHOLDER,
  ESCAPED_BACKSLASH_PLACEHOLDER,
  HTML_BLOCK_PLACEHOLDER,
  BACKTICK_PLACEHOLDER,
  BRACE_PLACEHOLDER,
  LESS_THAN_PLACEHOLDER,
  LINE_BREAK_PLACEHOLDER,
} from '../placeholder-chars.js';
import { hasOpenDestination, hasUnsafeLink } from '../link-safety.js';
import {
  ABBREVIATION_DEFINITION_REGEX,
  ABBREVIATION_PLACEHOLDER,
  findHtmlBlockLines,
  findLinkDefinitionLines,
} from './block-structure.js';
import { mapLinesOutsideCodeBlocks, mapOutsideCodeBlocks } from './code-blocks.js';
import { findCodeSpans, mapCodeSpans } from './code-spans.js';
import { MASKED_SYNTAX_REGEX, unmaskSyntax } from './custom-syntax/mask.js';
import { countBackslashesBefore, INLINE_HTML_REGEX } from './syntax.js';

/**
 * @import { CodeSpan } from './code-spans.js';
 */

/**
 * Global version of `INLINE_HTML_REGEX`.
 */
const GLOBAL_INLINE_HTML_REGEX = new RegExp(INLINE_HTML_REGEX, 'g');

/**
 * Add placeholders around the backslashes at the end of a line, so Lexical reads them as CommonMark
 * does. Lexical looks for a hard line break, a backslash at the end of a line, after it has removed
 * the escapes from the text, so an escaped backslash, like `foo\\`, `` `foo\` `` in a code span or
 * `_foo\\_`, becomes a hard line break, losing the backslash, and `foo\\\` loses its hard line
 * break. A placeholder after the escaped backslashes, or before the closing backticks of a code
 * span, keeps the backslash from ending the text.
 * @param {string} line Line.
 * @returns {string} Processed line.
 * @see https://spec.commonmark.org/0.31.2/#hard-line-breaks
 */
const markLineEndBackslashes = (line) => {
  if (!/[\\`][*_~]*$/.test(line)) {
    return line;
  }

  const codeSpan = findCodeSpans(line).findLast(({ end }) => /^[*_~]*$/.test(line.slice(end)));

  // Backslashes are literal in a code span
  if (codeSpan) {
    const index = codeSpan.end - codeSpan.fenceLength;

    return line[index - 1] === '\\'
      ? `${line.slice(0, index)}${ESCAPED_BACKSLASH_PLACEHOLDER}${line.slice(index)}`
      : line;
  }

  // The escaped backslashes are followed by formatting markers, if any, and the backslash of a hard
  // line break, if any. They’re counted from the end rather than matched with a regular expression,
  // which would take quadratic time on a long run of backslashes or markers
  const index = [true, false]
    .map((hasHardLineBreak) => {
      let end = line.length - (hasHardLineBreak && line.endsWith('\\') ? 1 : 0);

      while (end > 0 && '*_~'.includes(line[end - 1])) {
        end -= 1;
      }

      const backslashes = countBackslashesBefore(line, end);

      return backslashes && backslashes % 2 === 0 ? end : -1;
    })
    .find((end) => end !== -1);

  return index === undefined
    ? line
    : `${line.slice(0, index)}${ESCAPED_BACKSLASH_PLACEHOLDER}${line.slice(index)}`;
};

/**
 * Replace the tabs in the code spans of a line, and the spaces in a code span made only of spaces,
 * with placeholders. Lexical turns a tab into a tab node, which has no format, so a tab in a code
 * span would leave the code span, and a code span with only tabs would be exported as text. Also,
 * Lexical takes a paragraph with up to 3 whitespace characters as empty, and removes it, even if
 * they’re code, like `` ` ` ``. The spaces of other code spans are left alone, as one of them is
 * stripped from both ends of the code span if the code isn’t all spaces.
 * @param {string} line Line.
 * @returns {string} Processed line.
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
const markCodeSpanWhitespace = (line) => {
  if (!/`[ \t]|\t/.test(line)) {
    return line;
  }

  return mapCodeSpans(line, {
    /**
     * Replace the whitespace in the code of a code span.
     * @param {string} codeSpan Code span, with its backticks.
     * @param {CodeSpan} span Position of the code span.
     * @returns {string} Processed code span.
     */
    inside: (codeSpan, { fenceLength }) => {
      const fence = codeSpan.slice(0, fenceLength);
      const content = codeSpan.slice(fenceLength, -fenceLength);

      return `${fence}${
        /^ +$/.test(content)
          ? CODE_SPACE_PLACEHOLDER.repeat(content.length)
          : content.replaceAll('\t', CODE_TAB_PLACEHOLDER)
      }${fence}`;
    },
  });
};

/**
 * Hidden characters and their placeholders; see `hideTagsInLinks()` and `hideTagsInCodeSpans()`.
 * @type {[string, string][]}
 */
export const HIDDEN_CHARS = [
  ['<', LESS_THAN_PLACEHOLDER],
  ['{', BRACE_PLACEHOLDER],
  ['`', BACKTICK_PLACEHOLDER],
];

/**
 * Regular expression to match any of the {@link HIDDEN_CHARS} placeholders.
 */
export const HIDDEN_CHAR_PLACEHOLDER_REGEX = new RegExp(
  `[${LESS_THAN_PLACEHOLDER}${BRACE_PLACEHOLDER}${BACKTICK_PLACEHOLDER}]`,
);

/**
 * Global version of `HIDDEN_CHAR_PLACEHOLDER_REGEX`.
 */
const GLOBAL_HIDDEN_CHAR_PLACEHOLDER_REGEX = new RegExp(HIDDEN_CHAR_PLACEHOLDER_REGEX, 'g');

/**
 * Hidden characters by their placeholders.
 * @type {Record<string, string>}
 */
const HIDDEN_CHAR_MAP = Object.fromEntries(
  HIDDEN_CHARS.map(([char, placeholder]) => [placeholder, char]),
);

/**
 * Remove the placeholders added by `addImportPlaceholders()` from imported text, and restore the
 * syntax replaced with `maskSyntax()`.
 * @param {string} text Text.
 * @returns {string} Text without the placeholders.
 */
export const removeImportPlaceholders = (text) =>
  unmaskSyntax(text)
    .replaceAll(ESCAPED_BACKSLASH_PLACEHOLDER, '')
    .replaceAll(HTML_BLOCK_PLACEHOLDER, '')
    .replaceAll(LINE_BREAK_PLACEHOLDER, '\n')
    .replace(GLOBAL_HIDDEN_CHAR_PLACEHOLDER_REGEX, (placeholder) => HIDDEN_CHAR_MAP[placeholder])
    .replaceAll(CODE_TAB_PLACEHOLDER, '\t')
    .replaceAll(CODE_SPACE_PLACEHOLDER, ' ');

/**
 * Regular expression to match the syntax encoded by `maskSyntax()` that has text after it.
 */
const SYNTAX_BEFORE_TEXT_REGEX = new RegExp(
  `${MASKED_SYNTAX_REGEX.source}(?=.)(?!${MASKED_SYNTAX_REGEX.source})`,
  'g',
);

/**
 * Check if the given line is an abbreviation definition that can be saved as is. One with a link
 * that runs a script, or that goes on in the next line, is read like any other text, so the link is
 * removed or escaped.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
const isSafeAbbreviationDefinition = (line) => {
  if (!ABBREVIATION_DEFINITION_REGEX.test(line)) {
    return false;
  }

  const text = removeImportPlaceholders(line);

  return !hasUnsafeLink(text) && !hasOpenDestination(text);
};

/**
 * Mark the lines of the HTML blocks in a part of a Markdown string with a placeholder at the start,
 * so they’re imported as raw HTML, without the Markdown syntax being read; see `RAW_HTML`. So are
 * the link reference definitions, which an escape or a decoded character would change, and the
 * abbreviation definitions, whose `*` would otherwise be escaped, or taken for italics. Their
 * tabs, and those in the inline HTML of the other lines, are replaced with a placeholder, as
 * Lexical would otherwise split the raw HTML into separate nodes around a tab node.
 * @param {string} part Part of a Markdown string outside fenced code blocks.
 * @returns {string} Processed part.
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 * @see https://github.com/sveltia/sveltia-cms/issues/1106
 */
const markHtml = (part) => {
  const lines = part.split('\n');
  const htmlBlockLines = findHtmlBlockLines(lines);
  const definitionLines = findLinkDefinitionLines(lines);

  return lines
    .map((line, index) => {
      const isRawLine = htmlBlockLines[index] || definitionLines[index];

      if (isRawLine || isSafeAbbreviationDefinition(line)) {
        const rawLine = line.replaceAll('\t', CODE_TAB_PLACEHOLDER);

        return isRawLine
          ? `${HTML_BLOCK_PLACEHOLDER}${rawLine}`
          : // The syntax in it is imported as such, so it’s still syntax once the text is edited
            `${ABBREVIATION_PLACEHOLDER}${rawLine.replace(
              SYNTAX_BEFORE_TEXT_REGEX,
              `$&${ABBREVIATION_PLACEHOLDER}`,
            )}`;
      }

      return line.includes('\t')
        ? line.replace(GLOBAL_INLINE_HTML_REGEX, (tag) =>
            tag.replaceAll('\t', CODE_TAB_PLACEHOLDER),
          )
        : line;
    })
    .join('\n');
};

/**
 * Add placeholders to a Markdown string, so Lexical reads it as CommonMark does; see
 * `markLineEndBackslashes()` and `markCodeSpanWhitespace()`.
 * Lines in fenced code blocks are left untouched. The placeholders are removed from the imported
 * text with `removeImportPlaceholders()`.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 */
export const addImportPlaceholders = (value) =>
  mapLinesOutsideCodeBlocks(
    /<|\]:/.test(value) ? mapOutsideCodeBlocks(value, markHtml) : value,
    (line) => markCodeSpanWhitespace(markLineEndBackslashes(line)),
  );
