/**
 * Finding the column the content of a list item starts at once it’s exported, which every line in
 * the item has to be indented to.
 */

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import {
  createState,
  $getState as getState,
  $isParagraphNode as isParagraphNode,
  $setState as setState,
} from 'lexical';

import { getColumn, LEVEL_SIZE } from '../markdown/columns.js';
import { getLineIndents } from '../markdown/line-indents.js';
import { getCodeSource } from './code-source.js';
import {
  cacheResult,
  getCachedResult,
  getCacheKey,
  getOrCacheResult,
  withExportCache,
} from './export-cache.js';

/**
 * @import { CodeNode } from '@lexical/code-core';
 * @import { ListItemNode, ListNode } from '@lexical/list';
 * @import { LexicalNode, ParagraphNode, TextNode } from 'lexical';
 */

/**
 * Regular expression to match a paragraph with a footnote or a definition of kramdown.
 */
const NOTE_REGEX = /^(?:\[\^[^\]\n]+\]:|:[ \t])/m;

/**
 * State of a top-level list holding the number of levels it started with in the imported Markdown
 * that were in no item, like a list in a footnote.
 */
const orphanLevelsState = createState('suiOrphanLevels', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {number} Number of levels.
   */
  parse: (value) => (Number.isSafeInteger(value) ? Math.max(Number(value), 0) : 0),
});

/**
 * Get the width of the marker of a list item once it’s exported, with the space after it.
 * @param {ListItemNode} item List item.
 * @returns {number} Number of columns.
 */
const getMarkerWidth = (item) => {
  const list = item.getParent();
  const isNumbered = isListNode(list) && list.getListType() === 'number';

  return (isNumbered ? `${item.getValue()}.` : '-').length + 1;
};

/**
 * Get the column the markers of a list start at once it’s exported. A nested one is indented by a
 * fixed number of columns, unless the marker of the item it’s in is wider than that, like `100.`.
 * @param {LexicalNode | null} list List.
 * @returns {number} Column.
 */
const getLevelColumn = (list) => {
  const wrapper = list?.getParent();

  return !list || !isListItemNode(wrapper)
    ? 0
    : getOrCacheResult(getCacheKey('level', list.getKey()), () => {
        const outerColumn = getLevelColumn(wrapper.getParent());
        let owner = wrapper.getPreviousSibling();

        // The lists of an item can be of several types
        while (isListItemNode(owner) && isListNode(owner.getFirstChild())) {
          owner = owner.getPreviousSibling();
        }

        if (isListItemNode(owner)) {
          return outerColumn + Math.max(LEVEL_SIZE, getMarkerWidth(owner));
        }

        const items = list.getParents().filter(isListItemNode);
        const topList = items[items.length - 1].getParent();

        // The levels that are in no item
        const missingLevels =
          isListNode(topList) && !items[items.length - 1].getPreviousSibling()
            ? // eslint-disable-next-line no-use-before-define -- the functions call each other
              getOrphanLevels(topList)
            : 0;

        return outerColumn + (items.length > missingLevels ? LEVEL_SIZE : 0);
      });
};

/**
 * Get the column the marker of the given list item starts at once it’s exported.
 * @param {ListItemNode} item List item.
 * @returns {number} Column.
 */
export const getMarkerColumn = (item) => getLevelColumn(item.getParent());

/**
 * Get the column the content of the given list item starts at once it’s exported.
 * @param {ListItemNode} item List item.
 * @returns {number} Column.
 */
const getContentColumn = (item) =>
  getOrCacheResult(getCacheKey('content', item.getKey()), () => {
    // Any spaces after the one exported with the marker move the content. Unlike in Markdown, there
    // is no indented code, which four of them or more would start
    const { length: extraSpaces } = /** @type {RegExpMatchArray} */ (
      item.getTextContent().match(/^ */)
    )[0];

    return getMarkerColumn(item) + getMarkerWidth(item) + extraSpaces;
  });

