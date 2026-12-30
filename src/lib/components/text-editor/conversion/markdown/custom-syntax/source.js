/**
 * Changing the source of a piece of syntax so it can be exported where it is now.
 */

import { getLineIndents } from '../line-indents.js';
import { PARAGRAPH_INTERRUPTER } from '../syntax.js';

/**
 * Join the lines of the source of syntax. Line breaks don’t matter in the syntax, apart from
 * those in a template literal, which are kept, and one that ends a line comment. A source with such
 * a comment, or with nested template literals, is left as is.
 * @param {string} source Source.
 * @returns {string} Source.
 */
export const joinSourceLines = (source) =>
  // The slashes in a URL don’t start a comment
  /(?<!:)\/\/|\$\{[^}]*`/.test(source)
    ? source
    : source.replace(
        /(`(?:[^\\`]|\\[^])*`)|\s*\n\s*/g,
        (_match, /** @type {string | undefined} */ template) => template ?? ' ',
      );

/**
 * Regular expression to match a line that starts a block, even within a paragraph, in the source of
 * a piece of syntax: a tag, an expression, a list item, a heading or a code fence.
 */
const SOURCE_BLOCK_REGEX = new RegExp(`\\n[ \\t]*(?:[<{]|${PARAGRAPH_INTERRUPTER})`);

/**
 * Check if the given source hidden along with the syntax is a fenced code block; see
 * `maskSyntax()`.
 * @param {string} source Source.
 * @returns {boolean} Result.
 */
export const isCodeBlockSource = (source) => /^(?:`{3}|~{3})/.test(source);

/**
 * Remove the indentation of the list item a code block was in from its source. The closing fence
 * has the same indentation as the opening one, which isn’t part of the source. A source without a
 * closing fence is left as is.
 * @param {string} source Source of a code block.
 * @returns {string} Source.
 */
export const removeCodeIndent = (source) => {
  const [indent] = source.match(/(?<=\n)[ \t]*(?=(?:`{3,}|~{3,})[ \t]*$)/) ?? [''];

  return source.replace(new RegExp(`\\n[ \\t]{0,${indent.length}}`, 'g'), '\n');
};

/**
 * Check if the given source, including that of a code block, can be put on a single line.
 * @param {string} source Source.
 * @returns {boolean} Result.
 */
export const isSingleLineSource = (source) =>
  !isCodeBlockSource(source) && !joinSourceLines(source).includes('\n');

/**
 * Fit the source of syntax over several lines in the block it’s exported in, as the user can
 * change the block, and type text next to the syntax. The lines are joined in a heading, which can
 * only have one, and next to text if any of them would start a block of its own. In a list item,
 * they’re indented to be part of it, if they aren’t yet. A code block goes on lines of its own.
 * @param {string} source Source.
 * @param {object} context Where the syntax is.
 * @param {boolean} context.isInHeading Whether the syntax is in a heading.
 * @param {number} context.listColumn Column the content of the list item starts at, or `0`.
 * @param {number} [context.lineIndent] Column the syntax starts at, if it’s on its own line after
 * the first one of a list item.
 * @param {boolean} context.hasTextBefore Whether there is text before the syntax on the line.
 * @param {boolean} context.hasTextAfter Whether there is text after the syntax on the line.
 * @param {boolean} context.hasSyntaxBefore Whether there is other syntax before it.
 * @param {boolean} context.hasSyntaxAfter Whether there is other syntax after it.
 * @param {boolean} [context.isInParagraph] Whether the line is a paragraph even without any text.
 * @returns {string} Source.
 */
export const fitSyntaxSource = (
  source,
  {
    isInHeading,
    listColumn,
    lineIndent = listColumn,
    hasTextBefore,
    hasTextAfter,
    hasSyntaxBefore,
    hasSyntaxAfter,
    isInParagraph = false,
  },
) => {
  const isCode = isCodeBlockSource(source);

  if (
    isInHeading ||
    (!isCode &&
      (hasTextBefore || hasTextAfter || isInParagraph) &&
      SOURCE_BLOCK_REGEX.test(source)) ||
    // A `>` that ends a tag starts a blockquote in a paragraph, but not if the tag starts it
    (!isCode && (hasTextBefore || isInParagraph) && /\n[ \t]*>/.test(source))
  ) {
    return joinSourceLines(source);
  }

  const [firstLine, ...lines] = source.split('\n');

  const indents = getLineIndents(lines)
    .filter((_line, index) => lines[index].trim())
    .map((line) => line.indent);

  // Code can have nothing but blank lines
  const indent = indents.length ? Math.min(...indents) : listColumn;
  const padding = ' '.repeat(Math.max(listColumn - indent, 0));

  const result = [firstLine, ...lines.map((line) => (line.trim() ? padding + line : line))].join(
    '\n',
  );

  if (!isCode) {
    return result;
  }

  const lineBreak = `\n${' '.repeat(Math.max(listColumn, indent))}`;

  return [
    // The opening fence moves along with the code
    hasTextBefore || hasSyntaxBefore ? lineBreak : ' '.repeat(Math.max(listColumn - lineIndent, 0)),
    result,
    hasTextAfter || hasSyntaxAfter ? lineBreak : '',
  ].join('');
};
