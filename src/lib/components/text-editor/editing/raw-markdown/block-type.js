/**
 * Getting and changing the type of the blocks in the Markdown source.
 */

import { findCodeBlocks } from '../../conversion/markdown/code-blocks.js';
import {
  ATX_HEADING_MARKER,
  BULLET_LIST_MARKER,
  LIST_MARKER,
  ORDERED_LIST_DELIMITER,
  ORDERED_LIST_NUMBER,
} from '../../conversion/markdown/syntax.js';
import { TASK_LIST_ITEM_REGEX } from '../../conversion/transformers/task-list.js';
import { readListLines } from './list-lines.js';
import { getLineRange, getStartLineIndex } from './state.js';

/**
 * @import { TextEditorBlockType } from '#lib/typedefs.js';
 * @import { CodeBlock } from '../../conversion/markdown/code-blocks.js';
 * @import { RawTextEdit, RawTextState } from './state.js';
 */

/**
 * Prefix of a heading, list item or blockquote line, including the check box of a task list item,
 * which can only be one or two spaces after the marker; see `TASK_LIST_ITEM_REGEX`.
 */
const BLOCK_PREFIX_REGEX = new RegExp(
  `^(?:${ATX_HEADING_MARKER}[ \\t]+|>[ \\t]?|` +
    `${BULLET_LIST_MARKER}(?:[ \\t]{1,2}\\[[ xX]\\][ \\t]+|[ \\t]+)|` +
    `${ORDERED_LIST_NUMBER}${ORDERED_LIST_DELIMITER}[ \\t]+)`,
);

/**
 * Start of a heading line, capturing the marker.
 */
const HEADING_LINE_REGEX = new RegExp(`^(${ATX_HEADING_MARKER})[ \\t]`);
/**
 * Start of a bulleted list item line.
 */
const BULLET_LIST_LINE_REGEX = new RegExp(`^${BULLET_LIST_MARKER}[ \\t]`);

/**
 * Start of a numbered list item line.
 */
const ORDERED_LIST_LINE_REGEX = new RegExp(
  `^${ORDERED_LIST_NUMBER}${ORDERED_LIST_DELIMITER}[ \\t]`,
);

/**
 * Opening fence of a code block that starts right after the marker of a list item, like `- ~~~`.
 */
const LIST_ITEM_FENCE_REGEX = new RegExp(`^[ \\t]*${LIST_MARKER}[ \\t]`);

/**
 * Find the fenced code block the given line is in, matching the fences the same way the rich text
 * editor imports the Markdown. A code block in a list item, like `- ~~~`, isn’t returned, as its
 * fence line also holds the list marker, which would be lost when leaving the block, so its lines
 * are edited like any other.
 * @param {string[]} lines All the lines.
 * @param {number} lineIndex Index of the line.
 * @returns {CodeBlock | undefined} Code block, or `undefined` if the line is not in a code block.
 */
const findCodeBlock = (lines, lineIndex) => {
  const block = findCodeBlocks(lines).find(
    ({ start, end }) => start <= lineIndex && lineIndex <= end,
  );

  return block && !LIST_ITEM_FENCE_REGEX.test(lines[block.start]) ? block : undefined;
};

/**
 * Get the type of the block where the selection starts.
 * @param {RawTextState} state Current state.
 * @param {object} [options] Options.
 * @param {boolean} [options.hasTaskList] Whether the task list button is enabled, which it isn’t
 * by default. Without it, a task list item is a bulleted list item, as the rich text editor imports
 * it.
 * @returns {TextEditorBlockType} Block type.
 */
export const getBlockType = (state, { hasTaskList = false } = {}) => {
  const lines = state.value.split('\n');
  const lineIndex = getStartLineIndex(state);
  const line = lines[lineIndex];

  if (findCodeBlock(lines, lineIndex)) {
    return 'code-block';
  }

  const { isItem, depth, indent } = readListLines(lines.slice(0, lineIndex + 1))[lineIndex];
  // Indentation is only allowed for a nested list item
  const text = isItem && depth ? line.slice(indent.length) : line;
  const [, hashes] = line.match(HEADING_LINE_REGEX) ?? [];

  if (hashes) {
    return /** @type {TextEditorBlockType} */ (`heading-${hashes.length}`);
  }

  if (hasTaskList && TASK_LIST_ITEM_REGEX.test(text)) {
    return 'task-list';
  }

  if (BULLET_LIST_LINE_REGEX.test(text)) {
    return 'bulleted-list';
  }

  if (ORDERED_LIST_LINE_REGEX.test(text)) {
    return 'numbered-list';
  }

  if (line.startsWith('>')) {
    return 'blockquote';
  }

  return 'paragraph';
};

