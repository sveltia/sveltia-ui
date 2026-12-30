/**
 * Markdown editing helpers for the plain text mode of the text editor, where the toolbar buttons
 * edit the Markdown source in the `<textarea>` instead of Lexical nodes. Everything here is pure: a
 * function takes a value, along with the selection or caret position, and returns a result without
 * touching the DOM, like the edit to apply. See `raw-text-area.js` for the functions that work on
 * the `<textarea>` itself.
 */

import { findCodeBlocks } from '../conversion/markdown/code-blocks.js';
import { getColumn } from '../conversion/markdown/columns.js';
import {
  ATX_HEADING_MARKER,
  BULLET_LIST_MARKER,
  LIST_MARKER,
  matchCodeSpan,
  ORDERED_LIST_DELIMITER,
  ORDERED_LIST_NUMBER,
  THEMATIC_BREAK,
  WHITESPACE_OR_PUNCTUATION_REGEX,
} from '../conversion/markdown/syntax.js';
import { TASK_LIST_ITEM_REGEX } from '../conversion/transformers/task-list.js';

/**
 * @import {
 * TextEditorBlockType,
 * TextEditorFormatType,
 * } from '#lib/typedefs.js';
 * @import { CodeBlock } from '../conversion/markdown/code-blocks.js';
 */

/**
 * Current value and selection of the `<textarea>`.
 * @typedef {object} RawTextState
 * @property {string} value Value.
 * @property {number} start Selection start.
 * @property {number} end Selection end.
 */

/**
 * Edit to apply to the `<textarea>`: replace the text between `start` and `end` with `text`, then
 * select the text between `selectionStart` and `selectionEnd`, which are offsets in the new value.
 * @typedef {object} RawTextEdit
 * @property {number} start Start of the range to replace.
 * @property {number} end End of the range to replace.
 * @property {string} text Replacement text.
 * @property {number} selectionStart New selection start.
 * @property {number} selectionEnd New selection end.
 */

/**
 * Markdown markers for the inline formats. Markdown has no syntax for underline.
 * @type {Record<Exclude<TextEditorFormatType, 'underline'>, string>}
 */
const INLINE_MARKERS = {
  bold: '**',
  italic: '_',
  strikethrough: '~~',
  code: '`',
};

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
 * Everything before the text of a line: indentation, and the markers of quotes, headings, list
 * items and task list items, which can be nested. Inline markers only work after them.
 */
const LINE_PREFIX_REGEX = new RegExp(
  `^(?:[ \\t]*(?:>|${ATX_HEADING_MARKER}(?=[ \\t])|` +
    `${BULLET_LIST_MARKER}(?=[ \\t])(?:[ \\t]{1,2}\\[[ xX]\\](?=[ \\t]))?|` +
    `${ORDERED_LIST_NUMBER}${ORDERED_LIST_DELIMITER}(?=[ \\t])))*[ \\t]*`,
);

/**
 * Thematic break, whose characters look like list markers or inline markers.
 */
const THEMATIC_BREAK_LINE_REGEX = new RegExp(`^[ \\t]*${THEMATIC_BREAK}`);
/**
 * Marker of a list item after its indentation, with the whitespace after it.
 */
const LIST_ITEM_START_REGEX = new RegExp(`^${LIST_MARKER}(?:[ \\t]+|$)`);

/**
 * Split the given text into its leading whitespace, content and trailing whitespace.
 * @param {string} text Text.
 * @returns {[leading: string, content: string, trailing: string]} Parts of the text.
 */
const splitSurroundingWhitespace = (text) => {
  const [, leading, content, trailing] = /** @type {RegExpMatchArray} */ (
    text.match(/^(\s*)([\s\S]*?)(\s*)$/)
  );

  return [leading, content, trailing];
};

/**
 * Get the range of the full lines covered by the selection.
 * @param {RawTextState} state Current state.
 * @returns {{ lineStart: number, lineEnd: number }} Start of the first line and end of the last
 * line, excluding the line break.
 */
const getLineRange = ({ value, start, end }) => {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  // Ignore a selection that ends at the very start of a line, like a triple-clicked line
  const lastIndex = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const lineEndIndex = value.indexOf('\n', lastIndex);

  return { lineStart, lineEnd: lineEndIndex === -1 ? value.length : lineEndIndex };
};

