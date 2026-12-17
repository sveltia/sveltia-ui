/**
 * Keeping track of the lines in the Markdown that the lines Lexical imports come from, so an editor
 * component spanning lines gets the Markdown as written. Lexical only gives it the imported lines,
 * which have been converted to what Lexical supports, and the component would save them.
 */

import { ATX_HEADING_REGEX, SETEXT_UNDERLINE_REGEX } from '../block-structure.js';
import { unmaskOriginalMdx } from './mask.js';
import { joinSourceLines } from './source.js';

/**
 * Source of an imported line.
 * @typedef {object} SourceLine
 * @property {string} source Line in the Markdown with the MDX syntax replaced with `maskMdx()`. It
 * has line breaks if it’s a setext heading.
 * @property {boolean} isConverted Whether the line has been converted with `convertBlockSyntax()`.
 */

/**
 * Lines with the MDX syntax restored, where an imported line can have turned into several.
 * @typedef {object} UnmaskedLines
 * @property {string[]} lines Lines.
 * @property {number[]} starts Index in {@link lines} of the first line each imported line has
 * turned into, followed by the number of {@link lines}.
 */

/**
 * Unmasked lines, keyed by the array they come from, as a component needs them for every line.
 * @type {WeakMap<SourceLine[] | string[], UnmaskedLines>}
 */
const unmaskedLinesCache = new WeakMap();
/**
 * Source lines of the current import; see {@link withSourceLines}.
 * @type {SourceLine[]}
 */
let currentSourceLines = [];

/**
 * Get the source of each line of the Markdown converted with `convertBlockSyntax()`. The conversion
 * keeps the lines, apart from those of a setext heading, which are joined to be an ATX one. The
 * steps of the import after that keep the lines as well.
 * @param {string} markdown Markdown before the conversion.
 * @param {string} convertedMarkdown Converted Markdown.
 * @returns {SourceLine[]} Source of each converted line.
 */
export const getSourceLines = (markdown, convertedMarkdown) => {
  const lines = markdown.split('\n');
  let index = 0;

  return convertedMarkdown.split('\n').map((convertedLine) => {
    const start = index;

    if (ATX_HEADING_REGEX.test(convertedLine) && !ATX_HEADING_REGEX.test(lines[index])) {
      while (!SETEXT_UNDERLINE_REGEX.test(lines[index])) {
        index += 1;
      }
    }

    index += 1;

    const source = lines.slice(start, index).join('\n');

    return { source, isConverted: source !== convertedLine };
  });
};

/**
 * Run an import with the source of each line, which the functions below then use.
 * @template T
 * @param {SourceLine[]} sourceLines Source of each imported line.
 * @param {() => T} callback Function that runs the import.
 * @returns {T} Result of the function.
 */
export const withSourceLines = (sourceLines, callback) => {
  const previousSourceLines = currentSourceLines;

  currentSourceLines = sourceLines;

  try {
    return callback();
  } finally {
    currentSourceLines = previousSourceLines;
  }
};

/**
 * Check if the given line of the current import has been converted.
 * @param {number} index Index of the imported line.
 * @returns {boolean} Result.
 */
export const isConvertedLine = (index) => currentSourceLines[index].isConverted;

/**
 * Restore the MDX syntax in an imported line. A heading with syntax over lines was an underlined
 * one, so the lines are joined, as a `#` heading can only have one.
 * @param {string} line Line.
 * @returns {string} Line, which can have turned into several.
 */
export const unmaskImportedLine = (line) => {
  const source = unmaskOriginalMdx(line);

  return ATX_HEADING_REGEX.test(line) ? joinSourceLines(source) : source;
};

/**
 * Restore the MDX syntax in the given lines.
 * @template {SourceLine | string} T
 * @param {T[]} lines Lines.
 * @param {(line: T) => string} unmask Function to restore the syntax in a line.
 * @returns {UnmaskedLines} Unmasked lines.
 */
const getUnmaskedLines = (lines, unmask) => {
  const key = /** @type {SourceLine[] | string[]} */ (lines);
  let result = unmaskedLinesCache.get(key);

  if (!result) {
    result = { lines: [], starts: [0] };

    lines.forEach((line) => {
      result?.lines.push(...unmask(line).split('\n'));
      result?.starts.push(result.lines.length);
    });

    unmaskedLinesCache.set(key, result);
  }

  return result;
};

/**
 * Get the lines of the current import as they are in the Markdown.
 * @returns {UnmaskedLines} Lines.
 */
export const getOriginalLines = () =>
  getUnmaskedLines(currentSourceLines, ({ source }) => unmaskOriginalMdx(source));

/**
 * Get the imported lines, which can have been converted, with the MDX syntax restored.
 * @param {string[]} lines Lines Lexical passes to each transformer.
 * @returns {UnmaskedLines} Lines.
 */
export const getImportedLines = (lines) => getUnmaskedLines(lines, unmaskImportedLine);