/**
 * Create a function to get the prefix for each line of the given block type. It has to be called
 * for the lines in order, as it numbers the list items.
 * @param {TextEditorBlockType} type Block type.
 * @returns {(line: string, depth: number) => string} Function that takes the content of a line
 * without the prefix, and the number of list items the line is nested in.
 */
const createPrefixGetter = (type) => {
  const [, level] = type.match(/^heading-(\d)$/) ?? [];
  /**
   * Number of the last numbered item at each depth.
   * @type {number[]}
   */
  const counters = [];

  return (line, depth) => {
    if (level) {
      return line.trim() ? `${'#'.repeat(Number(level))} ` : '';
    }

    if (type === 'bulleted-list') {
      return line.trim() ? '- ' : '';
    }

    if (type === 'task-list') {
      return line.trim() ? '- [ ] ' : '';
    }

    if (type === 'numbered-list') {
      if (!line.trim()) {
        return '';
      }

      // A list nested in this item starts over
      counters.length = depth + 1;
      counters[depth] = (counters[depth] ?? 0) + 1;

      return `${counters[depth]}. `;
    }

    if (type === 'blockquote') {
      return line.trim() ? '> ' : '>';
    }

    return '';
  };
};

/**
 * Leave a code block by removing its fences, then change the type of the selected lines.
 * @param {RawTextState} state Current state.
 * @param {string[]} lines All the lines.
 * @param {CodeBlock} codeBlock Code block.
 * @param {TextEditorBlockType} type New block type.
 * @returns {RawTextEdit} Edit.
 */
const leaveCodeBlock = ({ start, end }, lines, codeBlock, type) => {
  const { start: open, end: close, closed } = codeBlock;
  const blockStart = lines.slice(0, open).join('\n').length + (open ? 1 : 0);
  const blockEnd = blockStart + lines.slice(open, close + 1).join('\n').length;
  // The last line of an unclosed block is code, not a closing fence
  const content = lines.slice(open + 1, closed ? close : close + 1).join('\n');
  const contentStart = blockStart + lines[open].length + 1;
  /**
   * Map a position in the whole value to one in the content.
   * @param {number} position Position.
   * @returns {number} Position in the content.
   */
  const map = (position) => Math.min(Math.max(position - contentStart, 0), content.length);
  // eslint-disable-next-line no-use-before-define -- the two call each other
  const edit = setBlockType({ value: content, start: map(start), end: map(end) }, type);

  return {
    start: blockStart,
    end: blockEnd,
    text: `${content.slice(0, edit.start)}${edit.text}${content.slice(edit.end)}`,
    selectionStart: blockStart + edit.selectionStart,
    selectionEnd: blockStart + edit.selectionEnd,
  };
};

/**
 * Change the type of the blocks covered by the selection.
 * @param {RawTextState} state Current state.
 * @param {TextEditorBlockType} type New block type.
 * @returns {RawTextEdit} Edit.
 */
