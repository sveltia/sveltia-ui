/**
 * Indenting what’s in a list as it’s exported, where the editor can’t have it in the list.
 */

import {
  CODE_BLANK_LINE_PLACEHOLDER,
  CODE_LINE_PLACEHOLDER,
  CODE_TAB_PLACEHOLDER,
  PARAGRAPH_LINE_PLACEHOLDER,
} from '../placeholder-chars.js';
import { createHtmlBlockReader, interruptsParagraph } from './block-structure.js';
import { getCodeBlocks, splitLines } from './code-blocks.js';
import { getColumn, getIndent, getItemColumn, LEVEL_SIZE } from './columns.js';
import { FOOTNOTE_LABEL } from './syntax.js';

/**
 * List item that the next lines can be part of.
 * @typedef {object} OpenItem
 * @property {number} column Column its content starts at in the source.
 * @property {number} exportedColumn Column its content starts at once it’s exported.
 * @property {number} nestedColumn Column the markers of a list in it start at once it’s exported.
 * @property {number} number Number it has once it’s exported, or `NaN` for a bullet.
 * @property {boolean} isEmpty Whether it has no text.
 */

/**
 * Regular expression to match the marker of a list item the editor supports, capturing the marker
 * and the whitespace after it, before any text.
 */
const LIST_ITEM_REGEX = /^([-*+]|\d{1,9}\.)(?:([ \t]+)(?=\S)|[ \t]*$)/;
/**
 * Regular expression to match a thematic break, which can start like a list item.
 */
const THEMATIC_BREAK_REGEX = /^([-*])(?:[ \t]*\1){2,}[ \t]*$/;

/**
 * Regular expression to match the label of a footnote, which ends a list, unlike other text.
 */
export const FOOTNOTE_REGEX = new RegExp(`^${FOOTNOTE_LABEL}`);

/**
 * Regular expression to match a list item whose content can move: one with whitespace before it, or
 * a number that can change.
 */
const MOVABLE_ITEM_REGEX = /^(?:[ \t]+[-*+]|[ \t]*\d{1,9}\.)(?:[ \t]|$)/m;
/**
 * Regular expression source to match the placeholders before a line of an indented code block.
 */
const CODE_PLACEHOLDERS = `[${CODE_LINE_PLACEHOLDER}${CODE_BLANK_LINE_PLACEHOLDER}]*`;

/**
 * Regular expression to match what can’t be in an item in the editor: an indented line after a
 * blank one, a code block, or a line of one.
 */
const INDENTED_BLOCK_REGEX = new RegExp(
  [
    String.raw`\n[ \t]*\n[ \t]+\S`,
    `\\n${CODE_LINE_PLACEHOLDER}`,
    String.raw`\n[ \t]+(?:\x60{3}|~{3})`,
    // HTML, or a line after HTML or code at the start of an item
    String.raw`\n[ \t]+<`,
    String.raw`(?:[-*+]|\d\.)[ \t]+(?:<|\x60{3}|~{3}).*\n[ \t]+\S`,
  ].join('|'),
);

/**
 * Regular expression to match the placeholders before a line of an indented code block.
 */
const CODE_LINE_REGEX = new RegExp(`^${CODE_PLACEHOLDERS}`);
/**
 * Replace the indentation of a line.
 * @param {string} line Line.
 * @param {number} indent Number of columns.
 * @returns {string} Line.
 */
const setIndent = (line, indent) => `${' '.repeat(indent)}${line.trimStart()}`;

/**
 * Move a line of a fenced code block along with its fence. Any other whitespace is a part of the
 * code, like a tab.
 * @param {string} line Line.
 * @param {number} indent Column the fence starts at.
 * @param {number} newIndent Column it’s moved to.
 * @returns {string} Line.
 */
const moveCodeLine = (line, indent, newIndent) => {
  let length = 0;
  let column = 0;

  while (column < indent && /[ \t]/.test(line[length] ?? '')) {
    column = getColumn(line[length], column);
    length += 1;
  }

  // A line without the whitespace of the fence is moved as well, as it has to be in the item
  return length === line.length && column <= indent
    ? ''
    : `${' '.repeat(newIndent + Math.max(column - indent, 0))}${line.slice(length)}`;
};

