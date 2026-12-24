import { ABBREVIATION_PLACEHOLDER } from '../markdown/block-structure.js';
import { MASKED_SYNTAX_REGEX } from '../markdown/custom-syntax/mask.js';
import {
  AUTOLINK_REGEX,
  CODE_SPAN_SOURCE,
  FOOTNOTE_REFERENCE_REGEX,
  INLINE_HTML_REGEX,
  NAMED_CHARACTER_REFERENCE_REGEX,
  UNESCAPED_LOOKBEHIND,
} from '../markdown/syntax.js';
import { HTML_BLOCK_PLACEHOLDER, PLACEHOLDER_REFERENCE } from '../placeholder-chars.js';
import {
  getAbbreviationMarkdown,
  isAbbreviationSyntax,
  isFormerAbbreviation,
} from './abbreviation.js';
import { isBrokenLiquidLink } from './liquid-link.js';
import {
  getImportedRawSyntax,
  IMPORT_ONLY,
  isAtLineStart,
  markRawSyntax,
  RAW_SYNTAX_REGEX,
} from './raw-syntax-nodes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { TextNode } from 'lexical';
 */

/**
 * Get the Markdown of a text node imported from raw syntax.
 * @param {TextNode} node Text node.
 * @returns {string | undefined} The Markdown the node was imported from, or its current text if it
 * has been edited since. `undefined` if the node is not raw syntax, or no longer.
 */
export const getRawSyntax = (node) => {
  const markdown = getImportedRawSyntax(node);

  if (!markdown || isFormerAbbreviation(node, markdown) || isBrokenLiquidLink(node, markdown)) {
    return undefined;
  }

  if (isAbbreviationSyntax(markdown)) {
    return getAbbreviationMarkdown(node, markdown);
  }

  // Raw syntax has no escapes, so the text is the Markdown, even if it has been edited since
  return node.getTextContent();
};

/**
 * Import-only transformer that marks the text imported from the Markdown syntax the editor doesn’t
 * support, like a list in a blockquote, so it’s exported as is, while the same text typed by the
 * user, pasted as text, or imported from escaped Markdown, like `\- a`, is escaped; see
 * `BLOCK_SYNTAX_ESCAPE`. Without it, the syntax from the Markdown would be escaped, changing the
 * meaning of the Markdown.
 * @type {TextMatchTransformer}
 */
export const RAW_SYNTAX = {
  ...IMPORT_ONLY,
  importRegExp: RAW_SYNTAX_REGEX,
  /**
   * Mark the text node as raw syntax. The node is left out of the other transformers, as nothing
   * in the syntax is converted.
   * @param {TextNode} node Text node with the matched text.
   */
  replace: (node) => {
    if (isAtLineStart(node)) {
      markRawSyntax(node);
    }
  },
};

/**
 * Import-only transformer that marks a code span as raw syntax if inline code isn’t enabled. A tag
 * in it would otherwise be taken for raw HTML, which it would become, as the backticks are escaped.
 * @type {TextMatchTransformer}
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
export const RAW_CODE_SPAN = {
  ...IMPORT_ONLY,
  importRegExp: new RegExp(CODE_SPAN_SOURCE),
  replace: markRawSyntax,
};

/**
 * Regular expression to match raw HTML: a line of an HTML block, or a link reference definition,
 * after the placeholder that marks it, inline HTML, like a tag, an autolink or a footnote
 * reference, which would otherwise be escaped on export as text that only looks like one. So is a
 * reference to a placeholder character, which Lexical would otherwise decode, and the import then
 * take for its own. An abbreviation definition has a placeholder as well. The placeholder is left
 * out of the match, so an editor component that matches the line after it, which comes first, still
 * takes precedence; see `removePlaceholdersFromMatch()` in `editor-components.js`. It’s included
 * if the line starts with a formatting marker, though: Lexical prefers formatting to a text match
 * that covers the same text, so a line like `*foo*` would otherwise be imported as italic. A
 * component pattern doesn’t start with one.
 */
const RAW_HTML_REGEX = new RegExp(
  [
    `${ABBREVIATION_PLACEHOLDER}(?:(?!${MASKED_SYNTAX_REGEX.source}).)+`,
    `^${HTML_BLOCK_PLACEHOLDER}(?=[*_~=]).+`,
    `(?<=^${HTML_BLOCK_PLACEHOLDER}).+`,
    INLINE_HTML_REGEX.source,
    AUTOLINK_REGEX.source,
    // Along with a link destination, which makes it a link unless the footnote is defined
    String.raw`${FOOTNOTE_REFERENCE_REGEX.source}(?:\([^\s()<>]*(?:[ \t]+"[^"\n]*")?\))?`,
    NAMED_CHARACTER_REFERENCE_REGEX.source,
    `(?=&)${UNESCAPED_LOOKBEHIND}${PLACEHOLDER_REFERENCE}`,
  ].join('|'),
);

/**
 * Import-only transformer that marks raw HTML, so it’s exported as is. Neither the Markdown syntax
 * nor the escapes are read in raw HTML, so an escape added to it on export, like `\_` in an
 * attribute value or `\*` in the text of an HTML block, would show up as a backslash. Lexical
 * removes the escapes from the text it has imported, so the text is restored with
 * `getImportedRawSyntax()` once the import is done.
 * @type {TextMatchTransformer}
 * @see https://spec.commonmark.org/0.31.2/#raw-html
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 * @see https://github.com/sveltia/sveltia-cms/issues/1105
 * @see https://github.com/sveltia/sveltia-cms/issues/1106
 */
export const RAW_HTML = {
  ...IMPORT_ONLY,
  importRegExp: RAW_HTML_REGEX,
  replace: markRawSyntax,
};
