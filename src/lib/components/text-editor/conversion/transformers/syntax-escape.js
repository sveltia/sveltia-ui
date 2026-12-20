/**
 * Escaping text that looks like the syntax of the editor, and fitting the syntax in the block it’s
 * exported in.
 */

import {
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $isRootNode as isRootNode,
  $isTextNode as isTextNode,
} from 'lexical';
import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';

import { getLineIndents } from '../markdown/line-indents.js';
import {
  fitSyntaxSource,
  isCodeBlockSource,
  removeCodeIndent,
} from '../markdown/custom-syntax/source.js';
import { removeImportPlaceholders } from '../markdown/placeholders.js';
import { LIST_MARKER, MARKER_END } from '../markdown/syntax.js';
import { BLOCK_SYNTAX_ESCAPE, createSyntaxEscape, escapeBlockSyntax } from './block-escape.js';
import { getComponentFormat } from './component-format.js';
import { getNodesBeforeOnLine } from './line-nodes.js';
import {
  $getEditorSyntax,
  getTransformerSyntax,
  $isSyntaxNode as isSyntaxNode,
} from './syntax-node.js';
import { getImportedRawSyntax, getRawSyntax } from './raw-syntax.js';

/**
 * @import { TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 * @import { BuiltinSyntax } from '../../syntaxes/types.js';
 */

/**
 * Check if the line before the given line break ends a block, so the next line starts one, where a
 * syntax can read a statement: an empty line, or one with other syntax at either end. That’s syntax
 * like a tag, an editor component, or block syntax the editor has as text, like a thematic break.
 * A line of text goes on in the next one instead.
 * @param {LexicalNode} lineBreak Line break.
 * @returns {boolean} Result.
 */