export const setBlockType = (state, type) => {
  const { value, start, end } = state;
  const lines = value.split('\n');
  const firstIndex = getStartLineIndex(state);
  const codeBlock = findCodeBlock(lines, firstIndex);

  if (codeBlock) {
    return leaveCodeBlock(state, lines, codeBlock, type);
  }

  const { lineStart, lineEnd } = getLineRange(state);
  const oldLines = value.slice(lineStart, lineEnd).split('\n');

  if (type === 'code-block') {
    const text = `\`\`\`\n${oldLines.join('\n')}\n\`\`\``;

    return {
      start: lineStart,
      end: lineEnd,
      text,
      selectionStart: start + 4,
      selectionEnd: end + 4,
    };
  }

  const isListType = type.endsWith('-list');
  const getPrefix = createPrefixGetter(type);
  const listLines = readListLines(lines);
  const lastIndex = firstIndex + oldLines.length - 1;
  /**
   * New content columns of the list items, by line index.
   * @type {Map<number, number>}
   */
  const contentColumns = new Map();
  /** @type {string[]} */
  const newLines = [];
  let changedCount = oldLines.length;
  let oldLineStart = lineStart;
  let offset = 0;
  let selectionStart = start;
  let selectionEnd = end;

  for (let index = firstIndex; index < lines.length; index += 1) {
    const line = lines[index];
    const { indent, column, isItem, parent, depth, contentColumn } = listLines[index];
    const isSelected = index <= lastIndex;

    // Lines after the selection only change along with the list item they’re in
    if (!isSelected && parent === -1 && line.trim()) {
      break;
    }

    const oldParentColumn = listLines[parent]?.contentColumn;
    const parentColumn = contentColumns.get(parent) ?? oldParentColumn;
    // A later paragraph of a list item stays one as the item becomes another type of list
    const isContinuation = isListType && !isItem && parent !== -1 && column >= oldParentColumn;
    const isPrefixed = isSelected && !isContinuation;
    let newColumn = column;

    // Keep the line nested in its item, whose marker may now be wider or narrower. Any other
    // selected line that isn’t an item is left to get its prefix at the start
    if (parent !== -1 && line.trim() && (isItem || (!isPrefixed && column >= oldParentColumn))) {
      newColumn = isItem
        ? Math.min(Math.max(column, parentColumn), parentColumn + 3)
        : column - oldParentColumn + parentColumn;
    }

    const newIndent = newColumn === column ? indent : ' '.repeat(newColumn);
    // The indentation of a list item is kept apart from its prefix
    const oldIndentLength = isItem || !isPrefixed ? indent.length : 0;
    const newIndentLength = isItem || !isPrefixed ? newIndent.length : 0;
    const rest = line.slice(oldIndentLength);
    const [oldPrefix = ''] = (isPrefixed && rest.match(BLOCK_PREFIX_REGEX)) || [];
    const content = rest.slice(oldPrefix.length);
    const newPrefix = isPrefixed ? getPrefix(content, isItem ? depth : 0) : '';
    const newLine = `${newIndent.slice(0, newIndentLength)}${newPrefix}${content}`;

    if (isItem) {
      let newContentColumn = contentColumn;

      if (!isSelected) {
        newContentColumn += newColumn - column;
      } else if (isListType && newPrefix) {
        // The check box of a task list item is part of its content
        newContentColumn = newColumn + (type === 'numbered-list' ? newPrefix.length : 2);
      }

      contentColumns.set(index, newContentColumn);
    }

    if (isSelected) {
      const oldContentStart = oldLineStart + oldIndentLength + oldPrefix.length;
      const oldLineEnd = oldLineStart + line.length;
      const newContentStart = oldLineStart + offset + newIndentLength + newPrefix.length;
      /**
       * Map a position on the old line to the new line, keeping it after the prefix.
       * @param {number} position Position.
       * @returns {number} New position.
       */
      const map = (position) => newContentStart + Math.max(position - oldContentStart, 0);

      if (start >= oldLineStart && start <= oldLineEnd) {
        selectionStart = map(start);
      }

      if (end >= oldLineStart && end <= oldLineEnd) {
        selectionEnd = map(end);
      }

      offset += newLine.length - line.length;
    }

    newLines.push(newLine);

    if (newLine !== line) {
      changedCount = Math.max(changedCount, newLines.length);
    }

    oldLineStart += line.length + 1;
  }

  // The selection may end on the next line, which keeps its prefix, but is still shifted
  if (end > lineEnd) {
    selectionEnd = end + offset;
  }

  const oldText = lines.slice(firstIndex, firstIndex + changedCount).join('\n');

  return {
    start: lineStart,
    end: lineStart + oldText.length,
    text: newLines.slice(0, changedCount).join('\n'),
    selectionStart,
    selectionEnd: Math.max(selectionStart, selectionEnd),
  };
};
