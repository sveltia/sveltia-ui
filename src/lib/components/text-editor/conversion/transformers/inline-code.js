import {
  $isParagraphNode as isParagraphNode,
  $isRootNode as isRootNode,
  $isTextNode as isTextNode,
} from 'lexical';

import { isMdxSyntax } from '../../syntaxes/mdx-check.js';
import { WHITESPACE_CODE_PLACEHOLDER } from '../placeholder-chars.js';
import { needsDoubleBackticks, writeDoubleBackticks } from './double-backticks.js';
import { markInlineCode } from './html-code.js';
import { getComponentFormat, getComponentTextView } from './component-format.js';
import { $getEditorSyntax as getEditorSyntax } from './syntax-node.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * Check if the given node is inline code made only of whitespace.
 * @param {LexicalNode | null} node Node.
 * @returns {boolean} Result.
 */
const isWhitespaceCode = (node) =>
  isTextNode(node) && node.hasFormat('code') && /^\s+$/.test(node.getTextContent());

/**
 * Check if the given node is text made only of whitespace that Markdown reads as text, like a
 * full-width space.
 * @param {LexicalNode | null} node Node.
 * @returns {node is TextNode} Result.
 */
export const isSpaceText = (node) =>
  isTextNode(node) &&
  !node.hasFormat('code') &&
  /^(?=[^]*[^ \t\n\v\f\r])\s+$/.test(node.getTextContent());

/**
 * Check if the given node is an inline editor component exported with a format.
 * @param {LexicalNode | null} node Node.
 * @returns {boolean} Result.
 */
const isFormattedComponent = (node) => !!node && !isTextNode(node) && !!getComponentFormat(node);

/**
 * Get a view of the given node that Lexical can export with the formats of inline code made only of
 * whitespace, like the bold in `` **` `** ``. Lexical takes a node with only whitespace as having
 * no format, as it can’t put the syntax of a format around whitespace, but code is exported with
 * its backticks, around which the syntax can go. So the views of its siblings, and the view itself,
 * give a placeholder as the text of such code, which Lexical reads to tell if the syntax goes on
 * past a sibling. Lexical tells that for the node itself from the text it’s given, so the
 * placeholder has to be given as the text of such code too. Other methods are those of the node.
 * The same goes for a sibling that is an editor component with a format; see
 * `getComponentTextView()`.
 * @param {TextNode} node Text node.
 * @returns {TextNode} View of the node, or the node itself if neither it nor its siblings are such
 * code or component.
 */
export const getFormatExportNode = (node) => {
  const previous = node.getPreviousSibling();
  const next = node.getNextSibling();

  if (
    ![node, previous, next].some((item) => isWhitespaceCode(item) || isFormattedComponent(item))
  ) {
    return node;
  }

  /**
   * Get a view of a node with a placeholder as its text, if it’s inline code made only of
   * whitespace.
   * @template {LexicalNode | null} T
   * @param {T} target Node.
   * @returns {T} View or the node itself.
   */
  const getView = (target) => {
    if (target && isFormattedComponent(target)) {
      return /** @type {any} */ (getComponentTextView(target));
    }

    return isWhitespaceCode(target)
      ? Object.create(target, {
          getTextContent: {
            /**
             * Get a placeholder instead of the whitespace.
             * @returns {string} Placeholder.
             */
            value: () => WHITESPACE_CODE_PLACEHOLDER,
          },
        })
      : target;
  };

  return Object.create(getView(node), {
    getPreviousSibling: {
      /**
       * Get the view of the previous sibling.
       * @returns {LexicalNode | null} View or the sibling itself.
       */
      value: () => getView(previous),
    },
    getNextSibling: {
      /**
       * Get the view of the next sibling.
       * @returns {LexicalNode | null} View or the sibling itself.
       */
      value: () => getView(next),
    },
  });
};

/**
 * Check if the given node is a paragraph Lexical takes as empty when it exports the document: one
 * with nothing but a text node of up to 3 whitespace characters, even if the text is code.
 * @param {LexicalNode | null} node Node.
 * @returns {boolean} Result.
 */
const isLexicalEmptyParagraph = (node) => {
  if (!isParagraphNode(node)) {
    return false;
  }

  const child = node.getFirstChild();

  return (
    !child ||
    (node.getChildrenSize() === 1 && isTextNode(child) && /^\s{0,3}$/.test(child.getTextContent()))
  );
};

