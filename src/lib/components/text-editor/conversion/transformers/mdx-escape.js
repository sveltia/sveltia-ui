/**
 * Escaping text in MDX, and fitting the MDX syntax in the block it’s exported in.
 */

import {
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $isRootNode as isRootNode,
  $isTextNode as isTextNode,
} from 'lexical';
import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';

import { getLineIndents } from '../markdown/line-indents.js';
import { fitMdxSource, isCodeBlockSource, removeCodeIndent } from '../markdown/mdx/source.js';
import { removeImportPlaceholders } from '../markdown/placeholders.js';
import { LIST_MARKER, MARKER_END } from '../markdown/syntax.js';
import { BLOCK_SYNTAX_ESCAPE, createSyntaxEscape, escapeBlockSyntax } from './block-escape.js';
import { hasMdxTransformer, MdxNode } from './mdx.js';
import { getImportedRawSyntax, getRawSyntax } from './raw-syntax.js';

/**
 * @import { TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * Escape the characters in text that start other syntax in MDX: a brace, which would be an
 * expression, and a `<`, which is only text before whitespace, while anything else, like `<3` or
 * `<=`, is an error. So is one at the end of the document or a table cell, even after whitespace.
 * Real MDX syntax is raw syntax, which isn’t escaped; see `MdxNode`. A web address right before a
 * `<` is escaped as well: with GitHub Flavored Markdown, it would become a link that takes in the
 * backslash.
 * @param {string} markdown Markdown exported from a text node with its format, in which every
 * backslash starts an escape.
 * @returns {string} Escaped Markdown.
 * @see https://mdxjs.com/docs/troubleshooting-mdx/
 */
const escapeMdxSyntax = (markdown) =>
  markdown
    .replace(/\\[^]|[{}]|<(?!\s+[^\s|])/g, (match) => (match.length > 1 ? match : `\\${match}`))
    .replace(/\b(?:https?(?=:\/\/)|www(?=\.))(?=[^\s<]*\\<)/gi, '$&\\');

/**
 * Regular expression to match the word that starts a statement in MDX; see `escapeEsmKeyword()`.
 */
const ESM_KEYWORD_REGEX = /^(?:import|export)(?= )/;

/**
 * Escape the `import` or `export` at the start of a block, which MDX reads as JavaScript. A letter
 * can’t be escaped with a backslash, so the first one is replaced with a character reference.
 * @param {string} markdown Markdown exported from a text node at the start of a block.
 * @returns {string} Escaped Markdown.
 */
const escapeEsmKeyword = (markdown) =>
  markdown.replace(
    ESM_KEYWORD_REGEX,
    (keyword) => `&#${keyword.charCodeAt(0)};${keyword.slice(1)}`,
  );

/**
 * Check if the given text node is at the start of a block where MDX reads a statement: the start of
 * a paragraph outside any container, like a table cell, or of the line after an empty one or MDX
 * syntax like a tag, which is a block of its own. So is a line in a list item, as it’s exported
 * without indentation.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isAtEsmStart = (node) => {
  const parent = node.getParent();
  const previous = node.getPreviousSibling();

  if (isListItemNode(parent)) {
    return isLineBreakNode(previous);
  }

  if (!isParagraphNode(parent) || !isRootNode(parent.getParent())) {
    return false;
  }

  if (!isLineBreakNode(previous)) {
    return !previous;
  }

  const lastNode = previous.getPreviousSibling();

  return lastNode instanceof MdxNode || !lastNode?.getTextContent().trim();
};

/**
 * Escape the text of the given node for MDX; see {@link escapeMdxSyntax} and
 * {@link escapeEsmKeyword}.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node with its format.
 * @returns {string} Escaped Markdown.
 */
const escapeMdxText = (node, markdown) => {
  const escapedMarkdown = escapeMdxSyntax(markdown);

  return isAtEsmStart(node) ? escapeEsmKeyword(escapedMarkdown) : escapedMarkdown;
};

/**
 * Regular expression to match the marker of a blockquote or a list item at the start of a line.
 */
const CONTAINER_MARKER_REGEX = new RegExp(`^\\s*(?:>|${LIST_MARKER}${MARKER_END})`);

/**
 * Get what’s on the same line as a piece of MDX syntax, on either side of it, including what’s
 * around the link the syntax is in, if any.
 * @param {TextNode} node Node of the syntax.
 * @param {'getPreviousSibling' | 'getNextSibling'} method Method to get the next node on that side.
 * @returns {{ text: string, syntax: string, lastNode: LexicalNode | null }} Text, the first
 * character of each piece of other MDX syntax, and the node at the start or the end of the line, if
 * any.
 */
