/**
 * Keeping track of the lines in the Markdown that the lines Lexical imports come from, so an editor
 * component spanning lines gets the Markdown as written. Lexical only gives it the imported lines,
 * which have been converted to what Lexical supports, and the component would save them. The lines
 * of images and links that have been joined are also restored for it.
 */

import { TILDE_PLACEHOLDER } from '../../placeholder-chars.js';
import { ATX_HEADING_REGEX, SETEXT_UNDERLINE_REGEX } from '../block-structure.js';
import { unmaskOriginalSyntax } from './mask.js';
import { joinSourceLines } from './source.js';

/**
 * @import { MultilineElementTransformer, Transformer } from '@lexical/markdown';
 */

/**
 * Source of an imported line.
 * @typedef {object} SourceLine
 * @property {string} source Line in the Markdown with the syntax replaced with `maskSyntax()`. It
 * has line breaks if it’s a setext heading.
 * @property {boolean} isConverted Whether the line has been converted with `convertBlockSyntax()`.
 */

/**
 * Lines with the syntax restored, where an imported line can have turned into several.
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
 * Lines of the current import that have been joined, and the lines of the import with them as they
 * were, cached as a component needs them for every line.
 * @type {{ joinedLines: string[], lines?: string[], expanded?: UnmaskedLines }}
 */
let currentImport = { joinedLines: [] };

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
 * Restore the syntax in an imported line. A heading with syntax over lines was an underlined
 * one, so the lines are joined, as a `#` heading can only have one.
 * @param {string} line Line.
 * @returns {string} Line, which can have turned into several.
 */
export const unmaskImportedLine = (line) => {
  const source = unmaskOriginalSyntax(line.replaceAll(TILDE_PLACEHOLDER, ''));

  return ATX_HEADING_REGEX.test(line) ? joinSourceLines(source) : source;
};

/**
 * Restore the syntax in the given lines.
 * @template {SourceLine | string} T
 * @param {T[]} lines Lines.
 * @param {(line: T) => string} unmask Function to restore the syntax in a line.
 * @returns {UnmaskedLines} Unmasked lines.
 */
export const getUnmaskedLines = (lines, unmask) => {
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
  getUnmaskedLines(currentSourceLines, ({ source }) => unmaskOriginalSyntax(source));

/**
 * Get the imported lines, which can have been converted, with the syntax restored.
 * @param {string[]} lines Lines Lexical passes to each transformer.
 * @returns {UnmaskedLines} Lines.
 */
export const getImportedLines = (lines) => getUnmaskedLines(lines, unmaskImportedLine);

/**
 * Run the function that imports a component spanning lines with other lines than the ones Lexical
 * has, where each of those can have turned into several.
 * @template {{ rootNode: import('lexical').ElementNode, startLineIndex: number }} T
 * @param {(args: any) => any} importComponent Original function.
 * @param {T} args Arguments with the lines Lexical has.
 * @param {UnmaskedLines} unmaskedLines Lines to import.
 * @returns {any} Result, with the index of the last line in the lines Lexical has.
 */
export const importExpandedLines = (importComponent, args, { lines, starts }) => {
  const size = args.rootNode.getChildrenSize();

  const result = importComponent({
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

  // The match ends within a piece of syntax, or a line that has been joined, so it’s not an
  // instance of the component
  args.rootNode.splice(size, args.rootNode.getChildrenSize() - size, []);

  return null;
};

/**
 * Run an import with the lines that have been joined, which {@link expandJoinedLines} then uses.
 * @template T
 * @param {string[]} joinedLines Lines returned by `joinMultilineLinks()`.
 * @param {() => T} callback Function that runs the import.
 * @returns {T} Result of the function.
 */
export const withJoinedLines = (joinedLines, callback) => {
  const previousImport = currentImport;

  currentImport = { joinedLines };

  try {
    return callback();
  } finally {
    currentImport = previousImport;
  }
};

/**
 * Make the transformer of an editor component spanning lines get the lines as they were before
 * `joinMultilineLinks()`, so a line break in it isn’t lost, and it can tell where it ends.
 * @param {Transformer} transformer Transformer.
 * @returns {Transformer} Transformer.
 */
export const expandJoinedLines = (transformer) => {
  const { handleImportAfterStartMatch } = /** @type {MultilineElementTransformer} */ (transformer);

  if (!handleImportAfterStartMatch) {
    return transformer;
  }

  return /** @type {MultilineElementTransformer} */ ({
    ...transformer,
    /**
     * Import the lines as they were.
     * @param {Parameters<typeof handleImportAfterStartMatch>[0]} args Arguments.
     * @returns {ReturnType<typeof handleImportAfterStartMatch>} Result.
     */
    handleImportAfterStartMatch: (args) => {
      const { joinedLines } = currentImport;

      if (!joinedLines.length) {
        return handleImportAfterStartMatch(args);
      }

      if (currentImport.lines !== args.lines) {
        currentImport.lines = args.lines;
        currentImport.expanded = getUnmaskedLines(
          args.lines.map((line, index) => joinedLines[index] ?? line),
          (line) => line,
        );
      }

      return importExpandedLines(
        handleImportAfterStartMatch,
        args,
        /** @type {UnmaskedLines} */ (currentImport.expanded),
      );
    },
  });
};