/**
 * Indent the blocks after the first one in a list item, and the items of the same list, to where
 * they are once the list is exported. The editor has such a block below the list, and the items
 * after it as another list, so neither can be told to be nested in an item otherwise: the export
 * indents each level by 4 spaces, while 2 or 3 are common in the source. Any other list is left
 * alone, as the import reads it as it is. A list keeps its own indentation if there’s a block with
 * less right below it, which would be in the last item otherwise, or a footnote, which only some
 * renderers read; see `getListIndent()`.
 * @param {string} value Markdown string to process.
 * @param {Set<number>} [keptLists] Indexes of the first lines of such lists, once they’re known.
 * @returns {string} Processed Markdown string, with the same number of lines.
 */
export const indentListContent = (value, keptLists = undefined) => {
  if (!MOVABLE_ITEM_REGEX.test(value) || !INDENTED_BLOCK_REGEX.test(value)) {
    return value;
  }

  const lines = splitLines(value);
  const codeBlocks = new Map(getCodeBlocks(lines).map((block) => [block.start, block]));
  const result = [...lines];
  /** @type {OpenItem[]} */
  let items = [];
  /**
   * Last item at each level of the list in the editor, which ends at any other block.
   * @type {OpenItem[]}
   */
  let editorItems = [];
  /**
   * New lines of the current list by their index, which are used if it has a block other than the
   * items.
   * @type {Map<number, string>}
   */
  let changes = new Map();
  let hasBlock = false;
  let isAfterBlankLine = true;
  let isInBlock = false;
  /** Whether the line can be right after the last item, so the editor has it in the item. */
  let isInItem = false;
  /** Index of the line after the last fenced code block, which can’t go on with a paragraph. */
  let codeEnd = 0;
  /** Index of the first line of the current list. */
  let listStart = 0;
  /** Indentation the current list keeps. */
  let listIndent = 0;
  /** @type {Set<number>} */
  const foundLists = new Set();

  /**
   * End the current list.
   */
  const endList = () => {
    if (hasBlock) {
      changes.forEach((line, index) => {
        result[index] = line;
      });
    }

    items = [];
    editorItems = [];
    changes = new Map();
    hasBlock = false;
    isInBlock = false;
  };

  /**
   * Get the indentation of a block, or a line of one, in the innermost item it can be in. There’s
   * always one, as the block would end the list otherwise.
   * @param {number} indent Column it starts at.
   * @returns {number} New column.
   */
  const getBlockIndent = (indent) => {
    const { column, exportedColumn } = /** @type {OpenItem} */ (
      items.findLast((item) => item.column <= indent)
    );

    return exportedColumn <= indent && indent < exportedColumn + LEVEL_SIZE && indent - column < 4
      ? indent
      : exportedColumn + indent - column;
  };

  /**
   * Read a list item.
   * @param {number} index Index of its line.
   * @param {number} indent Column it starts at.
   * @param {RegExpMatchArray} match Match of its marker.
   */
  const readItem = (index, indent, [, marker, padding]) => {
    const depth = items.findLastIndex(({ column }) => column <= indent) + 1;

    if (!items.length) {
      listStart = index;
      listIndent = keptLists?.has(index) ? indent : 0;
    }

    const markerEnd = getColumn(marker, indent);
    const textColumn = getColumn(padding ?? ' ', markerEnd);
    const column = getItemColumn(markerEnd, textColumn);
    const typedNumber = Number.parseInt(marker, 10);
    // An item takes its number from the one before it
    const number = Number.isNaN(typedNumber) ? NaN : (editorItems[depth]?.number ?? NaN) + 1;
    const exportedNumber = Number.isNaN(number) ? typedNumber : number;
    const { length } = Number.isNaN(typedNumber) ? marker : `${exportedNumber}.`;
    // The marker of the item it’s in can be wider than a level
    const markerColumn = depth ? items[depth - 1].nestedColumn : listIndent;

    const item = {
      column,
      exportedColumn: markerColumn + length + column - markerEnd,
      nestedColumn: markerColumn + Math.max(LEVEL_SIZE, length + 1),
      number: exportedNumber,
      isEmpty: padding === undefined,
    };

    items.length = depth;
    items.push(item);
    editorItems.length = Math.min(depth, editorItems.length);
    editorItems[depth] = item;

    // Lexical needs a space after the marker
    const line = `${' '.repeat(listIndent + depth * LEVEL_SIZE)}${lines[index].trim()}${item.isEmpty ? ' ' : ''}`;

    if (line !== lines[index]) {
      changes.set(index, line);
    }

    // Unlike in a paragraph, the next lines have to be in the item
    isInBlock = createHtmlBlockReader().isInBlock(lines[index].trim().slice(marker.length).trim());
    hasBlock ||= isInBlock;
    isInItem = true;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const [codeMark] = /** @type {RegExpMatchArray} */ (lines[index].match(CODE_LINE_REGEX));
    const markedLine = lines[index].slice(codeMark.length);

    const [codeIndent] = /** @type {RegExpMatchArray} */ (
      markedLine.match(new RegExp(`^[ \\t${CODE_TAB_PLACEHOLDER}]*`))
    );

    const line = `${codeIndent.replaceAll(CODE_TAB_PLACEHOLDER, '\t')}${markedLine.slice(codeIndent.length)}`;
    const text = line.replace(/^[ \t]+/, '');
    const block = codeBlocks.get(index);
    const indent = getIndent(line);
    const isOutside = !items.length || indent < items[0].column;
    const { column = 0 } = items.findLast((item) => item.column <= indent) ?? {};
    const isTooDeep = indent - column > 3;
    const isItem = !codeMark && LIST_ITEM_REGEX.test(text) && !THEMATIC_BREAK_REGEX.test(text);

    // Any other whitespace, like a full-width space, is text
    if (!text) {
      isAfterBlankLine = true;
      isInBlock = false;
      isInItem = false;

      // There can’t be anything after a blank line in an empty item
      if (items.at(-1)?.isEmpty) {
        items.pop();
      }
    } else if (
      isItem &&
      !(isOutside && isTooDeep) &&
      // It would be the underline of a heading
      !(!isAfterBlankLine && !items.length && /^-[ \t]*$/.test(text))
    ) {
      readItem(index, indent, /** @type {RegExpMatchArray} */ (text.match(LIST_ITEM_REGEX)));
      isAfterBlankLine = false;

      // The editor has such a code block as text in the item
      if (block?.fence) {
        const { column: codeColumn, exportedColumn } = /** @type {OpenItem} */ (items.at(-1));

        for (let codeIndex = block.start + 1; codeIndex <= block.end; codeIndex += 1) {
          changes.set(codeIndex, moveCodeLine(lines[codeIndex], codeColumn, exportedColumn));
        }

        index = block.end;
        codeEnd = index + 1;
        // A line right after it is another block
        isInBlock = true;
      }
    } else if (isOutside) {
      // Any other line goes on in the paragraph
      if (
        items.length &&
        (block ||
          isAfterBlankLine ||
          codeEnd === index ||
          (!isTooDeep && (interruptsParagraph(line) || FOOTNOTE_REGEX.test(text))))
      ) {
        // Below a blank line, a footnote is a block like any other
        if (indent >= items[0].exportedColumn || (!isAfterBlankLine && FOOTNOTE_REGEX.test(text))) {
          foundLists.add(listStart);
        }

        endList();
      } else if (items.length && isItem) {
        // Lexical would take it for an item
        result[index] = `${PARAGRAPH_LINE_PLACEHOLDER}${text}`;
      }

      isAfterBlankLine = false;

      if (block) {
        index = block.end;
      }
    } else if (block?.fence) {
      const newIndent = getBlockIndent(indent);

      hasBlock = true;
      isAfterBlankLine = false;
      // A line right after it is another block
      isInBlock = true;
      isInItem = false;
      editorItems = [];

      if (newIndent !== indent) {
        for (let codeIndex = block.start; codeIndex <= block.end; codeIndex += 1) {
          changes.set(codeIndex, moveCodeLine(lines[codeIndex], indent, newIndent));
        }
      }

      index = block.end;
      codeEnd = index + 1;
    } else {
      // Any other line right after an item is a part of its paragraph
      if (isAfterBlankLine || isInBlock || codeMark || (!isTooDeep && interruptsParagraph(text))) {
        const { column: itemColumn, exportedColumn } = /** @type {OpenItem} */ (items.at(-1));

        // The lines of code move together
        const newIndent =
          codeMark && indent >= itemColumn
            ? exportedColumn + indent - itemColumn
            : getBlockIndent(indent);

        hasBlock = true;
        isInBlock = true;

        if (!isInItem || codeMark) {
          isInItem = false;
          editorItems = [];
        }

        if (newIndent !== indent) {
          changes.set(index, `${codeMark}${setIndent(line, newIndent)}`);
        }
      }

      isAfterBlankLine = false;
    }
  }

  endList();

  return !keptLists && foundLists.size ? indentListContent(value, foundLists) : result.join('\n');
};
