/**
 * Escaping text in MDX: braces, a `<` that isn’t followed by whitespace, and the `import` and
 * `export` that start a block.
 */

import { $isTextNode as isTextNode } from 'lexical';

import { escapeLessThan } from '../../conversion/transformers/less-than.js';
import { isAtStatementStart } from '../../conversion/transformers/syntax-escape.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Escape the characters in text that start other syntax in MDX: a brace, which would be an
 * expression, and a `<`, which is only text before whitespace, while anything else, like `<3` or
 * `<=`, is an error. So is one at the end of the document or a table cell, even after whitespace.
 * Only a space, a tab or a line break counts: a tag can go on after a no-break space, for example.
 * Real MDX syntax is raw syntax, which isn’t escaped; see `SyntaxNode`. A `<` can be escaped with a
 * character reference; see `escapeLessThan()`.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node with its format, in which every
 * backslash starts an escape.
 * @returns {string} Escaped Markdown.
 * @see https://mdxjs.com/docs/troubleshooting-mdx/
 */
const escapeMdxSyntax = (node, markdown) =>
  markdown.replace(/\\[^]|[{}]|<(?![ \t\n\r]+[^\s|])/g, (match, offset, string) => {
    if (match.length > 1) {
      return match;
    }

    return match === '<'
      ? escapeLessThan(node, { markdown: string, offset, hasHtml: false })
      : `\\${match}`;
  });

/**
 * Regular expression to match text that could start a statement in MDX: the word that starts one,
 * or the start of the word at the end of a node, as the rest can be in the next one. MDX leaves out
 * a byte order mark at the start of the document.
 */
const ESM_KEYWORD_START_REGEX =
  /^\uFEFF?(?:(?:import|export)(?: |$)|(?:i(?:m(?:p(?:or?)?)?)?|e(?:x(?:p(?:or?)?)?)?)$)/;

/**
 * Check if the text from the given node on starts with the word that starts a statement in MDX.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const startsWithEsmKeyword = (node) => {
  let text = '';
  /** @type {LexicalNode | null} */
  let current = node;

  while (isTextNode(current) && text.length < 8) {
    text += current.getTextContent();
    current = current.getNextSibling();
  }

  return /^\uFEFF?(?:import|export)(?: |$)/.test(text);
};

/**
 * Escape the `import` or `export` at the start of a block, which MDX reads as JavaScript. A letter
 * can’t be escaped with a backslash, so the first one is replaced with a character reference.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node with its format.
 * @returns {string} Escaped Markdown.
 */
const escapeEsmKeyword = (node, markdown) =>
  /^\uFEFF?[ie]/.test(markdown) && startsWithEsmKeyword(node) && isAtStatementStart(node)
    ? markdown.replace(/[ie]/, (letter) => `&#${letter.charCodeAt(0)};`)
    : markdown;

/**
 * Escape the text of the given node for MDX; see {@link escapeMdxSyntax} and
 * {@link escapeEsmKeyword}.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node with its format.
 * @returns {string} Escaped Markdown.
 */
export const escapeMdxText = (node, markdown) =>
  escapeEsmKeyword(node, escapeMdxSyntax(node, markdown));

/**
 * Check if the given text has anything to be escaped in MDX. A `<` is always checked.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
export const needsMdxEscape = (text) => /[{}]/.test(text) || ESM_KEYWORD_START_REGEX.test(text);
