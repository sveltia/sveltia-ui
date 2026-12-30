/**
 * Finding the list items in the Markdown source, and what is in them.
 */

import { findCodeBlocks } from '../../conversion/markdown/code-blocks.js';
import { getColumn } from '../../conversion/markdown/columns.js';
import { LIST_MARKER } from '../../conversion/markdown/syntax.js';

/**
 * Marker of a list item after its indentation, with the whitespace after it.
 */
const LIST_ITEM_START_REGEX = new RegExp(`^${LIST_MARKER}(?:[ \\t]+|$)`);

/**
 * A line in terms of the lists it’s in.
 * @typedef {object} ListLine
 * @property {string} indent Whitespace at the start of the line.
 * @property {number} column Column the text after the indentation starts at.
 * @property {boolean} isItem Whether the line starts a list item.
 * @property {number} parent Index of the line starting the list item this line is in, or `-1`.
 * @property {number} depth Number of list items this line is in.
 * @property {number} contentColumn Column the content of the item starts at, if it starts one.
 */

/**
 * Find which lines are list items, including nested ones, and which item each line is in.
 * @param {string[]} lines All the lines.
 * @returns {ListLine[]} Lines.
 */
export const readListLines = (lines) => {
  const codeLines = new Set(
    findCodeBlocks(lines).flatMap(({ start, end }) =>
      Array.from({ length: end - start }, (_, offset) => start + offset + 1),
    ),
  );

  /** @type {ListLine[]} */
  const result = [];
  /** @type {number[]} */
  const items = [];

  lines.forEach((line, index) => {
    const [indent] = /** @type {RegExpMatchArray} */ (line.match(/^[ \t]*/));
    const column = getColumn(indent);
    const text = line.slice(indent.length);
    const isCode = codeLines.has(index);
    const [marker] = (!isCode && text.match(LIST_ITEM_START_REGEX)) || [];

    // A line with less indentation ends an item, unless it goes on in the paragraph of the item
    if (!isCode && text && (marker || !lines[index - 1]?.trim() || /^(?:#|>|```|~~~)/.test(text))) {
      while (items.length && column < result[items[items.length - 1]].contentColumn) {
        items.pop();
      }
    }

    const parent = items.at(-1) ?? -1;
    // With 4 or more columns of indentation, it’s code rather than a list item
    const isItem = !!marker && column < (result[parent]?.contentColumn ?? 0) + 4;
    const markerEnd = column + (marker?.trimEnd().length ?? 0);
    const textColumn = getColumn(marker?.slice(marker.trimEnd().length) ?? '', markerEnd);

    result.push({
      indent,
      column,
      isItem,
      parent,
      depth: items.length,
      // More than 4 spaces are part of the content, as is the indentation of an indented code block
      contentColumn: marker === text || textColumn - markerEnd > 4 ? markerEnd + 1 : textColumn,
    });

    if (isItem) {
      items.push(index);
    }
  });

  return result;
};
