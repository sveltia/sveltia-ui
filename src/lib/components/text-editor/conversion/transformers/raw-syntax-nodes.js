/**
 * Text nodes with raw syntax, which hold the Markdown they were imported from and are exported
 * without escapes, and what their transformers share.
 */

import {
  $getState as getState,
  $isTextNode as isTextNode,
  $setState as setState,
  createState,
} from 'lexical';

import {
  ATX_HEADING_MARKER,
  CODE_FENCE,
  DEFINITION_LABEL,
  DELIMITER_ROW,
  LIST_MARKER,
  MARKER_END,
  SETEXT_UNDERLINE_MARKER,
  THEMATIC_BREAK_MARKER,
} from '../markdown/syntax.js';
import { PARAGRAPH_LINE_PLACEHOLDER } from '../placeholder-chars.js';
import { removeImportPlaceholders } from '../markdown/placeholders.js';
import { getNodesBeforeOnLine } from './line-nodes.js';
import { isTrustedRawSyntax, trustRawSyntax } from './trusted-raw-syntax.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Properties of a transformer that is only used for importing.
 */
export const IMPORT_ONLY = {
  /** @type {any[]} */
  dependencies: [],
  /**
   * Leave the export to `BLOCK_SYNTAX_ESCAPE`.
   * @returns {null} Nothing.
   */
  export: () => null,
  // Never used as a shortcut
  regExp: /(?!)/,
  type: /** @type {const} */ ('text-match'),
};

/**
 * Regular expression source to match the end of a line after a marker. A tab is left out of the
 * match, as Lexical splits a node at a tab, and the nodes would no longer be raw syntax. The spaces
 * are all matched or none, so the time it takes to match a long run of them stays linear.
 */
const LINE_END = String.raw` *(?! )(?=[ \t]*$)`;

/**
 * Block syntax at the start of a line, after up to 3 spaces.
 */
const BLOCK_SYNTAX = [
  // Thematic break, which comes first as it can start like a bullet list item
  `${THEMATIC_BREAK_MARKER}${LINE_END}`,
  // ATX heading, bullet list item or ordered list item, which comes before a setext heading
  // underline, as a single `-` is a list item
  `(?:${ATX_HEADING_MARKER}|${LIST_MARKER})${MARKER_END}`,
  // Setext heading underline
  `${SETEXT_UNDERLINE_MARKER}${LINE_END}`,
  // Delimiter row of a table the editor has as text, as the table element isn’t enabled. Any tab
  // before it is left out of the match
  String.raw`(?! *\t)${DELIMITER_ROW}`,
  // Blockquote, or code fence with its info string, in which no escapes can be added, up to a tab
  `>|${CODE_FENCE}[^\\t\\n]*`,
].join('|');

/**
 * Regular expression to match the Markdown syntax that the editor imports as text, but that has to
 * be exported as is: the block syntax at the start of a line, which can’t be nested in a blockquote
 * or a list item, or isn’t supported, like the `)` ordered list delimiter or a definition.
 * A definition is matched up to its label, so a paragraph that only starts like one keeps its
 * formatting. It can be in a definition list item of kramdown, like `: [a]: b`.
 */
export const RAW_SYNTAX_REGEX = new RegExp(
  `^${PARAGRAPH_LINE_PLACEHOLDER}? {0,3}(?:${BLOCK_SYNTAX}|(?:: +)*${DEFINITION_LABEL})`,
);

/**
 * Version of {@link RAW_SYNTAX_REGEX} for a format without indented code blocks, like MDX, where
 * the syntax can have any indentation. One with a tab is left out of the match, as Lexical splits a
 * node at a tab, and the nodes would no longer be raw syntax.
 */
export const INDENTED_RAW_SYNTAX_REGEX = new RegExp(
  [
    `(?:^${PARAGRAPH_LINE_PLACEHOLDER}? *(?! )|(?=\\S)(?<=^ *\\t[ \\t]*))`,
    `(?:${BLOCK_SYNTAX}|${DEFINITION_LABEL})`,
  ].join(''),
);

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
  parse: (value) => (typeof value === 'string' && isTrustedRawSyntax(value) ? value : ''),
  /**
   * Remember a value written to JSON.
   * @param {string} value Markdown.
   * @returns {string} Markdown.
   */
  unparse: (value) => {
    trustRawSyntax(value);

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
 * Get the Markdown a text node was imported from without the import placeholders, if it’s raw
 * syntax. It’s the same as the text of the node, unless the node has been edited since.
 * @param {TextNode} node Text node.
 * @returns {string | undefined} Markdown, or `undefined` if the node is not raw syntax.
 */
export const getRawSyntaxSource = (node) => {
  const markdown = getImportedRawSyntax(node);

  return markdown === undefined ? undefined : removeImportPlaceholders(markdown);
};

/**
 * Check if the given text node is at the start of a line, where block syntax is read: there’s
 * nothing before it on the line but other raw syntax, like the `>` in `> ~~~`, and whitespace.
 * Lexical imports the text after a link or a tag, for example, on its own.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isAtLineStart = (node) => {
  /**
   * Check if the given sibling is text with nothing but raw syntax and whitespace.
   * @param {LexicalNode} sibling Sibling.
   * @returns {boolean} Result.
   */
  const isBlank = (sibling) =>
    isTextNode(sibling) &&
    /^\s*$/.test(sibling.getTextContent().replace(INDENTED_RAW_SYNTAX_REGEX, ''));

  return getNodesBeforeOnLine(node, {
    /**
     * Stop at the first node that isn’t blank.
     * @param {LexicalNode} sibling Node.
     * @returns {boolean} Result.
     */
    isLast: (sibling) => !isBlank(sibling),
  }).every(isBlank);
};
