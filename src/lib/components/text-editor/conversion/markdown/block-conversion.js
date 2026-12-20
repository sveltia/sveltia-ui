/**
 * Convert the block syntax Lexical doesn’t support, like tilde fences and setext headings, to the
 * one it does, and keep blank blockquote lines.
 */

import { INFO_BACKTICK } from '../placeholder-chars.js';
import { ATX_HEADING_REGEX, isParagraphLine, SETEXT_UNDERLINE_REGEX } from './block-structure.js';
import {
  findCodeBlocks,
  mapLinesOutsideCodeBlocks,
  mapOutsideCodeBlocks,
  parseOpeningFence,
} from './code-blocks.js';
import { isSyntaxLine } from './custom-syntax/mask.js';
import { DEFINITION_DESTINATION, DEFINITION_LABEL } from './syntax.js';

/**
 * @import { OpeningFence } from './code-blocks.js';
 */

/**
 * Convert the fenced code blocks using tildes, like `~~~`, to ones using backticks, because Lexical
 * only supports the latter. The new fence is made longer than any backtick fence in the code, so
 * the code block isn’t closed early. Backticks can’t be used in the info string of a backtick
 * fence, so those after the language are replaced with a placeholder, which the code block
 * transformer turns back into backticks, exporting a tilde fence again; see `CODE`. Other backticks
 * are removed.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 */
export const convertTildeFences = (value) => {
  if (!/^[ \t]*~{3,}/m.test(value)) {
    return value;
  }

  const lines = value.split('\n');

  findCodeBlocks(lines)
    // A code block in a list item, like `- ~~~`, is left as is, as it’s imported as the text of
    // the item; see `CODE`
    .filter(({ start, fence }) => fence.startsWith('~') && /^[ \t]*~/.test(lines[start]))
    .forEach(({ start, end, closed }) => {
      const codeLines = lines.slice(start + 1, closed ? end : end + 1);

      const longestFence = Math.max(
        2,
        ...codeLines.map(
          (line) => /** @type {RegExpMatchArray} */ (line.match(/^[ \t]*(`*)/))[1].length,
        ),
      );

      const backticks = '`'.repeat(longestFence + 1);

      const { indent, info, language } = /** @type {OpeningFence} */ (
        parseOpeningFence(lines[start])
      );

      // Unlike that of a tilde fence, the info string of a backtick fence can’t contain a backtick.
      // The language can’t contain one either, so only the metadata after it is replaced
      lines[start] = `${indent}${backticks}${info.replaceAll('`', language ? INFO_BACKTICK : '')}`;

      if (closed) {
        lines[end] = lines[end].replace(/^([ \t]*)~+[ \t]*$/, `$1${backticks}`);
      }
    });

  return lines.join('\n');
};

/**
 * Turn the code blocks with a backtick in the info string back into ones using tildes, as they were
 * before {@link convertTildeFences}, in the lines given to an editor component. The component would
 * save the placeholder for the backtick otherwise.
 * @param {string[]} lines Lines without syntax replaced.
 * @returns {string[]} Processed lines.
 */
export const restoreTildeFences = (lines) => {
  if (!lines.some((line) => line.includes(INFO_BACKTICK))) {
    return lines;
  }

  const result = [...lines];

  findCodeBlocks(lines)
    .filter(({ start }) => lines[start].includes(INFO_BACKTICK))
    .forEach(({ start, end, closed }) => {
      // The fence can be shorter than before, but has to be longer than any tilde fence in the code
      const lengths = lines
        .slice(start + 1, end + 1)
        .map((line) => /** @type {RegExpMatchArray} */ (line.match(/^[ \t]*(~*)/))[1].length);

      const fence = '~'.repeat(lengths.reduce((max, length) => Math.max(max, length), 2) + 1);

      result[start] = lines[start].replace(/`+/, fence);

      if (closed) {
        result[end] = lines[end].replace(/`+/, fence);
      }
    });

  return result.map((line) => line.replaceAll(INFO_BACKTICK, '`'));
};

/**
 * Regular expression to match a paragraph that starts with a link reference definition or a
 * footnote definition: the label and the destination are followed by a title or the end of a line.
 * @see https://spec.commonmark.org/0.31.2/#link-reference-definitions
 */
const DEFINITION_START_REGEX = new RegExp(
  String.raw`^ {0,3}${DEFINITION_LABEL}\s*${DEFINITION_DESTINATION}(?:[ \t]*(?:\n|$)|\s+["'(])`,
);

/**
 * Multiline version of `SETEXT_UNDERLINE_REGEX`, which matches at the start of any line.
 */
const SETEXT_UNDERLINE_MULTILINE_REGEX = new RegExp(SETEXT_UNDERLINE_REGEX.source, 'm');

/**
 * Convert setext headings, underlined with `===` or `---`, to ATX headings, like `# Heading`,
 * because Lexical only supports the latter. Without it, the underline is imported as text or a
 * horizontal rule. Fenced code blocks are left untouched. To avoid misreading a horizontal rule,
 * only a paragraph that follows a blank line, an ATX heading, a line of syntax or the start of
 * the document is converted; for example, the second `---` of a block like front matter, which
 * starts with a horizontal rule, is left as is. So is one that starts with a link reference
 * definition, which isn’t part of the heading, if there’s any.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 */
export const convertSetextHeadings = (value) => {
  if (!SETEXT_UNDERLINE_MULTILINE_REGEX.test(value)) {
    return value;
  }

  return mapOutsideCodeBlocks(value, (part) => {
    /** @type {string[]} */
    const lines = [];
    // Index of the first of the paragraph lines at the end of `lines`, tracked as the lines are
    // added rather than found by walking back, which would take quadratic time on a long paragraph
    let start = 0;

    part.split('\n').forEach((line) => {
      const previous = lines[start - 1];

      if (
        !SETEXT_UNDERLINE_REGEX.test(line) ||
        start === lines.length ||
        DEFINITION_START_REGEX.test(lines.slice(start).join('\n')) ||
        (previous !== undefined &&
          previous.trim() &&
          !ATX_HEADING_REGEX.test(previous) &&
          !isSyntaxLine(previous))
      ) {
        lines.push(line);

        // A line of syntax is a block on its own, which ends the paragraph before it, if any
        if (!isParagraphLine(line) || isSyntaxLine(line)) {
          start = lines.length;
        }

        return;
      }

      const text = lines
        .splice(start)
        .map((paragraphLine) => paragraphLine.trim())
        .join(' ');

      lines.push(`${line.trimStart().startsWith('=') ? '#' : '##'} ${text}`);
      start = lines.length;
    });

    return lines.join('\n');
  });
};

/**
 * Add a trailing space to a blank blockquote line (`>`) so Lexical treats it as a blank line within
 * the blockquote. Without the space, the line does not match Lexical's `/^>\s/` quote pattern and
 * is imported as literal `>` text, which is then exported as `> >`, an empty nested blockquote.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 * @see https://github.com/sveltia/sveltia-cms/issues/995
 */
export const padBlankBlockquoteLines = (value) => {
  if (!/^>$/m.test(value)) {
    return value;
  }

  return mapLinesOutsideCodeBlocks(value, (line) => (line === '>' ? '> ' : line));
};

/**
 * Remove the trailing space Lexical outputs for a blank blockquote line (`> `) so the line
 * round-trips as `>`, the canonical form.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 * @see https://github.com/sveltia/sveltia-cms/issues/995
 */
export const trimBlankBlockquoteLines = (value) => {
  if (!/^> $/m.test(value)) {
    return value;
  }

  return mapLinesOutsideCodeBlocks(value, (line) => (line === '> ' ? '>' : line));
};