/**
 * Check if the given block can be part of a list item, or a footnote, above it: an indented
 * paragraph, or a code block that was imported from one.
 * @param {LexicalNode | null} block Block.
 * @returns {boolean} Result.
 */
const canBeInListItem = (block) => {
  if (isParagraphNode(block)) {
    return /^[ \t]/.test(block.getTextContent());
  }

  const { listDepth, isInNote } = (isCodeNode(block) && getCodeSource(block)) || {};

  return !!listDepth || !!isInNote;
};

/**
 * Get the block before the given one, other than the blocks in between that can be part of the same
 * list item.
 * @param {LexicalNode} node Paragraph or code block.
 * @returns {LexicalNode | null} Block, if any.
 */
const getBlockAbove = (node) => {
  let block = node.getPreviousSibling();

  while (block && canBeInListItem(block)) {
    const cachedBlock = getCachedResult(getCacheKey('list', block.getKey()));

    block = cachedBlock === undefined ? block.getPreviousSibling() : cachedBlock;
  }

  return cacheResult(getCacheKey('list', node.getKey()), block);
};

/**
 * Find the last items of a list; see {@link getLastItems}.
 * @param {ListNode} block List.
 * @returns {ListItemNode[]} Items.
 */
const findLastItems = (block) => {
  /** @type {ListItemNode[]} */
  const items = [];
  /** @type {ListItemNode[] | undefined} */
  let itemsAbove;
  /** @type {LexicalNode | null} */
  let list = block;

  while (isListNode(list)) {
    const lastItem = /** @type {ListItemNode} */ (list.getLastChild());
    const nestedList = lastItem.getFirstChild();
    // A nested list is in an item of its own, after the one it belongs to
    const item = isListNode(nestedList) ? lastItem.getPreviousSibling() : lastItem;

    if (isListItemNode(item)) {
      items.push(item);
    } else {
      // eslint-disable-next-line no-use-before-define -- the functions call each other
      itemsAbove ??= getLastItems(getBlockAbove(block));

      if (itemsAbove[items.length]) {
        items.push(itemsAbove[items.length]);
      }
    }

    list = nestedList;
  }

  return items;
};

/**
 * Get the last item of a list, and those of the lists nested in it, in the order of their depth. A
 * list that goes on after a block in an item, like `- c` below, starts with a nested one, so the
 * items that one is in are those of the list above.
 *
 * ```markdown
 * - a
 *     - b
 *
 *       Another paragraph
 *
 *     - c
 * ```
 * @param {LexicalNode | null} block Block, which may not be a list.
 * @returns {ListItemNode[]} Items.
 */
const getLastItems = (block) =>
  isListNode(block)
    ? getOrCacheResult(getCacheKey('items', block.getKey()), () => findLastItems(block))
    : [];

/**
 * Get the number of levels a list starts with that are in no item, as the block above it that they
 * were in has been removed or changed. The first items are exported without them, as they would be
 * indented code otherwise. The levels the list had in the imported Markdown don’t count.
 * @param {ListNode} list Top-level list.
 * @returns {number} Number of levels.
 */
const getOrphanLevels = (list) => {
  const isNested = isListNode(/** @type {ListItemNode} */ (list.getFirstChild())?.getFirstChild());

  return !isNested
    ? 0
    : getOrCacheResult(getCacheKey('orphan', list.getKey()), () => {
        let level = 0;
        /** @type {LexicalNode | null | undefined} */
        let nestedList = list;

        while (isListNode(nestedList)) {
          const firstItem = nestedList.getFirstChild();

          nestedList = isListItemNode(firstItem) ? firstItem.getFirstChild() : null;
          level += isListNode(nestedList) ? 1 : 0;
        }

        // Those it has always had are in something else, unless there’s nothing above it any more
        const originalLevels = list.getPreviousSibling() ? getState(list, orphanLevelsState) : 0;

        return Math.max(level - getLastItems(getBlockAbove(list)).length - originalLevels, 0);
      });
};

/**
 * State of a paragraph that was in a list item in the imported Markdown, after the first one, whose
 * text starts with the indentation.
 */
