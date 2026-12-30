/**
 * Joining a list item whose content starts on the next line, which Lexical can’t read.
 */

import { getCodeBlocks, splitLines } from './code-blocks.js';
import { getColumn, getIndent, getItemColumn } from './columns.js';
import { findHtmlLines } from './html-lines.js';
import { LIST_MARKER, MARKER_END, THEMATIC_BREAK } from './syntax.js';

/**
 * Regular expression to match a line with nothing but the marker of a list item, capturing the
 * indentation, the marker and the whitespace after it.
 */
const EMPTY_ITEM_REGEX = new RegExp(`^([ \\t]*)(${LIST_MARKER})([ \\t]*)$`);
/**
 * Regular expression to match the start of a list item, capturing the indentation, the marker and
 * the whitespace after it.
 */
const ITEM_REGEX = new RegExp(`^([ \\t]*)(${LIST_MARKER})${MARKER_END}([ \\t]*)`);

/**
 * Regular expression to match a line that can’t be put after a marker: a list item, whose marker
 * the editor would take for text, or a thematic break.
 */
const UNMOVABLE_LINE_REGEX = new RegExp(
  `^[ \\t]*(?:${LIST_MARKER}${MARKER_END}|${THEMATIC_BREAK})`,
);

/**
 * Regular expression to match text that would become a check box after a marker, which it isn’t on
 * the next line.
 */
const CHECK_BOX_REGEX = /^\[[ \txX]\](?=[ \t]|$)/;
/**
 * Regular expression to match the start of HTML or a fenced code block.
 */
const BLOCK_START_REGEX = /^[ \t]*(?:<|`{3}|~{3})/;

/**
 * Put the content of a list item that starts on the line after its marker, like `-\n  <p>`, on the
 * line of the marker. Lexical takes the item for an empty one, so the content would no longer be in
 * it once it’s exported, which can also turn the lines below into something else. Text right below
 * a marker without any whitespace is left alone, as the editor keeps it as written.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string, which has fewer lines if there’s such an item.
 */
export const joinEmptyItems = (value) => {
  if (!new RegExp(EMPTY_ITEM_REGEX, 'm').test(value)) {
    return value;
  }

  const lines = splitLines(value);
  const codeBlocks = getCodeBlocks(lines);
  const htmlLines = value.includes('<') ? findHtmlLines(lines) : [];
  /** @type {Set<number>} */
  const joinedLines = new Set();
  /**
   * Columns the content of the current list items starts at.
   * @type {number[]}
   */
  let columns = [];
  let isAfterBlankLine = true;
  let blockIndex = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    while (codeBlocks[blockIndex]?.end < index) {
      blockIndex += 1;
    }

    const block = codeBlocks[blockIndex]?.start <= index ? codeBlocks[blockIndex] : undefined;
    const isBlank = !line.trim();
    const indent = getIndent(line);

    if (!isBlank && isAfterBlankLine) {
      columns = columns.filter((column) => column <= indent);
    }

    const parentColumn = columns.findLast((column) => column <= indent) ?? 0;
    const paragraphColumn = columns.at(-1) ?? 0;

    const [, , marker, padding = ''] =
      (!htmlLines[index]?.isInBlock && indent - parentColumn < 4 && line.match(ITEM_REGEX)) || [];

    if (marker) {
      const markerEnd = indent + marker.length;
      const isEmpty = EMPTY_ITEM_REGEX.test(line);
      const column = getItemColumn(markerEnd, getColumn(padding, markerEnd), isEmpty);
      const nextLine = lines[index + 1] ?? '';
      const nextIndent = getIndent(nextLine);
      const nextBlock = codeBlocks[blockIndex];
      const startsCode = !!nextBlock?.fence && nextBlock.start === index + 1;

      // An empty item can’t interrupt a paragraph, where a `-` underlines a heading
      if (
        isEmpty &&
        !block &&
        // The editor has such a list as text, but not a code block in it, unless the marker goes on
        // in the text above or is escaped because of its indentation
        (!marker.endsWith(')') || (startsCode && isAfterBlankLine && indent === parentColumn)) &&
        (isAfterBlankLine || indent < paragraphColumn) &&
        nextLine.trim() &&
        nextIndent >= column &&
        nextIndent < column + 4 &&
        (padding || BLOCK_START_REGEX.test(nextLine)) &&
        !UNMOVABLE_LINE_REGEX.test(nextLine)
      ) {
        const offset = nextIndent - column;

        lines[index] = `${line.trimEnd()} ${nextLine.trimStart().replace(CHECK_BOX_REGEX, '\\$&')}`;
        joinedLines.add(index + 1);

        // The code moves along with its fence
        if (startsCode && offset) {
          for (let codeIndex = nextBlock.start + 1; codeIndex <= nextBlock.end; codeIndex += 1) {
            const { length } = /** @type {RegExpMatchArray} */ (lines[codeIndex].match(/^ */))[0];

            lines[codeIndex] = lines[codeIndex].slice(
              Math.min(Math.max(length - column, 0), offset),
            );
          }
        }

        index += 1;
      }

      columns = [...columns.filter((itemColumn) => itemColumn <= indent), column];
    }

    // There’s no list item in a code block, other than on its first line
    if (block?.fence) {
      index = block.end;
    }

    isAfterBlankLine = isBlank;
  }

  return joinedLines.size
    ? lines.filter((_line, index) => !joinedLines.has(index)).join('\n')
    : value;
};
