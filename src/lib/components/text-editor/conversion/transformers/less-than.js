/**
 * Escaping a `<` in text where a backslash may not be read as an escape.
 */

import {
  $isElementNode as isElementNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
} from 'lexical';
import { AUTOLINK_REGEX } from '../markdown/syntax.js';
import { getLeafNodes } from '../nodes.js';
import { getCacheKey, getOrCacheResult } from './export-cache.js';
import { getImportedRawSyntax } from './raw-syntax-nodes.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Global version of `AUTOLINK_REGEX`.
 */
const GLOBAL_AUTOLINK_REGEX = new RegExp(AUTOLINK_REGEX, 'g');

/**
 * Check if the given node is raw syntax with a tag or other HTML, or a tag in MDX. An autolink
 * doesn’t count.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const hasRawHtml = (node) =>
  isTextNode(node) &&
  /<[a-z!/?]/i.test((getImportedRawSyntax(node) ?? '').replace(GLOBAL_AUTOLINK_REGEX, ''));

/**
 * Regular expression to match text that can be part of a web address or the like, which GitHub
 * Flavored Markdown turns into a link without any other syntax.
 * @see https://github.github.com/gfm/#autolinks-extension-
 */
export const ADDRESS_REGEX = /:\/\/|www\.|(?:mailto|xmpp):/i;

/**
 * Check if a web address in the given text node, or in one before it, can run up to the given
 * offset, which is the case if there’s no whitespace in between.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node.
 * @param {number} offset Offset in the Markdown.
 * @returns {boolean} Result.
 */
const isAfterAddress = (node, markdown, offset) => {
  const block = node.getTopLevelElement();

  const hasAddress =
    !isElementNode(block) ||
    getOrCacheResult(getCacheKey('address', block.getKey()), () => {
      const leaves = getLeafNodes(block);

      return (
        // An editor component can have one as well
        leaves.some((leaf) => !isTextNode(leaf)) ||
        ADDRESS_REGEX.test(leaves.map((leaf) => leaf.getTextContent()).join(''))
      );
    });

  if (!hasAddress) {
    return false;
  }

  // A line break within a text node is exported as a character reference. A long run isn’t worth
  // looking further into
  const start = Math.max(0, offset - 2000);
  const [run] = /** @type {RegExpMatchArray} */ (markdown.slice(start, offset).match(/[\S\n\r]*$/));
  /** @type {LexicalNode} */
  let outermost = node;

  // The address can be before the link the text starts
  while (!outermost.getPreviousSibling() && outermost.getParent()?.isInline()) {
    outermost = /** @type {LexicalNode} */ (outermost.getParent());
  }

  const previous = outermost.getPreviousSibling();

  return (
    ADDRESS_REGEX.test(run) ||
    (run.length === offset - start && (start > 0 || (!!previous && !isLineBreakNode(previous))))
  );
};

/**
 * Check if the document the given node is in has raw HTML.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result, which is also `true` if the node isn’t in a document.
 */
export const isInHtmlDocument = (node) => {
  const root = node.getParents().at(-1);

  return !root || getOrCacheResult(getCacheKey('html'), () => getLeafNodes(root).some(hasRawHtml));
};

/**
 * Check if a backslash before a `<` in the given text node might not be read as an escape, which
 * would leave a tag. That’s the case after a web address, which takes in the backslash with GitHub
 * Flavored Markdown, and in an HTML block, where no Markdown is read. An HTML block can be in a
 * blockquote or a list item, and run over blank lines, so any raw HTML in the document counts.
 * @param {TextNode} node Text node.
 * @param {object} context Where the `<` is.
 * @param {string} context.markdown Markdown exported from the node.
 * @param {number} context.offset Offset of the `<` in the Markdown.
 * @param {boolean} context.hasHtml Whether the format has HTML blocks, unlike MDX.
 * @returns {boolean} Result.
 */
const isBackslashUnsafe = (node, { markdown, offset, hasHtml }) =>
  (hasHtml && isInHtmlDocument(node)) || isAfterAddress(node, markdown, offset);

/**
 * Escape a `<` in the given text node with a backslash, or with a character reference where a
 * backslash isn’t safe; see {@link isBackslashUnsafe}.
 * @param {TextNode} node Text node.
 * @param {object} context Where the `<` is.
 * @param {string} context.markdown Markdown exported from the node.
 * @param {number} context.offset Offset of the `<` in the Markdown.
 * @param {boolean} context.hasHtml Whether the format has HTML blocks, unlike MDX.
 * @returns {string} Escaped `<`.
 */
export const escapeLessThan = (node, context) =>
  isBackslashUnsafe(node, context) ? '&#60;' : '\\<';

/**
 * Regular expression to match what makes a tag of the `<` before it in kramdown only. The name can
 * start with any letter, an underscore or a colon.
 */
const KRAMDOWN_TAG_NAME_REGEX = /^[\p{L}_:]/u;

/**
 * Escape each `<` that starts a tag in kramdown but not in CommonMark, like `<名前>`. Everything
 * after such a tag is raw HTML, where a backslash or a backtick does nothing.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Escaped Markdown.
 */
export const escapeKramdownTags = (node, markdown) => {
  const next = node.getNextSibling();
  // The marker of italic text can start a name as well
  const marker = isTextNode(next) && next.hasFormat('italic') && !node.hasFormat('italic');
  const nextText = isTextNode(next) ? next.getTextContent() : '';

  return markdown.replace(/\\[^]|<(?=([^][^]?)?)/g, (match, following, offset) =>
    match === '<' && KRAMDOWN_TAG_NAME_REGEX.test(following ?? (marker ? '_' : nextText))
      ? escapeLessThan(node, { markdown, offset, hasHtml: true })
      : match,
  );
};
