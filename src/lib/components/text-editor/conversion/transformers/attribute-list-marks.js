/**
 * Escaping the attribute lists of kramdown in text that can run a script. A list can go on in the
 * next nodes, links and blocks, so what could start one is marked when a node is exported, and
 * checked once the whole Markdown is there.
 */

import { $isListItemNode as isListItemNode } from '@lexical/list';
import {
  createState,
  $getNodeByKey as getNodeByKey,
  $getState as getState,
  $isElementNode as isElementNode,
  $isRootNode as isRootNode,
  $setState as setState,
} from 'lexical';

import { findActiveAttributeLists } from '../markdown/attribute-lists.js';
import { ATTACHED_AFTER_PLACEHOLDER, ATTACHED_BEFORE_PLACEHOLDER } from '../placeholder-chars.js';
import { createMarkKey, writeMark } from './export-marks.js';
import { getImportedRawSyntax } from './raw-syntax-nodes.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Random mark put after each `{` in exported text that could start an attribute list. A user can’t
 * have it in their text.
 */
const MARK = writeMark(createMarkKey('\uFDD1'));
/**
 * Random mark put next to an attribute list that applies to the block on that side of it.
 */
const ATTACHED_MARK = writeMark(createMarkKey('\uFDD1'));

/**
 * Blocks an attribute list applies to: the key of the block before and after it, and those of the
 * first and the last node in it, which stay when the block is turned into another type.
 * @typedef {{ before?: string[], after?: string[] }} AttachedBlocks
 */

/**
 * State of a text node with an attribute list holding its {@link AttachedBlocks}. The keys are only
 * for the editor the list is in, so they’re not kept in JSON.
 */
const attachedBlocksState = createState('suiAttachedBlocks', {
  /**
   * Ignore the value in JSON.
   * @returns {AttachedBlocks | undefined} Nothing.
   */
  parse: () => undefined,
  /**
   * Leave the keys out of JSON.
   * @returns {null} Nothing.
   */
  unparse: () => null,
});

/**
 * Get the keys to tell a block by; see {@link AttachedBlocks}.
 * @param {LexicalNode | null | undefined} block Block.
 * @returns {string[] | undefined} Keys.
 */
const getBlockKeys = (block) =>
  block
    ? [
        block,
        ...(isElementNode(block) ? [block.getFirstDescendant(), block.getLastDescendant()] : []),
      ].flatMap((node) => (node ? [node.getKey()] : []))
    : undefined;

/**
 * Remember the blocks next to an imported attribute list.
 * @param {TextNode} node Text node with the list.
 */
export const $rememberAttachedBlocks = (node) => {
  const source = getImportedRawSyntax(node) ?? '';
  const block = node.getParent();

  if (
    source.startsWith(ATTACHED_BEFORE_PLACEHOLDER) ||
    source.endsWith(ATTACHED_AFTER_PLACEHOLDER)
  ) {
    setState(node, attachedBlocksState, {
      before: getBlockKeys(block?.getPreviousSibling()),
      after: getBlockKeys(block?.getNextSibling()),
    });
  }
};

/**
 * Check if a block next to an attribute list is the one the list applies to, rather than another
 * one that came in its place, as the block has been removed or something was typed in between.
 * @param {LexicalNode | null | undefined} block Block.
 * @param {string[] | undefined} keys Keys of the block, or `undefined` if it isn’t known.
 * @returns {boolean} Result.
 */
const isAttachedBlock = (block, keys) => {
  const currentKeys = getBlockKeys(block);

  if (!keys || !currentKeys) {
    return !!currentKeys;
  }

  return (
    currentKeys[0] === keys[0] ||
    (!getNodeByKey(keys[0]) && currentKeys.slice(1).some((key) => keys.includes(key)))
  );
};

/**
 * Mark an attribute list that applies to the block before or after it, which can’t have a blank
 * line in between; see `markAttributeListLines()`.
 * @param {TextNode} node Text node with the list.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Marked Markdown.
 */
export const markAttachedList = (node, markdown) => {
  const source = getImportedRawSyntax(node) ?? '';
  const block = node.getParent();

  if (!isRootNode(block?.getParent())) {
    return markdown;
  }

  const { before, after } = getState(node, attachedBlocksState) ?? {};

  const isAttachedBefore =
    source.startsWith(ATTACHED_BEFORE_PLACEHOLDER) &&
    !node.getPreviousSibling() &&
    isAttachedBlock(block?.getPreviousSibling(), before);

  const isAttachedAfter =
    source.endsWith(ATTACHED_AFTER_PLACEHOLDER) &&
    !node.getNextSibling() &&
    isAttachedBlock(block?.getNextSibling(), after);

  return [
    isAttachedBefore ? ATTACHED_MARK : '',
    markdown,
    isAttachedAfter ? ATTACHED_MARK : '',
  ].join('');
};

/**
 * Mark a number that starts a list item in the source, like the `1.` in `- 1. A`, which Lexical
 * would otherwise escape in a bullet list, although it’s raw syntax. The mark is removed along with
 * those of the attribute lists.
 * @param {TextNode} node Text node with raw syntax.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Marked Markdown.
 */
export const markNestedNumber = (node, markdown) =>
  /^ {0,3}\d+\./.test(markdown) && isListItemNode(node.getParent()) && !node.getPreviousSibling()
    ? `${ATTACHED_MARK}${markdown}`
    : markdown;

/**
 * Remove the blank lines next to the attribute lists marked with {@link markAttachedList}, and the
 * marks.
 * @param {string} markdown Exported Markdown.
 * @returns {string} Markdown.
 */
export const attachAttributeLists = (markdown) =>
  markdown.includes(ATTACHED_MARK)
    ? markdown
        .replaceAll(`\n\n${ATTACHED_MARK}{`, '\n{')
        .replaceAll(`}${ATTACHED_MARK}\n\n`, '}\n')
        .replaceAll(ATTACHED_MARK, '')
    : markdown;

/**
 * Mark each `{` in the given text that could start an attribute list, like `{: .class}`, unless
 * it’s escaped. The `:` can be in the next node.
 * @param {string} markdown Markdown exported from a text node.
 * @returns {string} Marked Markdown.
 */
export const markAttributeLists = (markdown) =>
  markdown.replace(/\\[^]|\{(?=:|$)/g, (match) => (match === '{' ? `{${MARK}` : match));

/**
 * Escape each `{` marked with {@link markAttributeLists} that starts an attribute list that can run
 * a script, and remove the marks. The other lists are harmless, and may be meant as such.
 * @param {string} markdown Exported Markdown.
 * @returns {string} Markdown.
 */
export const escapeAttributeLists = (markdown) => {
  if (!markdown.includes(MARK)) {
    return markdown;
  }

  const parts = markdown.split(MARK);
  const active = new Set(findActiveAttributeLists(parts.join('')));
  let end = 0;

  return parts
    .map((part, index) => {
      end += part.length;

      return index < parts.length - 1 && active.has(end - 1) ? `${part.slice(0, -1)}\\{` : part;
    })
    .join('');
};
