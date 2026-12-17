/**
 * Importing editor components from MDX, where a component can match the MDX syntax.
 */

import { GLOBAL_MASKED_MDX_REGEX, unmaskMdx } from '../markdown/mdx/mask.js';

/**
 * @import { Transformer } from '@lexical/markdown';
 */

/**
 * Lines with the MDX syntax restored, where a line can have turned into several.
 * @typedef {object} UnmaskedLines
 * @property {string[]} lines Lines.
 * @property {number[]} starts Index in {@link lines} of the first line each original line has
 * turned into, followed by the number of {@link lines}.
 */

/**
 * Unmasked lines, keyed by the array of lines Lexical passes to each transformer for every line.
 * @type {WeakMap<string[], UnmaskedLines>}
 */
const unmaskedLinesCache = new WeakMap();

/**
 * Restore the MDX syntax in the given lines.
 * @param {string[]} lines Lines.
 * @returns {UnmaskedLines} Unmasked lines.
 */
const getUnmaskedLines = (lines) => {
  let result = unmaskedLinesCache.get(lines);

  if (!result) {
    result = { lines: [], starts: [0] };

    lines.forEach((line) => {
      result?.lines.push(...unmaskMdx(line).split('\n'));
      result?.starts.push(result.lines.length);
    });

    unmaskedLinesCache.set(lines, result);
  }

  return result;
};

/**
 * Match a regular expression against the given text with the MDX syntax restored. The index and the
 * matched string are those in the given text, so Lexical can split it, while the captured strings
 * have the restored syntax. A match that starts or ends within a piece of MDX syntax is skipped.
 * @param {string} text Text.
 * @param {RegExp} regExp Regular expression without the `g` flag.
 * @returns {RegExpMatchArray | null} Match.
 */
const matchUnmasked = (text, regExp) => {
  /** Difference in length of the text before each piece. */
  let difference = 0;

  const pieces = [...text.matchAll(GLOBAL_MASKED_MDX_REGEX)].map(({ 0: piece, index }) => {
    const unmaskedStart = index - difference;
    const unmaskedEnd = unmaskedStart + unmaskMdx(piece).length;
    const end = index + piece.length;

    difference = end - unmaskedEnd;

    return { end, unmaskedStart, unmaskedEnd };
  });

  if (!pieces.length) {
    return text.match(regExp);
  }

  const match = unmaskMdx(text).match(regExp);

  if (!match) {
    return null;
  }

  /**
   * Get the index in the given text from the one in the unmasked text.
   * @param {number} unmaskedIndex Index in the unmasked text.
   * @returns {number} Index, or `-1` if it’s within a piece of MDX syntax.
   */
  const getIndex = (unmaskedIndex) => {
    const piece = pieces.findLast(({ unmaskedStart }) => unmaskedStart < unmaskedIndex);

    if (!piece) {
      return unmaskedIndex;
    }

    const offset = unmaskedIndex - piece.unmaskedEnd;

    return offset < 0 ? -1 : piece.end + offset;
  };

  // The pattern has no `g` flag, so the match has an index
  const matchStart = /** @type {number} */ (match.index);
  const start = getIndex(matchStart);
  const end = getIndex(matchStart + match[0].length);

  if (start !== -1 && end !== -1) {
    return Object.assign(match, { 0: text.slice(start, end), index: start, input: text });
  }

  // Look for another match after the first piece of MDX syntax
  const offset = pieces[0].end;
  const nextMatch = matchUnmasked(text.slice(offset), regExp);

  return (
    nextMatch &&
    Object.assign(nextMatch, {
      index: /** @type {number} */ (nextMatch.index) + offset,
      input: text,
    })
  );
};

/**
 * Make an editor component’s transformer match the Markdown with the MDX syntax replaced by
 * `maskMdx()` restored, so a component whose pattern has a JSX tag, for example, takes precedence
 * over the syntax. This works for a multiline element transformer with the
 * `handleImportAfterStartMatch` option and a text match transformer.
 * @param {Transformer} transformer Transformer.
 * @returns {Transformer} Transformer.
 */
export const matchMdxSource = (transformer) => {
  /** @type {any} */
  const { handleImportAfterStartMatch, importRegExp } = transformer;
  /** @type {Record<string, any>} */
  const overrides = {};

  if (handleImportAfterStartMatch) {
    /**
     * Import the lines with the MDX syntax restored.
     * @param {{ lines: string[], startLineIndex: number, rootNode: any }} args Arguments.
     * @returns {[boolean, number] | null | undefined} Result.
     */
    overrides.handleImportAfterStartMatch = (args) => {
      const { lines, starts } = getUnmaskedLines(args.lines);
      const size = args.rootNode.getChildrenSize();

      const result = handleImportAfterStartMatch({
        ...args,
        lines,
        startLineIndex: starts[args.startLineIndex],
      });

      if (!result) {
        return result;
      }

      const [imported, endLineIndex] = result;
      const index = starts.indexOf(endLineIndex + 1);

      if (index !== -1) {
        return [imported, index - 1];
      }

      // The match ends within a piece of MDX syntax, so it’s not an instance of the component
      args.rootNode.splice(size, args.rootNode.getChildrenSize() - size, []);

      return null;
    };
  }

  if (importRegExp) {
    /**
     * Match the text with the MDX syntax restored.
     * @param {string} text Text.
     * @returns {RegExpMatchArray | null} Match.
     */
    const match = (text) => matchUnmasked(text, importRegExp);

    // Lexical calls either of these; see `skipHtmlBlockPlaceholder()`
    overrides.importRegExp = Object.assign(new RegExp(importRegExp), {
      exec: match,
      [Symbol.match]: match,
    });
  }

  return /** @type {Transformer} */ ({ ...transformer, ...overrides });
};
