import {
  $getState as getState,
  $isTextNode as isTextNode,
  $setState as setState,
  createState,
} from 'lexical';

import {
  ATX_HEADING_MARKER,
  AUTOLINK_REGEX,
  CODE_FENCE,
  DELIMITER_ROW,
  DEFINITION_LABEL,
  FOOTNOTE_REFERENCE_REGEX,
  INLINE_HTML_REGEX,
  LIST_MARKER,
  MARKER_END,
  NAMED_CHARACTER_REFERENCE_REGEX,
  SETEXT_UNDERLINE,
  THEMATIC_BREAK,
  UNESCAPED_LOOKBEHIND,
} from '../markdown/syntax.js';
import { HTML_BLOCK_PLACEHOLDER, PLACEHOLDER_REFERENCE } from '../placeholder-chars.js';
import { getNodesBeforeOnLine } from './line-nodes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Block syntax at the start of a line, after up to 3 spaces.
 */
const BLOCK_SYNTAX = [
  // Thematic break, which comes first as it can start like a bullet list item
  THEMATIC_BREAK,
  // ATX heading, bullet list item or ordered list item, which comes before a setext heading
  // underline, as a single `-` is a list item
  `(?:${ATX_HEADING_MARKER}|${LIST_MARKER})${MARKER_END}`,
  // Setext heading underline
  SETEXT_UNDERLINE,
  // Delimiter row of a table the editor has as text, as the table element isn’t enabled
  DELIMITER_ROW,
  // Blockquote, or code fence with its info string, in which no escapes can be added
  `>|${CODE_FENCE}.*`,
].join('|');

/**
 * Regular expression to match the Markdown syntax that the editor imports as text, but that has to
 * be exported as is: the block syntax at the start of a line, which can’t be nested in a blockquote
 * or a list item, or isn’t supported, like the `)` ordered list delimiter or a definition.
 * A definition is matched up to its label, so a paragraph that only starts like one keeps its
 * formatting.
 */
const RAW_SYNTAX_REGEX = new RegExp(`^ {0,3}(?:${BLOCK_SYNTAX}|${DEFINITION_LABEL})`);
/**
 * Raw syntax the editors of the page have written to JSON, such as to the clipboard. JSON can come
 * from anywhere, and raw syntax is saved without escaping, so no other is taken from it.
 * @type {Set<string>}
 */
const serializedRawSyntax = new Set();

/**
 * State of a text node imported from the {@link RAW_SYNTAX_REGEX raw syntax}, holding the Markdown
 * it was imported from.
 */
export const rawSyntaxState = createState('suiRawSyntax', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {string} Markdown, or an empty string if the node is not raw syntax, or no editor of
   * the page has written it.
   */
  parse: (value) => (typeof value === 'string' && serializedRawSyntax.has(value) ? value : ''),
  /**
   * Remember a value written to JSON.
   * @param {string} value Markdown.
   * @returns {string} Markdown.
   */
  unparse: (value) => {
    serializedRawSyntax.add(value);

    return value;
  },
});

/**
 * Mark a text node as raw syntax, with its text as the Markdown. Lexical decodes the character
 * references in the text, and would split the node at a tab, so a reference to one is replaced with
 * a space until the text is restored from the Markdown; see `removePlaceholders()`.
 * @param {TextNode} node Text node.
 */
export const markRawSyntax = (node) => {
  const markdown = node.getTextContent();
  const text = markdown.replace(/&#(?:0*9|[xX]0*9);/g, ' ');

  setState(node, rawSyntaxState, markdown);

  if (text !== markdown) {
    node.setTextContent(text);
  }
};

/**
 * Mark a text node as raw syntax that can’t be typed into. Text typed next to it goes into a node
 * of its own, which is escaped, instead of becoming part of the raw syntax.
 * @param {TextNode} node Text node.
 */
export const markRawToken = (node) => {
  markRawSyntax(node);
  node.setMode('token');
};

/**
 * Get the Markdown a text node was imported from, if it’s raw syntax.
 * @param {TextNode} node Text node.
 * @returns {string | undefined} Markdown, or `undefined` if the node is not raw syntax.
 */
export const getImportedRawSyntax = (node) => getState(node, rawSyntaxState) || undefined;

/**
 * Get the Markdown of a text node imported from raw syntax.
 * @param {TextNode} node Text node.
 * @returns {string | undefined} The Markdown the node was imported from, or its current text if it
 * has been edited since. `undefined` if the node is not raw syntax.
 */
export const getRawSyntax = (node) => {
  const markdown = getState(node, rawSyntaxState);

  if (!markdown) {
    return undefined;
  }

  // Raw syntax has no escapes, so the text is the Markdown, even if it has been edited since
  return node.getTextContent();
};

/**
 * Check if the given text node is at the start of a line, where block syntax is read: there’s
 * nothing before it on the line but other raw syntax, like the `>` in `> ~~~`, and whitespace.
 * Lexical imports the text after a link or a tag, for example, on its own.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isAtLineStart = (node) => {
  /**
   * Check if the given sibling is text with nothing but raw syntax and whitespace.
   * @param {LexicalNode} sibling Sibling.
   * @returns {boolean} Result.
   */
  const isBlank = (sibling) =>
    isTextNode(sibling) && /^\s*$/.test(sibling.getTextContent().replace(RAW_SYNTAX_REGEX, ''));

  return getNodesBeforeOnLine(node, (sibling) => !isBlank(sibling)).every(isBlank);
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
  dependencies: [],
  /**
   * Leave the export to `BLOCK_SYNTAX_ESCAPE`.
   * @returns {null} Nothing.
   */
  export: () => null,
  importRegExp: RAW_SYNTAX_REGEX,
  // Never used as a shortcut
  regExp: /(?!)/,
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
  type: 'text-match',
};

/**
 * Import-only transformer that marks a code span as raw syntax if inline code isn’t enabled. A tag
 * in it would otherwise be taken for raw HTML, which it would become, as the backticks are escaped.
 * @type {TextMatchTransformer}
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
export const RAW_CODE_SPAN = {
  ...RAW_SYNTAX,
  importRegExp: new RegExp(
    `(?=\`)${UNESCAPED_LOOKBEHIND}(?<!${UNESCAPED_LOOKBEHIND}\`)(\`+)(?!\`)[^]*?(?<!\`)\\1(?!\`)`,
  ),
  replace: markRawSyntax,
};

/**
 * Regular expression to match raw HTML: a line of an HTML block, or a link reference definition,
 * after the placeholder that marks it, inline HTML, like a tag, an autolink or a footnote
 * reference, which would otherwise be escaped on export as text that only looks like one. So is a
 * reference to a placeholder character, which Lexical would otherwise decode, and the import then
 * take for its own. The placeholder is left out of the match, so an editor component that matches
 * the line after it, which comes first, still takes precedence; see `removePlaceholdersFromMatch()`
 * in `editor-components.js`. It’s included if the line starts with a formatting marker, though:
 * Lexical prefers formatting to a text match that covers the same text, so a line like `*foo*`
 * would otherwise be imported as italic. A component pattern doesn’t start with one.
 */
const RAW_HTML_REGEX = new RegExp(
  [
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
  dependencies: [],
  /**
   * Leave the export to `BLOCK_SYNTAX_ESCAPE`.
   * @returns {null} Nothing.
   */
  export: () => null,
  importRegExp: RAW_HTML_REGEX,
  // Never used as a shortcut
  regExp: /(?!)/,
  replace: markRawSyntax,
  type: 'text-match',
};
