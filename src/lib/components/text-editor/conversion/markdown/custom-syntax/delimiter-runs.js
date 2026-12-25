/**
 * Pairing the markers of formatting in inline content, like the `**` of bold text.
 */

import { WHITESPACE_OR_PUNCTUATION_REGEX } from '../syntax.js';

/**
 * Part of a Markdown string.
 * @typedef {object} Range
 * @property {number} start Start index.
 * @property {number} end End index.
 * @property {boolean} [isLinkTarget] Whether it’s what follows the text of a link or an image, like
 * the URL, where a tag is text.
 */

/**
 * Run of `*`, `_` or `~` characters, which can be the marker of formatting.
 * @typedef {object} DelimiterRun
 * @property {string} char Character.
 * @property {number} start Start index.
 * @property {number} length Number of the characters that aren’t part of any formatting yet.
 * @property {boolean} canOpen Whether it can start formatting.
 * @property {boolean} canClose Whether it can end formatting.
 */

/**
 * Create a delimiter run, which can start or end formatting depending on the characters around it.
 * @param {string} text Text.
 * @param {number} start Start index of the run.
 * @param {number} length Length of the run.
 * @returns {DelimiterRun} Run.
 * @see https://spec.commonmark.org/0.31.2/#can-open-emphasis
 */
export const createDelimiterRun = (text, start, length) => {
  const char = text[start];
  const before = text[start - 1] ?? ' ';
  const after = text[start + length] ?? ' ';
  const isBeforeSpace = /\s/.test(before);
  const isAfterSpace = /\s/.test(after);
  const isBeforeWord = !WHITESPACE_OR_PUNCTUATION_REGEX.test(before);
  const isAfterWord = !WHITESPACE_OR_PUNCTUATION_REGEX.test(after);
  // Unlike in CommonMark, emphasis next to a `~` can always start or end there in the MDX parser
  const isTildeAllowed = char !== '~';

  const isLeftFlanking =
    isAfterWord || (!isAfterSpace && !isBeforeWord) || (isTildeAllowed && after === '~');

  const isRightFlanking =
    isBeforeWord || (!isBeforeSpace && !isAfterWord) || (isTildeAllowed && before === '~');

  return {
    char,
    start,
    length,
    canOpen: isLeftFlanking && (char !== '_' || !isBeforeWord || !isRightFlanking),
    canClose: isRightFlanking && (char !== '_' || !isAfterWord || !isLeftFlanking),
  };
};

/**
 * Pair the delimiter runs of one kind, either emphasis or strikethrough, in a piece of inline
 * content.
 * @param {DelimiterRun[]} runs Runs in order.
 * @returns {Range[]} Formatted text.
 * @see https://spec.commonmark.org/0.31.2/#phase-2-inline-structure
 */
const pairSameKindRuns = (runs) => {
  /** @type {Range[]} */
  const ranges = [];
  /** @type {DelimiterRun[]} */
  const openers = [];
  /**
   * Number of the first openers that are known not to match each kind of closer. They don’t have to
   * be checked again, which keeps the time linear.
   * @type {Map<string, number>}
   */
  const checkedCounts = new Map();

  runs.forEach((run) => {
    let isMatched = run.canClose;

    while (isMatched && run.length) {
      const { char, start, length, canOpen } = run;
      const isStrikethrough = char === '~';
      const kind = `${char}${isStrikethrough ? length : `${length % 3}${canOpen}`}`;
      const checkedCount = checkedCounts.get(kind) ?? 0;
      let index = openers.length - 1;

      while (index >= checkedCount) {
        const opener = openers[index];

        if (
          opener.char === char &&
          (isStrikethrough
            ? opener.length === length
            : !(opener.canClose || canOpen) ||
              length % 3 === 0 ||
              (opener.length + length) % 3 !== 0)
        ) {
          break;
        }

        index -= 1;
      }

      isMatched = index >= checkedCount;

      if (isMatched) {
        const opener = openers[index];
        const usedLength = isStrikethrough ? length : Math.min(opener.length, length, 2);

        ranges.push({ start: opener.start, end: start });
        opener.length -= usedLength;
        run.length -= usedLength;
        // The openers in the formatted text can’t match anything after it
        openers.length = opener.length ? index + 1 : index;

        checkedCounts.forEach((count, key) => {
          checkedCounts.set(key, Math.min(count, index));
        });
      } else {
        checkedCounts.set(kind, openers.length);
      }
    }

    if (run.canOpen && run.length) {
      openers.push(run);
    }
  });

  return ranges;
};

/**
 * Find the innermost of the given ranges each position is in.
 * @param {Range[]} ranges Ranges, nested in each other but not in order.
 * @param {number[]} positions Positions in order.
 * @returns {(Range | undefined)[]} Range for each position, if any.
 */
export const findInnermostRanges = (ranges, positions) => {
  const sortedRanges = [...ranges].sort((a, b) => a.start - b.start || b.end - a.end);
  /** @type {Range[]} */
  const openRanges = [];
  let rangeIndex = 0;

  /**
   * Leave the ranges that end before the given position.
   * @param {number} position Position.
   */
  const closeRanges = (position) => {
    while (openRanges.length && openRanges[openRanges.length - 1].end <= position) {
      openRanges.pop();
    }
  };

  return positions.map((position) => {
    while (sortedRanges[rangeIndex]?.start < position) {
      closeRanges(sortedRanges[rangeIndex].start);
      openRanges.push(sortedRanges[rangeIndex]);
      rangeIndex += 1;
    }

    closeRanges(position);

    return openRanges.at(-1);
  });
};

/**
 * Pair the delimiter runs in a piece of inline content. Like in the MDX parser, the kind that comes
 * first, either emphasis or strikethrough, is paired first, and the other one can’t cross it.
 * @param {DelimiterRun[]} runs Runs in order.
 * @param {boolean} [isEmphasisFirst] Whether emphasis is paired first. By default, that depends on
 * the first run.
 * @returns {Range[]} Formatted text.
 */
export const pairDelimiterRuns = (runs, isEmphasisFirst = runs[0]?.char !== '~') => {
  const firstRuns = runs.filter(({ char }) => (char !== '~') === isEmphasisFirst);
  const otherRuns = runs.filter(({ char }) => (char === '~') === isEmphasisFirst);
  const ranges = pairSameKindRuns(firstRuns);

  const parents = findInnermostRanges(
    ranges,
    otherRuns.map(({ start }) => start),
  );

  /** @type {Map<Range | undefined, DelimiterRun[]>} */
  const groups = new Map();

  otherRuns.forEach((run, index) => {
    const group = groups.get(parents[index]) ?? [];

    group.push(run);
    groups.set(parents[index], group);
  });

  return [...ranges, ...[...groups.values()].flatMap((group) => pairSameKindRuns(group))];
};