const listParagraphState = createState('suiListParagraph', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {boolean} Result.
   */
  parse: (value) => value === true,
});

/**
 * Get the column of the list item the given paragraph is part of once it’s exported. The editor has
 * a paragraph of a list item after the first one as a paragraph below the list, which starts with
 * the indentation as text.
 * @param {ParagraphNode} paragraph Paragraph.
 * @returns {number} Column the content of the innermost of such items starts at, or `0`.
 */
const getColumnInListAbove = (paragraph) => {
  const [{ indent }] = getLineIndents([paragraph.getTextContent()]);

  return indent
    ? getLastItems(getBlockAbove(paragraph))
        .map(getContentColumn)
        .reduce((column, itemColumn) => (itemColumn <= indent ? itemColumn : column), 0)
    : 0;
};

/**
 * Check if there’s a footnote or a definition above the given code block that it can be part of.
 * @param {CodeNode} node Code block.
 * @returns {boolean} Result.
 */
const isBelowNote = (node) => {
  let block = getBlockAbove(node);

  while (isListNode(block) && getState(block, orphanLevelsState)) {
    block = getBlockAbove(block);
  }

  return isParagraphNode(block) && NOTE_REGEX.test(block.getTextContent());
};

/**
 * Get the indentation of a code block that was imported from a list item or a footnote, which is a
 * block below it in the editor, so it’s still in it once it’s exported.
 * @param {CodeNode} node Code block.
 * @returns {string} Whitespace, or an empty string if there’s nothing it can be in.
 */
export const getCodeIndent = (node) => {
  const { listDepth = 0, isInNote = false, indent = '' } = getCodeSource(node) ?? {};

  if (isInNote) {
    return isBelowNote(node) ? indent : '';
  }

  const items = listDepth ? getLastItems(getBlockAbove(node)).slice(0, listDepth) : [];
  // There can’t be anything after a blank line in an empty item
  const item = items.findLast((listItem) => !!listItem.getTextContent().trim());

  if (!item) {
    return '';
  }

  const column = getContentColumn(item);
  const sourceColumn = getColumn(indent);

  // Any more whitespace would make it indented code
  return sourceColumn >= column && sourceColumn < column + 4 ? indent : ' '.repeat(column);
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

/**
 * Remember what the imported blocks are part of, as the editor has them at the top level: the
 * paragraphs in the list items, whose indentation isn’t a part of the text, and the lists in
 * something else, like a footnote; see {@link getExtraIndent} and {@link getOrphanLevels}. Called
 * within an editor update.
 * @param {LexicalNode[]} blocks Imported blocks.
 */
export const $rememberContainers = (blocks) => {
  const lists = withExportCache(() =>
    blocks
      .filter((block) => isListNode(block))
      .map((list) => ({ list, levels: getOrphanLevels(list) })),
  );

  lists.forEach(({ list, levels }) => {
    if (levels) {
      setState(list, orphanLevelsState, levels);
    }
  });

  // The columns of the items depend on the levels
  const paragraphs = withExportCache(() =>
    blocks.filter((block) => {
      const column = isParagraphNode(block) ? getListColumn(block) : 0;

      return column && getLineIndents([block.getTextContent()])[0].indent - column < 4;
    }),
  );

  paragraphs.forEach((block) => {
    setState(block, listParagraphState, true);
  });
};

/**
 * Get the number of spaces to remove from the start of a paragraph that was in a list item. It
 * would be indented code if the item is gone, or another one is above it now.
 * @param {TextNode} node Text node.
 * @returns {number} Number of spaces, or `0` if the node isn’t at the start of such a paragraph.
 */
export const getExtraIndent = (node) => {
  const block = node.getParent();

  if (
    !isParagraphNode(block) ||
    !getState(block, listParagraphState) ||
    node.getPreviousSibling()
  ) {
    return 0;
  }

  const [{ length }] = /** @type {RegExpMatchArray} */ (node.getTextContent().match(/^ */));
  const extraSpaces = length - getListColumn(block);

  return extraSpaces > 3 ? extraSpaces : 0;
};
