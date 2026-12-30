/**
 * Finding the lines of the HTML blocks in Markdown, which can be in a blockquote or a list item.
 */

import { createHtmlBlockReader } from './block-structure.js';
import { getCodeBlocks } from './code-blocks.js';
import { getColumn, getIndent } from './columns.js';
import { getBlockquoteLevel } from './syntax.js';

/**
 * Regular expression to match the markers of quotes and list items at the start of a line, and
 * the indentation.
 */
const CONTAINER_MARKERS_REGEX = /^(?:[ \t]*(?:>|[-+*](?=[ \t])|\d{1,9}[.)](?=[ \t])))*[ \t]*/;

/**
 * Find the lines that are in an HTML block, which can be in a blockquote or a list item, and then
 * ends with it.
 * @param {string[]} lines Lines.
 * @returns {{ isInBlock: boolean, isCertain: boolean }[]} Whether each line is in an HTML block,
 * and whether that’s certain, or only possible because of its indentation.
 */
export const findHtmlLines = (lines) => {
  // Lines after a fenced code block, which leaves no paragraph open, so any tag can start a block
  const linesAfterCode = new Set(
    getCodeBlocks(lines)
      .filter(({ fence, closed }) => fence && closed)
      .map(({ end }) => end + 1),
  );

  let reader = createHtmlBlockReader();
  /**
   * Where the current HTML block is: the number of quotes, and the column of the content of
   * the list item, or 0 out of a list.
   * @type {{ depth: number, column: number } | undefined}
   */
  let container;
  let isAfterBlankLine = false;
  // Whether the line can be in a list item, which takes in the indentation
  let isInList = false;
  // Column of the content of the last list item
  let listColumn = 0;
  // Whether the lines since the start of the HTML block are certainly in it
  let isCertain = true;

  return lines.map((line, index) => {
    const [markers] = /** @type {RegExpMatchArray} */ (line.match(CONTAINER_MARKERS_REGEX));
    const depth = getBlockquoteLevel(markers);
    const isListItem = /[^\s>]/.test(markers);

    // A line without indentation after a blank line is out of the list
    isInList =
      isListItem || (isInList && (!line.trim() || !isAfterBlankLine || /^[ \t>]/.test(line)));

    if (container) {
      const { depth: blockDepth, column } = container;

      // What’s in the block, where a list marker is text
      const content = line.replace(/^(?:[ \t]*>)*/, (quotes) =>
        quotes.split('>').slice(blockDepth).join('>'),
      );

      const isBlankLine = !content.trim();
      const indent = getIndent(content);

      const isOutside =
        depth < blockDepth ||
        // Any other line with less indentation may be read as a part of the item
        (!isBlankLine && indent < column && (isListItem || isAfterBlankLine));

      if (!isOutside) {
        const isInBlock = reader.isInBlock(content);

        container = reader.isOpen() ? container : undefined;
        isAfterBlankLine = isBlankLine;
        isCertain &&= isBlankLine || indent >= column;

        return { isInBlock, isCertain };
      }
    }

    // A paragraph doesn’t go on in a new list item
    if (container || isListItem || linesAfterCode.has(index)) {
      reader = createHtmlBlockReader();
    }

    // Four or more columns of indentation out of a list make an indented code block, or a line of
    // the paragraph above
    const [indent] = /** @type {RegExpMatchArray} */ (markers.match(/[ \t]*$/));
    const content = line.slice(markers.length - (isInList ? 0 : indent.length));
    const isInBlock = reader.isInBlock(content);
    const column = getColumn(markers.replace(/^.*>/, ''));

    // The block would be indented code with too much indentation in the item
    isCertain = isListItem ? indent.length < 5 : !isInList || column - listColumn < 4;
    listColumn = isListItem ? column : listColumn;
    container = reader.isOpen() ? { depth, column: isListItem ? column : 0 } : undefined;
    isAfterBlankLine = !content.trim();

    return { isInBlock, isCertain };
  });
};

/**
 * Check if a list item ends within an HTML block, so what’s nested in the item right below it would
 * be raw HTML without a blank line in between.
 * @param {string[]} lines Lines of the item, starting with the marker.
 * @returns {boolean} Result.
 */
export const endsInHtmlBlock = (lines) => {
  const [marker] = /** @type {RegExpMatchArray} */ (lines[0].match(CONTAINER_MARKERS_REGEX));

  return !!findHtmlLines([...lines, `${' '.repeat(marker.length)}a`]).at(-1)?.isInBlock;
};
