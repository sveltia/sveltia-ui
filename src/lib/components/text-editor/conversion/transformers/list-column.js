/**
 * Finding the column the content of a list item starts at once it’s exported, which every line in
 * the item has to be indented to.
 */

import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import { $isParagraphNode as isParagraphNode } from 'lexical';

import { getLineIndents } from '../markdown/line-indents.js';
import { cacheResult, getCachedResult, getCacheKey, getOrCacheResult } from './export-cache.js';

/**
 * @import { ListItemNode } from '@lexical/list';
 * @import { LexicalNode, ParagraphNode } from 'lexical';
 */

/**
 * Get the column the content of the given list item starts at once it’s exported.
 * @param {ListItemNode} item List item.
 * @returns {number} Column.
 */
const getContentColumn = (item) => {
  const list = item.getParent();
  const marker = isListNode(list) && list.getListType() === 'number' ? `${item.getValue()}.` : '-';

  // Any spaces after the one exported with the marker move the content. Unlike in Markdown, there
  // is no indented code, which four of them or more would start
  const { length: extraSpaces } = /** @type {RegExpMatchArray} */ (
    item.getTextContent().match(/^ */)
  )[0];

  return item.getIndent() * 4 + marker.length + 1 + extraSpaces;
};

/**
 * Get the block before the given paragraph, other than the indented paragraphs in between, which
 * can be part of the same list item.
 * @param {ParagraphNode} paragraph Paragraph.
 * @returns {LexicalNode | null} Block, if any.
 */
const getBlockAbove = (paragraph) => {
  let block = paragraph.getPreviousSibling();

  while (isParagraphNode(block) && /^[ \t]/.test(block.getTextContent())) {
    const cachedBlock = getCachedResult(getCacheKey('list', block.getKey()));

    block = cachedBlock === undefined ? block.getPreviousSibling() : cachedBlock;
  }

  return cacheResult(getCacheKey('list', paragraph.getKey()), block);
};

/**
 * Get the column of the list item the given paragraph is part of once it’s exported. The editor has
 * a paragraph of a list item after the first one as a paragraph below the list, which starts with
 * the indentation as text.
 * @param {ParagraphNode} paragraph Paragraph.
 * @returns {number} Column the content of the innermost of such items starts at, or `0`.
 */
const getColumnInListAbove = (paragraph) => {
  const [{ indent }] = getLineIndents([paragraph.getTextContent()]);
  let list = indent ? getBlockAbove(paragraph) : null;
  let column = 0;

  while (isListNode(list)) {
    const lastItem = /** @type {ListItemNode} */ (list.getLastChild());
    const nestedList = lastItem.getFirstChild();
    // A nested list is in an item of its own, after the one it belongs to
    const item = isListNode(nestedList) ? lastItem.getPreviousSibling() : lastItem;

    if (isListItemNode(item) && getContentColumn(item) <= indent) {
      column = getContentColumn(item);
    }

    list = nestedList;
  }

  return column;
};

/**
 * Get the column of the list item the given block is, or is part of; see
 * {@link getColumnInListAbove}.
 * @param {LexicalNode | null} block Block.
 * @returns {number} Column, or `0` for a block outside a list.
 */
export const getListColumn = (block) => {
  if (isListItemNode(block)) {
    return getContentColumn(block);
  }

  return isParagraphNode(block)
    ? getOrCacheResult(getCacheKey('column', block.getKey()), () => getColumnInListAbove(block))
    : 0;
};
