/**
 * Moving a top-level block, like a paragraph, list or editor component, and finding where a dragged
 * one would land. Functions starting with `$` must be called within an editor update or read.
 */

import {
  $getRoot as getRoot,
  $getSelection as getSelection,
  $isElementNode as isElementNode,
  $isRangeSelection as isRangeSelection,
  $isRootNode as isRootNode,
} from 'lexical';

/**
 * @import { LexicalNode, PointType } from 'lexical';
 */

/**
 * Vertical extent of a block element.
 * @typedef {object} BlockRect
 * @property {number} top Top edge.
 * @property {number} bottom Bottom edge.
 */

/**
 * Get the index of the block at the given vertical position: the last one starting above it, or the
 * first one if it’s above them all.
 * @param {BlockRect[]} rects Blocks, from top to bottom.
 * @param {number} y Vertical position.
 * @returns {number} Index, or `-1` if there is no block.
 */
export const getBlockIndexAt = (rects, y) =>
  Math.max(
    rects.findLastIndex(({ top }) => top <= y),
    rects.length ? 0 : -1,
  );

/**
 * Get the gap a dragged block would be dropped in at the given vertical position: the number of
 * blocks whose middle is above it.
 * @param {BlockRect[]} rects Blocks, from top to bottom.
 * @param {number} y Vertical position.
 * @returns {number} Gap index, from `0` before the first block to the number of blocks after the
 * last one.
 */
export const getDropGap = (rects, y) =>
  rects.filter(({ top, bottom }) => (top + bottom) / 2 < y).length;

/**
 * Check whether dropping the block in the given gap would move it: the gaps right before and after
 * it leave it where it is.
 * @param {number} from Index of the block.
 * @param {number} gap Gap index.
 * @returns {boolean} Result.
 */
export const isMovingGap = (from, gap) => gap !== from && gap !== from + 1;

/**
 * Get the vertical position of the line of a gap, halfway between the blocks around it.
 * @param {BlockRect[]} rects Blocks, from top to bottom, at least one.
 * @param {number} gap Gap index.
 * @returns {number} Vertical position.
 */
export const getGapPosition = (rects, gap) => {
  const before = rects[gap - 1];
  const after = rects[gap];

  if (!before) {
    return after.top;
  }

  return after ? (before.bottom + after.top) / 2 : before.bottom;
};

/**
 * Get the keys of the top-level blocks.
 * @returns {string[]} Node keys.
 */
export const $getBlockKeys = () => getRoot().getChildrenKeys();

/**
 * Get the key of the top-level block holding the given node. Unlike `getTopLevelElement()`, it
 * doesn’t stop at a shadow root, so a node in a table cell gives the table.
 * @param {LexicalNode} node Node.
 * @returns {string | null} Node key, or `null` for the root itself.
 */
export const $getBlockKeyOf = (node) => {
  if (isRootNode(node)) {
    return null;
  }

  let block = node;
  let parent = block.getParent();

  while (parent && !isRootNode(parent)) {
    block = parent;
    parent = block.getParent();
  }

  return block.getKey();
};

/**
 * Move a top-level block into the given gap. The node itself is moved rather than a copy of it, so
 * its element is kept, along with the state of an editor component.
 * @param {string} key Node key.
 * @param {number} gap Gap index among the top-level blocks, counted with the block in place.
 * @returns {boolean} Whether the block has been moved.
 */
export const $moveBlock = (key, gap) => {
  const root = getRoot();
  const blocks = root.getChildren();
  const from = blocks.findIndex((node) => node.getKey() === key);

  if (from === -1 || gap < 0 || gap > blocks.length || !isMovingGap(from, gap)) {
    return false;
  }

  const next = blocks[gap];

  if (next) {
    next.insertBefore(blocks[from]);
  } else {
    root.append(blocks[from]);
  }

  return true;
};

/**
 * Check whether the node is at the very start of its top-level block.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const $isAtBlockStart = (node) => {
  const parent = node.getParent();

  return !parent || isRootNode(parent)
    ? true
    : !node.getPreviousSibling() && $isAtBlockStart(parent);
};

/**
 * Get the start and end points of the selection, in the order of the content.
 * @returns {PointType[]} Points, or none without a range selected.
 */
const $getRangeEnds = () => {
  const selection = getSelection();

  if (!isRangeSelection(selection) || selection.isCollapsed()) {
    return [];
  }

  const { anchor, focus } = selection;

  return selection.isBackward() ? [focus, anchor] : [anchor, focus];
};

/**
 * Get the keys of the top-level blocks in the selection. A block where the selection only ends, at
 * its very start, is left out, as nothing in it is highlighted. The selection is then ended at the
 * block before, so that moving the blocks doesn't stretch it over others.
 * @returns {(string | null)[]} Node keys.
 */
const $getSelectedBlockKeys = () => {
  const keys = (getSelection()?.getNodes() ?? []).map($getBlockKeyOf);
  const [, end] = $getRangeEnds();

  if (!end) {
    return keys;
  }

  const root = getRoot();
  const node = end.getNode();

  // A selection can also end between two blocks, at an offset on the root
  if (isRootNode(node)) {
    const nextKey = root.getChildAtIndex(end.offset)?.getKey();

    return keys.filter((key) => key !== nextKey);
  }

  if (end.offset !== 0 || !$isAtBlockStart(node)) {
    return keys;
  }

  const endKey = $getBlockKeyOf(node);
  const rest = keys.filter((key) => key !== endKey);
  const last = root.getChildren().findLast((block) => rest.includes(block.getKey()));

  if (!last) {
    return keys;
  }

  if (isElementNode(last)) {
    end.set(last.getKey(), last.getChildrenSize(), 'element');
  } else {
    // A divider, image or component holds no caret, so end after it
    end.set(root.getKey(), last.getIndexWithinParent() + 1, 'element');
  }

  return rest;
};

/**
 * Move the blocks in the selection one step up or down, by moving the block beside them to their
 * other side, which leaves the selection where it is.
 * @param {-1 | 1} step `-1` to move up, `1` to move down.
 * @returns {string | null} Key of the first of the blocks, or `null` if the selection is in no
 * block. They stay where they are at the start or end of the content.
 */
export const $moveSelectedBlocks = (step) => {
  const keys = $getSelectedBlockKeys();
  const blocks = getRoot().getChildren();
  const indexes = blocks.flatMap((node, index) => (keys.includes(node.getKey()) ? [index] : []));

  if (!indexes.length) {
    return null;
  }

  const first = blocks[indexes[0]];
  const last = blocks[/** @type {number} */ (indexes.at(-1))];
  const neighbor = step < 0 ? first.getPreviousSibling() : last.getNextSibling();
  const [start, end] = $getRangeEnds();

  if (neighbor) {
    if (step < 0) {
      last.insertAfter(neighbor);
    } else {
      first.insertBefore(neighbor);
    }
  }

  // Lexical stretches a point between two blocks over a block inserted there, so put it back
  if (start && isRootNode(start.getNode())) {
    start.set(start.key, first.getIndexWithinParent(), 'element');
  }

  if (end && isRootNode(end.getNode())) {
    end.set(end.key, last.getIndexWithinParent() + 1, 'element');
  }

  return first.getKey();
};
