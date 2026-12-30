/**
 * Adding and removing the inline formats in the Markdown source.
 */

import {
  ATX_HEADING_MARKER,
  BULLET_LIST_MARKER,
  ORDERED_LIST_DELIMITER,
  ORDERED_LIST_NUMBER,
  THEMATIC_BREAK,
} from '../../conversion/markdown/syntax.js';
import { findMarkerPairs, hasMarker } from './inline-markers.js';
import { getLineRange, splitSurroundingWhitespace } from './state.js';

/**
 * @import { TextEditorFormatType } from '#lib/typedefs.js';
 * @import { MarkerPair } from './inline-markers.js';
 * @import { RawTextEdit, RawTextState } from './state.js';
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
 * Text to format on a line.
 * @typedef {object} InlineTarget
 * @property {string} line Line.
 * @property {number} from Start of the text.
 * @property {number} to End of the text.
 * @property {string} marker Marker.
 * @property {MarkerPair[]} pairs Pairs of the marker on the line.
 */

/**
 * Get the length of the markers of a pair, which for a code span is the whole run of backticks.
 * @param {MarkerPair} pair Pair.
 * @param {string} marker Marker.
 * @returns {number} Length.
 */
const getMarkerLength = (pair, marker) =>
  marker === '`' ? pair.contentFrom - pair.from : marker.length;

/**
 * Check if the pair is at least partly in the given range.
 * @param {MarkerPair} pair Pair.
 * @param {number} from Start of the range.
 * @param {number} to End of the range.
 * @returns {boolean} Result.
 */
const overlaps = (pair, from, to) => pair.from < to && pair.to > from;

/**
 * Check if there’s the marker at the end of the first text and the start of the second.
 * @param {string} before First text.
 * @param {string} after Second text.
 * @param {string} marker Marker.
 * @returns {boolean} Result.
 */
const isBetweenMarkers = (before, after, marker) =>
  [before, [...after].reverse().join('')].every((text) => {
    let count = 0;

    while (text[text.length - count - 1] === marker[0]) {
      count += 1;
    }

    return hasMarker(count, marker);
  });

/**
 * Plan how to remove an inline format from text that has it.
 * @param {InlineTarget} target Text.
 * @returns {{ change: InlineChange, markerLength: number } | undefined} Change, and the length of
 * the markers it removes from each end, or `undefined` if the text doesn’t have the format.
 */
const planRemoval = ({ line, from, to, marker, pairs }) => {
  const { length } = marker;

  // Markers around the whole text, whether they’re selected or not
  const outer = pairs.find(
    (pair) =>
      pair.from <= from && from <= pair.contentFrom && pair.contentTo <= to && to <= pair.to,
  );

  if (outer) {
    const markerLength = getMarkerLength(outer, marker);
    let text = line.slice(outer.from + markerLength, outer.to - markerLength);

    // The spaces that keep backticks apart from those of a code span aren’t part of the code
    if (marker === '`' && isPaddedCode(text)) {
      text = text.slice(1, -1);
    }

    // What’s left of a run like `***` isn’t selected
    const rest = outer.contentFrom - outer.from - markerLength;

    return {
      change: {
        from: outer.from,
        to: outer.to,
        text,
        selectFrom: rest,
        selectTo: text.length - rest,
      },
      markerLength,
    };
  }

  // Markers that are no pair, like underscores within a word, can still be removed
  if (!pairs.some((pair) => overlaps(pair, from, to))) {
    const content = line.slice(from, to);

    if (isBetweenMarkers(line.slice(0, from), line.slice(to), marker)) {
      return {
        change: {
          from: from - length,
          to: to + length,
          text: content,
          selectFrom: 0,
          selectTo: content.length,
        },
        markerLength: length,
      };
    }

    // The markers are selected along with the text
    if (
      content.length >= length * 2 &&
      content.startsWith(marker) &&
      content.endsWith(marker) &&
      isBetweenMarkers(content, content, marker)
    ) {
      const text = content.slice(length, -length);

      return {
        change: { from, to, text, selectFrom: 0, selectTo: text.length },
        markerLength: length,
      };
    }
  }

  return undefined;
};

/**
 * Put the markers around the given text.
 * @param {string} body Text.
 * @param {string} marker Marker.
 * @returns {Pick<InlineChange, 'text' | 'selectFrom' | 'selectTo'>} Text with the markers, and
 * where the text is in it.
 */
const wrapText = (body, marker) => {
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

  return { text, selectFrom, selectTo: text.length - selectFrom };
};

/**
 * Plan how to add an inline format to text.
 * @param {InlineTarget} target Text.
 * @returns {InlineChange} Change.
 */
const planAddition = ({ line, from, to, marker, pairs }) => {
  // Take in any pair the selection cuts into, and replace the markers in the range with one pair.
  // Pairs only nest, so one that the wider range reaches is within one of these
  const cutPairs = pairs.filter((pair) => overlaps(pair, from, to));
  const wrapFrom = cutPairs.reduce((min, pair) => Math.min(min, pair.from), from);
  const wrapTo = cutPairs.reduce((max, pair) => Math.max(max, pair.to), to);

  const markers = new Set(
    pairs
      .filter((pair) => overlaps(pair, wrapFrom, wrapTo))
      .flatMap((pair) => {
        const run = Array.from({ length: getMarkerLength(pair, marker) }, (_, offset) => [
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

  return { from: wrapFrom, to: wrapTo, ...wrapText(body, marker) };
};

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

  const pairs = findMarkerPairs(line.slice(prefix.length), marker).map((pair) => ({
    from: pair.from + prefix.length,
    contentFrom: pair.contentFrom + prefix.length,
    contentTo: pair.contentTo + prefix.length,
    to: pair.to + prefix.length,
  }));

  const target = { line, from, to, marker, pairs };
  const removal = planRemoval(target);

  if (!removal) {
    return { add: planAddition(target) };
  }

  const { change, markerLength } = removal;

  return {
    remove: change,
    // Leave the text, which is already formatted, as it is
    add: {
      from: change.from,
      to: change.to,
      text: line.slice(change.from, change.to),
      selectFrom: change.selectFrom + markerLength,
      selectTo: change.selectTo + markerLength,
    },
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
