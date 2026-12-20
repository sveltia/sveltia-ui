/**
 * Keeping the math in the editor in line with how it will be read, as the content is edited.
 */

import {
  $createLineBreakNode as createLineBreakNode,
  $createTextNode as createTextNode,
  $getSelection as getSelection,
  $isLineBreakNode as isLineBreakNode,
  $isRangeSelection as isRangeSelection,
  TextNode,
} from 'lexical';

import { EscapedCharNode } from '../../conversion/transformers/escaped-char-node.js';
import { getRawSyntax } from '../../conversion/transformers/raw-syntax.js';
import { $isSyntaxNode as isSyntaxNode } from '../../conversion/transformers/syntax-node.js';
import { mergeUnregisters } from '../../utils.js';
import { isMathSource, readMathToken } from './token.js';

/**
 * @import { LexicalEditor, LexicalNode } from 'lexical';
 */

/**
 * Turn the given math or escaped character back into text the user can edit.
 * @param {TextNode} node Node.
 */
const $unlock = (node) => {
  const textNode = createTextNode(node.getTextContent()).setFormat(node.getFormat());
  const selection = getSelection();

  // Keep the selection where it was in the text
  if (isRangeSelection(selection)) {
    [selection.anchor, selection.focus].forEach((point) => {
      if (point.key === node.getKey()) {
        point.set(textNode.getKey(), point.offset, 'text');
      }
    });
  }

  node.replace(textNode);
};

/**
 * Regular expression to match what’s locked while a price range is typed, like `$10-$`, which has
 * none of the characters TeX is written with.
 */
const PRICE_START_REGEX = /^\$\d[^\\^_{}=$]*\$$/;

/**
 * Turn inline math back into text once a digit is typed right after it, as `$10-$20` is not math,
 * though `$10-$` is locked as math while it’s being typed.
 * @param {TextNode} node Text node.
 */
const $checkFollowingDigit = (node) => {
  const previous = node.getPreviousSibling();

  if (
    /^\d/.test(node.getTextContent()) &&
    // A character reference is followed by math as written
    getRawSyntax(node) === undefined &&
    isSyntaxNode(previous) &&
    previous.getFormat() === node.getFormat() &&
    PRICE_START_REGEX.test(previous.getTextContent())
  ) {
    $unlock(previous);
  }
};

/**
 * Put the given node on lines of its own, apart from any text next to it.
 * @param {LexicalNode} node Node.
 */
export const $giveOwnLines = (node) => {
  /**
   * Check if the given node is text on the same line.
   * @param {LexicalNode | null} sibling Node.
   * @returns {boolean} Result.
   */
  const isOnSameLine = (sibling) =>
    !!sibling && !isLineBreakNode(sibling) && !!sibling.getTextContent().trim();

  if (isOnSameLine(node.getPreviousSibling())) {
    node.insertBefore(createLineBreakNode());
  }

  if (isOnSameLine(node.getNextSibling())) {
    node.insertAfter(createLineBreakNode());
  }
};

/**
 * Give math that can only be a block of its own, like one with a blank line in it, its own lines
 * when text is typed next to it, as it wouldn’t be read as math otherwise.
 * @param {LexicalNode | null} node Node.
 */
const $checkDisplayLine = (node) => {
  if (!isSyntaxNode(node)) {
    return;
  }

  const source = node.getTextContent();

  if (
    !source.startsWith('$$') ||
    !isMathSource(source) ||
    // It can be within a line of text
    readMathToken(`a ${source} a`, 2)?.end === source.length + 2
  ) {
    return;
  }

  $giveOwnLines(node);
};

/**
 * Turn an escaped character formatted as code back into text, as there are no escapes in code.
 * @param {EscapedCharNode} node Node.
 */
const $checkCodeFormat = (node) => {
  if (node.hasFormat('code')) {
    $unlock(node);
  }
};

/**
 * Register the transforms for math.
 * @param {LexicalEditor} editor Editor with math.
 * @param {object} options Options.
 * @param {boolean} options.multiline Whether the editor can have several lines.
 * @returns {() => void} Cleanup handler.
 */
export const registerMathEditing = (editor, { multiline }) =>
  mergeUnregisters(
    editor.registerNodeTransform(TextNode, $checkFollowingDigit),
    multiline
      ? editor.registerNodeTransform(TextNode, (node) => {
          $checkDisplayLine(node.getPreviousSibling());
          $checkDisplayLine(node.getNextSibling());
        })
      : undefined,
    editor.registerNodeTransform(EscapedCharNode, $checkCodeFormat),
  );
