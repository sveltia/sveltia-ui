/**
 * Measuring the indentation of lines, and telling which of them are in a list item.
 */

import { getCodeBlocks } from './code-blocks.js';
import { LIST_MARKER } from './syntax.js';

/**
 * Indentation of a line.
 * @typedef {object} LineIndent
 * @property {number} indent Column the text starts at, where a tab runs to the next multiple of 4.
 * @property {number} listColumn Column the content of the outermost list item the line is in starts
 * at, or `Infinity` if it’s not in a list item. The text of a continuation line starts at this
 * column or later, unlike that of the line with the marker.
 */

/**
 * Regular expression to match the marker of a list item, along with the whitespace around it.
 */
export const LIST_ITEM_REGEX = new RegExp(`^[ \\t]*${LIST_MARKER}[ \\t]+`);

/**
 * Get the column after the given start of a line.
 * @param {string} lineStart Start of a line, or a part of it.
 * @param {number} [startColumn] Column the part starts at.
 * @returns {number} Column.
 * @see https://spec.commonmark.org/0.31.2/#tabs
 */
export const getColumn = (lineStart, startColumn = 0) =>
  [...lineStart].reduce(
    (column, char) => column + (char === '\t' ? 4 - (column % 4) : 1),
    startColumn,
  );

/**
 * Measure the indentation of the given lines. The content of a fenced code block, which can have
 * lines that look like a list, is part of the same list item as its opening fence, if any.
 * @param {string[]} lines Lines of Markdown.
 * @returns {LineIndent[]} Indentation of each line.
 */
export const getLineIndents = (lines) => {
  const codeBlocks = getCodeBlocks(lines);
  let codeBlockIndex = 0;
  let listColumn = Infinity;

  return lines.map((line, index) => {
    while (codeBlocks[codeBlockIndex]?.end < index) {
      codeBlockIndex += 1;
    }

    const isCode = codeBlocks[codeBlockIndex]?.start < index;
    const indent = getColumn(/** @type {RegExpMatchArray} */ (line.match(/^[ \t]*/))[0]);

    // A blank line belongs to the list item if the line after it does
    if (!isCode && line.trim() && indent < listColumn) {
      const [marker] = line.match(LIST_ITEM_REGEX) ?? [];

      listColumn = marker ? getColumn(marker) : Infinity;
    }

    return { indent, listColumn };
  });
};