const getLineContent = (node, method) => {
  let text = '';
  let syntax = '';
  /** @type {LexicalNode | null} */
  let lastNode = null;

  /**
   * Get the next node on the given side.
   * @param {LexicalNode} current Node.
   * @returns {LexicalNode | null} Node.
   */
  const getSibling = (current) => {
    const parent = current.getParent();

    return current[method]() ?? (parent?.isInline() ? parent[method]() : null);
  };

  let sibling = getSibling(node);

  while (sibling && !isLineBreakNode(sibling)) {
    lastNode = sibling;

    const siblingText = sibling.getTextContent();

    // An inline editor component has no text, while the code format makes even a space text
    const content =
      siblingText.trim() || (isTextNode(sibling) && !sibling.hasFormat('code'))
        ? siblingText
        : 'component';

    const isNext = method === 'getNextSibling';

    // The markers of a format are text as well
    if (sibling instanceof MdxNode && !sibling.getFormat()) {
      syntax = isNext ? syntax + content[0] : content[0] + syntax;
    } else {
      text = isNext ? text + content : content + text;
    }

    sibling = getSibling(sibling);
  }

  return { text, syntax, lastNode };
};

/**
 * Get the source of raw syntax to be exported in MDX. MDX syntax is fitted in the block it’s in,
 * while the text of any other raw syntax is escaped once it’s been edited.
 * @param {TextNode} node Text node.
 * @param {string} rawSyntax Raw syntax; see `getRawSyntax()`.
 * @returns {string} Source.
 */
const fitRawSyntax = (node, rawSyntax) => {
  if (!(node instanceof MdxNode)) {
    const importedSyntax = /** @type {string} */ (getImportedRawSyntax(node));

    return rawSyntax === removeImportPlaceholders(importedSyntax)
      ? rawSyntax
      : escapeMdxText(node, rawSyntax);
  }

  if (!rawSyntax.includes('\n')) {
    return rawSyntax;
  }

  const parent = node.getParent();
  const isInLink = !!parent?.isInline();
  const block = isInLink ? /** @type {ElementNode} */ (parent).getParent() : parent;
  let listColumn = 0;

  if (isListItemNode(block)) {
    const list = block.getParent();

    const marker =
      isListNode(list) && list.getListType() === 'number' ? `${block.getValue()}.` : '-';

    // Any spaces after the one exported with the marker move the content. Unlike in Markdown, there
    // is no indented code, which four of them or more would start
    const { length: extraSpaces } = /** @type {RegExpMatchArray} */ (
      block.getTextContent().match(/^ */)
    )[0];

    listColumn = block.getIndent() * 4 + marker.length + 1 + extraSpaces;
  }

  const before = getLineContent(node, 'getPreviousSibling');
  const after = getLineContent(node, 'getNextSibling');
  const lineText = before.lastNode?.getTextContent() ?? '';

  // A blockquote or a list the editor has as text also has its markers within the source, so the
  // lines have to stay as they are. A marker typed by the user is escaped instead
  const isInTextContainer =
    !(before.lastNode instanceof MdxNode) &&
    CONTAINER_MARKER_REGEX.test(before.text) &&
    ((isTextNode(before.lastNode) && getRawSyntax(before.lastNode) !== undefined) ||
      escapeBlockSyntax(lineText) === lineText);

  const isOnNextLine = isLineBreakNode((before.lastNode ?? node).getPreviousSibling());
  // The markers of a format and a link are text as well
  const isFormatted = !!node.getFormat() || isInLink;
  // A code block that used to be in a list item
  const isMovedCode = !before.lastNode && !isListItemNode(block) && isCodeBlockSource(rawSyntax);

  return fitMdxSource(isMovedCode ? removeCodeIndent(rawSyntax) : rawSyntax, {
    isInHeading: block?.getType() === 'heading',
    listColumn,
    lineIndent: isOnNextLine ? getLineIndents([before.text])[0].indent : undefined,
    hasTextBefore: !isInTextContainer && (isFormatted || !!before.text.trim()),
    hasTextAfter: !isInTextContainer && (isFormatted || !!after.text.trim()),
    hasSyntaxBefore: !!before.syntax,
    hasSyntaxAfter: !!after.syntax,
    // An expression right after another one makes the line a paragraph, unlike one next to a tag
    isInParagraph:
      !isInTextContainer && `${before.syntax}${rawSyntax[0]}${after.syntax}`.includes('{{'),
  });
};

/**
 * Version of `BLOCK_SYNTAX_ESCAPE` for MDX, where text that looks like an expression, a tag or a
 * statement is escaped as well.
 */
const MDX_SYNTAX_ESCAPE = createSyntaxEscape({
  /**
   * Check if the given text has anything to be escaped. A `<` is always checked.
   * @param {string} text Text.
   * @returns {boolean} Result.
   */
  needsEscape: (text) => /[{}]/.test(text) || ESM_KEYWORD_REGEX.test(text),
  escapeText: escapeMdxText,
  fitRawSyntax,
});

/**
 * Get the transformer that goes with the given ones.
 * @param {Transformer[]} transformers Transformers.
 * @returns {TextMatchTransformer} Transformer.
 */
export const getSyntaxEscape = (transformers) =>
  hasMdxTransformer(transformers) ? MDX_SYNTAX_ESCAPE : BLOCK_SYNTAX_ESCAPE;
