/**
 * Finding the code blocks the editor has as text: indented ones, fenced ones that start on the line
 * of a list item, like `- ~~~`, or are in a blockquote, and the lines of a `{% highlight %}` tag of
 * Jekyll.
 * @see https://spec.commonmark.org/0.31.2/#indented-code-blocks
 */

import {
  CODE_BLANK_LINE_PLACEHOLDER,
  CODE_LINE_PLACEHOLDER,
  CODE_TAB_PLACEHOLDER,
  CODE_TAG_PLACEHOLDER,
} from '../placeholder-chars.js';
import { readCodeLines } from './code-line-reader.js';
import { INLINE_HTML_REGEX } from './syntax.js';

/**
 * @import { IndentedCodeLine, ReaderOptions } from './code-line-reader.js';
 */

/**
 * Find the lines of the code blocks the editor has as text: indented ones, and fenced ones that
 * start on the line of a list item, which not every renderer reads, or are in a blockquote.
 * @param {string[]} lines Lines of a Markdown string.
 * @param {Partial<ReaderOptions>} [options] Options.
 * @returns {IndentedCodeLine[]} Result for each line.
 */
export const findIndentedCode = (lines, { isExpected = () => false, hasCodeBlocks = true } = {}) =>
  readCodeLines(lines, { isExpected, hasCodeBlocks });

/**
 * Regular expression to match what a Markdown string with any code the editor has as text has.
 */
const CODE_REGEX = /^.*(?: {4}|\t)|^[ \t]*[^ \t`~\n].*(?:`{3}|~{3})|^[ \t]*\{%-?[ \t]*highlight/m;
/**
 * Global version of `INLINE_HTML_REGEX`.
 */
const GLOBAL_INLINE_HTML_REGEX = new RegExp(INLINE_HTML_REGEX, 'g');

/**
 * Put a placeholder before each line found with {@link findIndentedCode}, so it’s kept as it is.
 * The import would otherwise read Markdown in it, like the `*` in `*args`, or a list or a fence. A
 * line that isn’t code for every renderer has two of them, or three if that’s only because it’s in
 * a nested blockquote. In a line that can’t be kept as a whole, only the tags have a placeholder,
 * so they’re escaped once it’s no longer code.
 * @param {string} value Markdown string to process.
 * @param {object} [options] Options.
 * @param {(line: string) => boolean} [options.hasSyntax] Function to check if a line has the syntax
 * of the editor, which is read even in code.
 * @returns {string} Processed Markdown string.
 */
export const markIndentedCode = (value, { hasSyntax = () => false } = {}) => {
  if (!CODE_REGEX.test(value)) {
    return value;
  }

  const lines = value.split('\n');
  const codeLines = findIndentedCode(lines);
  // Number of blank lines right after a marked line, or `0` anywhere else
  let blankLines = 0;
  let isAfterCode = false;

  return lines
    .map((line, index) => {
      if (/^[ \t]*$/.test(line)) {
        blankLines += isAfterCode ? 1 : 0;

        return line;
      }

      const { isCode, isCertain, isNested, quoteLength = 0, isPartial } = codeLines[index];
      const uncertainLength = isNested ? 3 : 2;
      const extraBlankLines = Math.max(blankLines - 1, 0);

      blankLines = 0;
      isAfterCode = isCode && !isPartial && !hasSyntax(line);

      if (!isAfterCode) {
        return isCode
          ? line.replace(GLOBAL_INLINE_HTML_REGEX, (tag) => `${CODE_TAG_PLACEHOLDER}${tag}`)
          : line;
      }

      return [
        line.slice(0, quoteLength),
        CODE_LINE_PLACEHOLDER.repeat(isCertain ? 1 : uncertainLength),
        CODE_BLANK_LINE_PLACEHOLDER.repeat(extraBlankLines),
        line.slice(quoteLength).replaceAll('\t', CODE_TAB_PLACEHOLDER),
      ].join('');
    })
    .join('\n');
};