/**
 * Get the line breaks to add around a node made only of whitespace, but that isn’t a blank line in
 * Markdown, either code or {@link isSpaceText such text}, that is the only content of a paragraph
 * in the document root. Lexical takes such a paragraph as empty, so it puts a single line break,
 * not a blank line, between it and the blocks next to it, which would make one paragraph of them.
 * The line break is added on the side of the code, unless the block next to it is a paragraph
 * Lexical takes as empty too: the line break is added by the one before, if it has such a node, and
 * isn’t needed otherwise, as an empty paragraph adds a line break of its own.
 * @param {TextNode} node Node.
 * @returns {[string, string]} Line breaks to add before and after the node.
 */
export const getParagraphLineBreaks = (node) => {
  const paragraph = node.getParent();

  if (!isLexicalEmptyParagraph(paragraph) || !isRootNode(paragraph?.getParent())) {
    return ['', ''];
  }

  const previous = paragraph?.getPreviousSibling() ?? null;
  const next = paragraph?.getNextSibling() ?? null;

  /**
   * Check if a paragraph is empty, with no such node.
   * @param {LexicalNode | null} sibling Sibling.
   * @returns {boolean} Result.
   */
  const isEmpty = (sibling) => {
    if (!isLexicalEmptyParagraph(sibling)) {
      return false;
    }

    const child = /** @type {ElementNode} */ (sibling).getFirstChild();

    return !(isTextNode(child) && (child.hasFormat('code') || isSpaceText(child)));
  };

  return [
    previous && !isLexicalEmptyParagraph(previous) ? '\n' : '',
    next && !isEmpty(next) ? '\n' : '',
  ];
};

/**
 * Export-only transformer for a code span that starts and ends with whitespace, which Lexical pads
 * with a space on both sides, though CommonMark only strips that padding if both ends are spaces
 * and the content isn’t all spaces, so `` `\t` `` would become `` ` \t ` ``. It exports code next
 * to inline code made only of whitespace too; see `getFormatExportNode()`.
 * @type {TextMatchTransformer}
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
export const WHITESPACE_INLINE_CODE = {
  dependencies: [],
  /**
   * Export a code span that starts and ends with whitespace without the padding Lexical adds, if
   * CommonMark wouldn’t strip it, and with the line breaks around it if it’s the only content of a
   * paragraph; see `getParagraphLineBreaks()`. Lexical exports the other code spans.
   * @param {LexicalNode} node Node.
   * @param {(node: ElementNode) => string} _exportChildren Function to export the children of an
   * element, unused.
   * @param {(node: TextNode, textContent: string) => string} exportFormat Function to export a text
   * node with its format.
   * @returns {string | null} Markdown, or `null` to leave the node to the other transformers.
   */
  export: (node, _exportChildren, exportFormat) => {
    if (!isTextNode(node) || !node.hasFormat('code')) {
      return null;
    }

    const text = node.getTextContent();
    // A line break can only come from a character reference, which isn’t read in code. It’s the
    // same as a space in a code span, while a blank line would end the span
    const content = text.replace(/[\n\r]/g, ' ');
    const exportNode = getFormatExportNode(node);
    const [before, after] = isWhitespaceCode(node) ? getParagraphLineBreaks(node) : ['', ''];

    // Lexical pads code that starts and ends with whitespace, though CommonMark only strips one
    // space from both ends, if the code isn’t all spaces
    const hasExtraPadding =
      !content.includes('`') &&
      /^\s/.test(content) &&
      /\s$/.test(content) &&
      !(content.startsWith(' ') && content.endsWith(' ') && /[^ ]/.test(content));

    const hasDoubleBackticks = !isMdxSyntax(getEditorSyntax()) && needsDoubleBackticks(node);

    if (
      content === text &&
      !hasExtraPadding &&
      !hasDoubleBackticks &&
      exportNode === node &&
      !before &&
      !after
    ) {
      return null;
    }

    // Lexical only puts the syntax of the formats around text that isn’t all whitespace, so code
    // made only of whitespace is exported with a placeholder, then given its content back, padded
    // if CommonMark would strip a space from both ends
    const markdown = isWhitespaceCode(node)
      ? exportFormat(exportNode, WHITESPACE_CODE_PLACEHOLDER).replace(
          WHITESPACE_CODE_PLACEHOLDER,
          () => (hasExtraPadding ? content : ` ${content} `),
        )
      : exportFormat(exportNode, content);

    // The code is wrapped with the syntax of its other formats, if any, which has no whitespace
    const paddedCode = hasDoubleBackticks ? writeDoubleBackticks(node, markdown) : markdown;

    const code =
      hasExtraPadding && !hasDoubleBackticks
        ? markdown.replace(`\` ${content} \``, () => `\`${content}\``)
        : paddedCode;

    return `${before}${markInlineCode(node, code)}${after}`;
  },
  // Never used to import Markdown or as a shortcut
  regExp: /(?!)/,
  type: 'text-match',
};
