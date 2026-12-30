/**
 * Measuring whitespace, and where the content of a list item or a footnote starts.
 */

import { PARAGRAPH_LINE_PLACEHOLDER } from '../placeholder-chars.js';

/**
 * Number of columns Lexical indents each level of a list by.
 */
export const LEVEL_SIZE = 4;
/**
 * Column the content of a footnote starts at in what it’s in.
 */
export const FOOTNOTE_COLUMN = 4;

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
 * Get the column the text of a line starts at. The placeholder of a line in a paragraph doesn’t
 * count.
 * @param {string} line Line.
 * @returns {number} Column, which is that of the end if the line is blank.
 */
export const getIndent = (line) => {
  const text = line.startsWith(PARAGRAPH_LINE_PLACEHOLDER) ? line.slice(1) : line;

  return getColumn(text.slice(0, text.search(/[^ \t]|$/)));
};

/**
 * Get the column the content of a list item starts at. More than four columns of whitespace after
 * the marker are a part of the content, which is then indented code.
 * @param {number} markerEnd Column after the marker.
 * @param {number} textColumn Column the text after the marker starts at.
 * @param {boolean} [isEmpty] Whether there’s nothing after the marker.
 * @returns {number} Column.
 * @see https://spec.commonmark.org/0.31.2/#list-items
 */
export const getItemColumn = (markerEnd, textColumn, isEmpty = false) =>
  isEmpty || textColumn - markerEnd > 4 ? markerEnd + 1 : textColumn;
