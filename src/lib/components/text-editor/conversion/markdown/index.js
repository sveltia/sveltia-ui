/**
 * Markdown processing of the rich text editor: the Markdown is prepared before it’s imported, so
 * Lexical reads it as CommonMark does, and the placeholders added for that are removed afterwards.
 */

import {
  convertSetextHeadings,
  convertTildeFences,
  padBlankBlockquoteLines,
  padBlockquoteMarkers,
  padEmptyTableRows,
} from './block-conversion.js';
import { withLineCache } from './code-blocks.js';
import { markDefinitionLines } from './definition-lines.js';
import { splitMultilineFormatting } from './formatting.js';
import { hideTagsInCodeSpans } from './hidden-tags.js';
import { indentListContent } from './list-indents.js';
import { joinMultilineLinks } from './multiline-links.js';
import { addImportPlaceholders, HIDDEN_CHAR_PLACEHOLDER_REGEX } from './placeholders.js';
import {
  CODE_LINE_PLACEHOLDER,
  CODE_TAB_PLACEHOLDER,
  CODE_TAG_PLACEHOLDER,
  LINE_BREAK_PLACEHOLDER,
  PARAGRAPH_LINE_PLACEHOLDER,
} from '../placeholder-chars.js';

export {
  restoreTildeFences,
  separateQuotes,
  trimBlankBlockquoteLines,
} from './block-conversion.js';
export { joinEmptyItems } from './empty-items.js';
export { markEscapedReferences } from './escaped-references.js';
export { hideTagsInLinks } from './hidden-tags.js';
export { markEscapedLiquid } from './liquid-escapes.js';
export { markIndentedCode } from './indented-code.js';
export { removeImportPlaceholders } from './placeholders.js';

/**
 * Convert the block syntax Lexical doesn’t support to the one it does, if the element is enabled:
 * tilde code fences to backtick ones, and setext headings to ATX ones. Otherwise the syntax is kept
 * as text, as written.
 * @param {string} value Markdown.
 * @param {object} features Enabled features.
 * @param {boolean} features.hasCodeBlocks Whether code blocks are supported.
 * @param {boolean} features.hasHeadings Whether headings are supported.
 * @returns {string} Converted Markdown.
 */
export const convertBlockSyntax = (value, { hasCodeBlocks, hasHeadings }) =>
  withLineCache(() => {
    const fencedValue = hasCodeBlocks ? convertTildeFences(value) : value;

    return hasHeadings ? convertSetextHeadings(fencedValue) : fencedValue;
  });

/**
 * Get the Markdown Lexical reads as CommonMark does, from Markdown converted with
 * {@link convertBlockSyntax}. What’s in a list is indented as it’s exported first; see
 * `indentListContent()`. The lines of an image or a link over lines are then joined; see
 * `joinMultilineLinks()`. Then formatting that spans line breaks is split into one per line, as
 * Lexical reads Markdown line by line, so the placeholders that follow are added to the final
 * lines: they mark the backslashes, the tabs in code spans and raw HTML. Blank blockquote lines
 * are then padded, so they are not imported as literal `>` text. The placeholders are removed from
 * the imported text with `removeImportPlaceholders()`.
 * @param {string} value Markdown.
 * @returns {{ markdown: string, hasPlaceholders: boolean, joinedLines: string[] }} Markdown to
 * import, whether any placeholder has been added, and the lines that have been joined, as they
 * were, at the index of each joined line.
 */
export const toLexicalMarkdown = (value) =>
  withLineCache(() => {
    const { markdown: joinedValue, joinedLines } = joinMultilineLinks(indentListContent(value));
    const splitValue = hideTagsInCodeSpans(splitMultilineFormatting(joinedValue));
    const markedValue = addImportPlaceholders(markDefinitionLines(splitValue));

    return {
      markdown: padEmptyTableRows(padBlankBlockquoteLines(padBlockquoteMarkers(markedValue))),
      hasPlaceholders:
        markedValue !== splitValue ||
        markedValue.includes(LINE_BREAK_PLACEHOLDER) ||
        markedValue.includes(CODE_LINE_PLACEHOLDER) ||
        markedValue.includes(CODE_TAB_PLACEHOLDER) ||
        markedValue.includes(CODE_TAG_PLACEHOLDER) ||
        markedValue.includes(PARAGRAPH_LINE_PLACEHOLDER) ||
        HIDDEN_CHAR_PLACEHOLDER_REGEX.test(markedValue),
      joinedLines,
    };
  });