/**
 * Get the index of the line where the selection starts.
 * @param {RawTextState} state Current state.
 * @returns {number} Line index.
 */
const getStartLineIndex = ({ value, start }) => value.slice(0, start).split('\n').length - 1;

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
const readListLines = (lines) => {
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
 * Inline format markers that are a pair, like the two `**` in `**bold**`, or a code span.
 * @typedef {object} MarkerPair
 * @property {number} from Start of the opening run of characters.
 * @property {number} contentFrom End of the opening run.
 * @property {number} contentTo Start of the closing run.
 * @property {number} to End of the closing run.
 */

/**
 * Check if a run of marker characters of the given length has the marker in it. A run of `***` is
 * both italic and bold, while `__` is bold rather than italic twice.
 * @param {number} runLength Length of the run.
 * @param {string} marker Marker.
 * @returns {boolean} Result.
 */
const hasMarker = (runLength, marker) =>
  marker.length === 1 ? runLength % 2 === 1 : runLength >= marker.length;

/**
 * Find the pairs of the given marker in a line, skipping escaped characters and code spans, where
 * the markers are text.
 * @param {string} text Text of the line.
 * @param {string} marker Marker.
 * @returns {MarkerPair[]} Pairs.
 */
const findMarkerPairs = (text, marker) => {
  /** @type {MarkerPair[]} */
  const pairs = [];
  /** @type {{ from: number, contentFrom: number }[]} */
  const openers = [];
  let index = 0;

  while (index < text.length) {
    const char = text[index];

    if (char === '\\') {
      index += 2;
    } else if (char === '`') {
      const { runLength, span } = matchCodeSpan(text, index);
      const to = index + (span?.length ?? runLength);

      if (span && marker === '`') {
        pairs.push({
          from: index,
          contentFrom: index + runLength,
          contentTo: to - runLength,
          to,
        });
      }

      index = to;
    } else if (char === marker[0]) {
      let to = index + 1;

      while (text[to] === char) {
        to += 1;
      }

      if (hasMarker(to - index, marker)) {
        const before = text[index - 1] ?? ' ';
        const after = text[to] ?? ' ';
        const isBeforeEdge = WHITESPACE_OR_PUNCTUATION_REGEX.test(before);
        const isAfterEdge = WHITESPACE_OR_PUNCTUATION_REGEX.test(after);
        const isLeft = !/\s/.test(after) && (!isAfterEdge || isBeforeEdge);
        const isRight = !/\s/.test(before) && (!isBeforeEdge || isAfterEdge);
        // An underscore within a word is text
        const canOpen = isLeft && (char !== '_' || !isRight || isBeforeEdge);
        const canClose = isRight && (char !== '_' || !isLeft || isAfterEdge);
        const opener = canClose ? openers.pop() : undefined;

        if (opener) {
          pairs.push({ ...opener, contentTo: index, to });
        } else if (canOpen) {
          openers.push({ from: index, contentFrom: to });
        }
      }

      index = to;
    } else {
      index += 1;
    }
  }

  return pairs;
};

/**
 * Check if the content of a code span has a space at both ends that isn’t part of the code. One
 * regular expression for all of it would take quadratic time on a long code span.
 * @param {string} text Content of the code span.
 * @returns {boolean} Result.
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
const isPaddedCode = (text) => text.startsWith(' ') && text.endsWith(' ') && /[^ ]/.test(text);

/**
 * Change to make to a line to toggle an inline format.
 * @typedef {object} InlineChange
 * @property {number} from Start of the range to replace.
 * @property {number} to End of the range to replace.
 * @property {string} text Replacement text.
 * @property {number} selectFrom Start of the text to select within the replacement.
 * @property {number} selectTo End of the text to select within the replacement.
 */

/**
 * Plan how to toggle an inline format on the selected part of a line.
 * @param {string} line Line.
 * @param {number} start Selection start within the line, which can be before or after it.
 * @param {number} end Selection end within the line.
 * @param {string} marker Marker.
 * @returns {{ remove?: InlineChange, add: InlineChange } | undefined} Changes to remove the format,
 * if the selected text has it, and to add it, or `undefined` if there’s no text to format.
 */
const planInlineFormat = (line, start, end, marker) => {
  const [prefix] = /** @type {RegExpMatchArray} */ (line.match(LINE_PREFIX_REGEX));
  const selectionFrom = Math.max(start, prefix.length);

  const [leading, content] = splitSurroundingWhitespace(
    line.slice(selectionFrom, Math.max(selectionFrom, Math.min(end, line.length))),
  );

  if (!content || THEMATIC_BREAK_LINE_REGEX.test(line)) {
    return undefined;
  }

  const from = selectionFrom + leading.length;
  const to = from + content.length;
  const { length } = marker;

  const pairs = findMarkerPairs(line.slice(prefix.length), marker).map((pair) => ({
    from: pair.from + prefix.length,
    contentFrom: pair.contentFrom + prefix.length,
    contentTo: pair.contentTo + prefix.length,
    to: pair.to + prefix.length,
  }));

  /**
   * Get the length of the markers of a pair, which for a code span is the whole run of backticks.
   * @param {MarkerPair} pair Pair.
   * @returns {number} Length.
   */
  const getMarkerLength = (pair) => (marker === '`' ? pair.contentFrom - pair.from : length);
  /**
   * Check if the pair is at least partly in the given range.
   * @param {MarkerPair} pair Pair.
   * @param {number} rangeFrom Start of the range.
   * @param {number} rangeTo End of the range.
   * @returns {boolean} Result.
   */
  const overlaps = (pair, rangeFrom, rangeTo) => pair.from < rangeTo && pair.to > rangeFrom;

  /**
   * Make the change that leaves an already formatted range as it is.
   * @param {InlineChange} remove Change that removes the format.
   * @param {number} markerLength Length of the markers.
   * @returns {{ remove: InlineChange, add: InlineChange }} Changes.
   */
  const formatted = (remove, markerLength) => ({
    remove,
    add: {
      from: remove.from,
      to: remove.to,
      text: line.slice(remove.from, remove.to),
      selectFrom: remove.selectFrom + markerLength,
      selectTo: remove.selectTo + markerLength,
    },
  });

  // Markers around the whole text, whether they’re selected or not
  const outer = pairs.find(
    (pair) =>
      pair.from <= from && from <= pair.contentFrom && pair.contentTo <= to && to <= pair.to,
  );

  if (outer) {
    const markerLength = getMarkerLength(outer);
    let text = line.slice(outer.from + markerLength, outer.to - markerLength);

    // The spaces that keep backticks apart from those of a code span aren’t part of the code
    if (marker === '`' && isPaddedCode(text)) {
      text = text.slice(1, -1);
    }

    // What’s left of a run like `***` isn’t selected
    const rest = outer.contentFrom - outer.from - markerLength;

    return formatted(
      { from: outer.from, to: outer.to, text, selectFrom: rest, selectTo: text.length - rest },
      markerLength,
    );
  }

  // Markers that are no pair, like underscores within a word, can still be removed
  if (!pairs.some((pair) => overlaps(pair, from, to))) {
    /**
     * Check if there’s the marker at the end of the first text and the start of the second.
     * @param {string} before First text.
     * @param {string} after Second text.
     * @returns {boolean} Result.
     */
    const isBetween = (before, after) =>
      [before, [...after].reverse().join('')].every((text) => {
        let count = 0;

        while (text[text.length - count - 1] === marker[0]) {
          count += 1;
        }

        return hasMarker(count, marker);
      });

    if (isBetween(line.slice(0, from), line.slice(to))) {
      const change = { from: from - length, to: to + length, text: content };

      return formatted({ ...change, selectFrom: 0, selectTo: content.length }, length);
    }

    // The markers are selected along with the text
    if (
      content.length >= length * 2 &&
      content.startsWith(marker) &&
      content.endsWith(marker) &&
      isBetween(content, content)
    ) {
      const text = content.slice(length, -length);

      return formatted({ from, to, text, selectFrom: 0, selectTo: text.length }, length);
    }
  }

  // Take in any pair the selection cuts into, and replace the markers in the range with one pair.
  // Pairs only nest, so one that the wider range reaches is within one of these
  const cutPairs = pairs.filter((pair) => overlaps(pair, from, to));
  const wrapFrom = cutPairs.reduce((min, pair) => Math.min(min, pair.from), from);
  const wrapTo = cutPairs.reduce((max, pair) => Math.max(max, pair.to), to);

  const markers = new Set(
    pairs
      .filter((pair) => overlaps(pair, wrapFrom, wrapTo))
      .flatMap((pair) => {
        const run = Array.from({ length: getMarkerLength(pair) }, (_, offset) => [
          pair.from + offset,
          pair.to - offset - 1,
        ]).flat();

        // The spaces that keep backticks apart from those of a code span aren’t part of the code
        const isPadded =
          marker === '`' && isPaddedCode(line.slice(pair.contentFrom, pair.contentTo));

        return isPadded ? [...run, pair.contentFrom, pair.contentTo - 1] : run;
      }),
  );

  const body = Array.from({ length: wrapTo - wrapFrom }, (_, offset) => wrapFrom + offset)
    .filter((index) => !markers.has(index))
    .map((index) => line[index])
    .join('');

  let fence = marker;
  let padding = '';

  // Backticks in code need a fence of another length, and a space if they’re at an end
  if (marker === '`' && body.includes('`')) {
    const runs = new Set((body.match(/`+/g) ?? []).map((run) => run.length));

    while (runs.has(fence.length)) {
      fence += '`';
    }

    padding = body.startsWith('`') || body.endsWith('`') ? ' ' : '';
  }

  const text = `${fence}${padding}${body}${padding}${fence}`;
  const selectFrom = fence.length + padding.length;

  return {
    add: { from: wrapFrom, to: wrapTo, text, selectFrom, selectTo: text.length - selectFrom },
  };
};

/**
 * Wrap the selection with the Markdown markers of the given inline format, or unwrap it if it’s
 * already formatted. Each selected line is formatted separately, after its block prefix, like a
 * list marker. Without a selection, the markers are inserted with the caret in between.
 * @param {RawTextState} state Current state.
 * @param {Exclude<TextEditorFormatType, 'underline'>} type Format type.
 * @returns {RawTextEdit} Edit.
 */
export const toggleInlineFormat = ({ value, start, end }, type) => {
  const marker = INLINE_MARKERS[type];
  const { length } = marker;
  const selected = value.slice(start, end);

  // Without any text selected
  if (!selected.trim()) {
    // The markers surround the selection
    if (
      value.slice(start - length, start) === marker &&
      value.slice(end, end + length) === marker
    ) {
      return {
        start: start - length,
        end: end + length,
        text: selected,
        selectionStart: start - length,
        selectionEnd: end - length,
      };
    }

    // The selection is all leading whitespace
    const caret = start + selected.length + length;

    return {
      start,
      end,
      text: `${selected}${marker}${marker}`,
      selectionStart: caret,
      selectionEnd: caret,
    };
  }

  const { lineStart, lineEnd } = getLineRange({ value, start, end });
  let offset = lineStart;

  // Inline formatting cannot span multiple paragraphs, so format each line separately
  const plans = value
    .slice(lineStart, lineEnd)
    .split('\n')
    .flatMap((line) => {
      const lineOffset = offset;

      offset += line.length + 1;

      const plan = planInlineFormat(line, start - lineOffset, end - lineOffset, marker);

      return plan ? [{ ...plan, lineOffset }] : [];
    });

  if (!plans.length) {
    return { start, end, text: selected, selectionStart: start, selectionEnd: end };
  }

  const isRemoval = plans.every(({ remove }) => remove);

  const changes = plans.map(({ remove, add, lineOffset }) => {
    const change = /** @type {InlineChange} */ (isRemoval ? remove : add);

    return { ...change, from: change.from + lineOffset, to: change.to + lineOffset };
  });

  const editStart = Math.min(start, changes[0].from);
  const editEnd = Math.max(end, changes[changes.length - 1].to);
  let text = '';
  let last = editStart;
  let selectionStart = editStart;
  let selectionEnd = editStart;

  changes.forEach((change, index) => {
    text += value.slice(last, change.from);

    if (!index) {
      selectionStart = editStart + text.length + change.selectFrom;
    }

    selectionEnd = editStart + text.length + change.selectTo;
    text += change.text;
    last = change.to;
  });

  text += value.slice(last, editEnd);

  return { start: editStart, end: editEnd, text, selectionStart, selectionEnd };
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

  // Leave a code block by removing its fences, then change the type of the selected lines
  if (codeBlock) {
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
    const edit = setBlockType({ value: content, start: map(start), end: map(end) }, type);

    return {
      start: blockStart,
      end: blockEnd,
      text: `${content.slice(0, edit.start)}${edit.text}${content.slice(edit.end)}`,
      selectionStart: blockStart + edit.selectionStart,
      selectionEnd: blockStart + edit.selectionEnd,
    };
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

  const [, level] = type.match(/^heading-(\d)$/) ?? [];
  const isListType = type.endsWith('-list');
  /**
   * Number of the last numbered item at each depth.
   * @type {number[]}
   */
  const counters = [];

  /**
   * Get the prefix for the given line.
   * @param {string} line Line content without the prefix.
   * @param {number} depth Number of list items the line is nested in.
   * @returns {string} Prefix.
   */
  const getPrefix = (line, depth) => {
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

/**
 * Replace the selection with a Markdown link.
 * @param {RawTextState} state Current state.
 * @param {object} link Link.
 * @param {string} link.url URL.
 * @param {string} [link.text] Link text. Defaults to the selected text, then the URL.
 * @returns {RawTextEdit} Edit.
 */
export const insertLink = ({ value, start, end }, { url, text }) => {
  // Keep the whitespace around the selected text out of the link, as a double-clicked word may come
  // with a trailing space
  const [leading, selected, trailing] = splitSurroundingWhitespace(value.slice(start, end));
  const label = (text ?? selected).trim() || url;
  const escapedLabel = label.replace(/([[\]\\])/g, '\\$1');
  // A URL with whitespace or parentheses has to be enclosed in angle brackets
  const destination = /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
  const markdown = `[${escapedLabel}](${destination})`;
  const caret = start + leading.length + markdown.length;

  return {
    start,
    end,
    text: `${leading}${markdown}${trailing}`,
    selectionStart: caret,
    selectionEnd: caret,
  };
};

/**
 * Insert the given Markdown at the selection. A block is separated from the surrounding text with
 * blank lines, while inline content is inserted as is.
 * @param {RawTextState} state Current state.
 * @param {string} markdown Markdown to insert.
 * @param {object} [options] Options.
 * @param {boolean} [options.block] Whether the Markdown is a block.
 * @returns {RawTextEdit} Edit.
 */
export const insertMarkdown = ({ value, start, end }, markdown, { block = false } = {}) => {
  if (!block) {
    const caret = start + markdown.length;

    return { start, end, text: markdown, selectionStart: caret, selectionEnd: caret };
  }

  const before = value.slice(0, start).replace(/[ \t]*$/, '');
  const after = value.slice(end).replace(/^[ \t]*/, '');
  const trimmedStart = before.length;
  const trimmedEnd = value.length - after.length;

  const leading = !before
    ? ''
    : before.endsWith('\n\n')
      ? ''
      : before.endsWith('\n')
        ? '\n'
        : '\n\n';

  const trailing = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const text = `${leading}${markdown}${trailing}`;
  // Place the caret after the block
  const caret = trimmedStart + text.length;

  return { start: trimmedStart, end: trimmedEnd, text, selectionStart: caret, selectionEnd: caret };
};

/**
 * Line breaks, along with the spaces and tabs around them, to replace with a single space. A match
 * only starts at the beginning of a run of spaces and tabs, so a long run without a line break
 * isn’t scanned again from each of its characters, which would take quadratic time.
 */
export const LINE_BREAK_REGEX = /(?<![ \t])[ \t]*(?:\r?\n[ \t]*)+/g;

/**
 * Join the lines of the given value with spaces, for a single-line editor, keeping the caret where
 * it was in the text.
 * @param {object} state Value and caret position.
 * @param {string} state.value Value.
 * @param {number} state.caret Caret position.
 * @returns {{ value: string, caret: number }} Joined value and the new caret position.
 */
export const joinLines = ({ value, caret }) => {
  const before = value.slice(0, caret).replace(LINE_BREAK_REGEX, ' ');

  return {
    value: before + value.slice(caret).replace(LINE_BREAK_REGEX, ' '),
    caret: before.length,
  };
};