const isAfterBlock = (lineBreak) => {
  /**
   * Check if the given node is a piece of syntax or an editor component.
   * @param {LexicalNode} node Node.
   * @returns {boolean} Result.
   */
  const isSyntax = (node) => !isTextNode(node) || isSyntaxNode(node);
  const line = getNodesBeforeOnLine(lineBreak);
  const [last] = line;
  const first = line.at(-1);

  return (
    !first ||
    !last ||
    isSyntax(first) ||
    isSyntax(last) ||
    !last.getTextContent().trim() ||
    // Other raw syntax, like a character reference, an autolink, a code span or a footnote, is part
    // of the text
    (isTextNode(first) && /^(?![&<`]|\[\^)/.test(getRawSyntax(first) ?? '&'))
  );
};

/**
 * Check if the given text node is at the start of a block where a syntax can read a statement, like
 * `import` in MDX: the start of a paragraph outside any container, like a table cell, or of a line
 * after another block; see {@link isAfterBlock}. So is a line in a list item, as it’s exported
 * without indentation, or after a heading, which only has one line.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isAtStatementStart = (node) => {
  const parent = node.getParent();
  const previous = node.getPreviousSibling();

  if (isListItemNode(parent) || parent?.getType() === 'heading') {
    return isLineBreakNode(previous);
  }

  return (
    isParagraphNode(parent) &&
    isRootNode(parent.getParent()) &&
    (!previous || (isLineBreakNode(previous) && isAfterBlock(previous)))
  );
};

/**
 * Regular expression to match the marker of a blockquote or a list item at the start of a line.
 */
const CONTAINER_MARKER_REGEX = new RegExp(`^\\s*(?:>|${LIST_MARKER}${MARKER_END})`);

/**
 * Get what’s on the same line as a piece of syntax, on either side of it, including what’s
 * around the link the syntax is in, if any.
 * @param {LexicalNode} node Node of the syntax, or an inline editor component.
 * @param {'getPreviousSibling' | 'getNextSibling'} method Method to get the next node on that side.
 * @returns {{ text: string, syntax: string, lastNode: LexicalNode | null }} Text, the first
 * character of each piece of other syntax, and the node at the start or the end of the line, if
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
    if (isSyntaxNode(sibling) && !sibling.getFormat()) {
      syntax = isNext ? syntax + content[0] : content[0] + syntax;
    } else {
      text = isNext ? text + content : content + text;
    }

    sibling = getSibling(sibling);
  }

  return { text, syntax, lastNode };
};

/**
 * Fit the source of an inline node over several lines, which is either syntax or an editor
 * component, in the block the node is in; see `fitSyntaxSource()`.
 * @param {LexicalNode} node Node.
 * @param {string} source Source.
 * @returns {string} Source.
 */
export const fitInlineSource = (node, source) => {
  if (!source.includes('\n')) {
    return source;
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
    !isSyntaxNode(before.lastNode) &&
    CONTAINER_MARKER_REGEX.test(before.text) &&
    ((isTextNode(before.lastNode) && getRawSyntax(before.lastNode) !== undefined) ||
      escapeBlockSyntax(lineText) === lineText);

  const isOnNextLine = isLineBreakNode((before.lastNode ?? node).getPreviousSibling());

  // The markers of a format and a link are text as well
  const isFormatted =
    !!(isTextNode(node) ? node.getFormat() : getComponentFormat(node)) || isInLink;

  // A code block that used to be in a list item
  const isMovedCode = !before.lastNode && !isListItemNode(block) && isCodeBlockSource(source);

  return fitSyntaxSource(isMovedCode ? removeCodeIndent(source) : source, {
    isInHeading: block?.getType() === 'heading',
    listColumn,
    lineIndent:
      isOnNextLine && !isInTextContainer ? getLineIndents([before.text])[0].indent : undefined,
    hasTextBefore: !isInTextContainer && (isFormatted || !!before.text.trim()),
    hasTextAfter: !isInTextContainer && (isFormatted || !!after.text.trim()),
    hasSyntaxBefore: !!before.syntax,
    hasSyntaxAfter: !!after.syntax,
    // An expression right after another one makes the line a paragraph, unlike one next to a tag
    isInParagraph:
      !isInTextContainer &&
      !!(/** @type {BuiltinSyntax | undefined} */ ($getEditorSyntax())?.hasBraceExpressions) &&
      `${before.syntax}${source[0]}${after.syntax}`.includes('{{'),
  });
};

/**
 * Create a function to get the source of raw syntax to be exported. Syntax is fitted in the block
 * it’s in, while the text of any other raw syntax is escaped once it’s been edited.
 * @param {(node: TextNode, markdown: string) => string} escapeText Function to escape text.
 * @returns {(node: TextNode, rawSyntax: string) => string} Function that takes the text node and
 * the raw syntax; see `getRawSyntax()`.
 */
const createFitRawSyntax = (escapeText) => (node, rawSyntax) => {
  if (isSyntaxNode(node)) {
    return fitInlineSource(node, rawSyntax);
  }

  const importedSyntax = /** @type {string} */ (getImportedRawSyntax(node));

  return rawSyntax === removeImportPlaceholders(importedSyntax)
    ? rawSyntax
    : escapeText(node, rawSyntax);
};

/**
 * Escape the given Markdown with a backslash before each of the given characters, unless it’s
 * already escaped.
 * @param {string} markdown Markdown exported from a text node with its format.
 * @param {string} characters Characters to escape.
 * @returns {string} Escaped Markdown.
 */
const escapeCharacters = (markdown, characters) =>
  markdown.replace(
    new RegExp(`\\\\[^]|[${characters.replace(/[\\\]^-]/g, '\\$&')}]`, 'g'),
    (match) => (match.length > 1 ? match : `\\${match}`),
  );

/**
 * Get the transformer that goes with the given ones: the one for the syntax of the editor, if any,
 * where text that looks like the syntax is escaped as well, or the one for Markdown.
 * @param {Transformer[]} transformers Transformers.
 * @returns {TextMatchTransformer} Transformer.
 */
export const getSyntaxEscape = (transformers) => {
  const syntax = getTransformerSyntax(transformers);

  if (!syntax) {
    return BLOCK_SYNTAX_ESCAPE;
  }

  // The functions are called as methods, as a syntax can be a class instance that uses `this`
  const builtin = /** @type {BuiltinSyntax} */ (syntax);
  const { startCharacters, escapeCharacters: characters = '', hasHtml = true } = builtin;
  // Characters `escape` may have something to do with
  const hasOnlyEscape = !!builtin.escape && !builtin.needsEscape;
  const escapedByFunction = hasOnlyEscape ? startCharacters : '';
  const checkedCharacters = [...new Set(`${characters}${escapedByFunction}`)];

  /**
   * Escape the text of the given node.
   * @param {TextNode} node Text node.
   * @param {string} markdown Markdown exported from the node with its format.
   * @returns {string} Escaped Markdown.
   */
  const escapeText = (node, markdown) => {
    const escaped = characters ? escapeCharacters(markdown, characters) : markdown;

    return builtin.escape ? builtin.escape(escaped, node) : escaped;
  };

  return createSyntaxEscape({
    /**
     * Check if the given text has anything to be escaped. A `<` is always checked.
     * @param {string} text Text.
     * @returns {boolean} Result.
     */
    needsEscape: (text) =>
      !!builtin.needsEscape?.(text) ||
      checkedCharacters.some((character) => text.includes(character)),
    escapeText,
    fitRawSyntax: createFitRawSyntax(escapeText),
    hasHtml,
  });
};
