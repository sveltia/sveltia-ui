/**
 * Finding the markers of the inline formats in the Markdown source.
 */

import {
  matchCodeSpan,
  WHITESPACE_OR_PUNCTUATION_REGEX,
} from '../../conversion/markdown/syntax.js';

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
export const hasMarker = (runLength, marker) =>
  marker.length === 1 ? runLength % 2 === 1 : runLength >= marker.length;

/**
 * Find the pairs of the given marker in a line, skipping escaped characters and code spans, where
 * the markers are text.
 * @param {string} text Text of the line.
 * @param {string} marker Marker.
 * @returns {MarkerPair[]} Pairs.
 */
export const findMarkerPairs = (text, marker) => {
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
