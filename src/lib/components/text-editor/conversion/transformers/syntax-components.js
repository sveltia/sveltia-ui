/**
 * Importing editor components from Markdown with syntax like MDX, where a component can match the
 * syntax, and exporting them.
 */

import { GLOBAL_MASKED_SYNTAX_REGEX, unmaskSyntax } from '../markdown/custom-syntax/mask.js';
import {
  getImportedLines,
  getOriginalLines,
  isConvertedLine,
  unmaskImportedLine,
} from '../markdown/custom-syntax/source-lines.js';
import { isSingleLineSource } from '../markdown/custom-syntax/source.js';
import { CODE_TAB_PLACEHOLDER, INFO_BACKTICK } from '../placeholder-chars.js';
import { $createSyntaxNode as createSyntaxNode } from './syntax-node.js';
import { fitInlineSource } from './syntax-escape.js';

/**
 * @import {
 * MultilineElementTransformer,
 * TextMatchTransformer,
 * Transformer,
 * } from '@lexical/markdown';
 * @import { LexicalNode } from 'lexical';
 * @import { UnmaskedLines } from '../markdown/custom-syntax/source-lines.js';
 */

/**
 * @typedef {NonNullable<MultilineElementTransformer['handleImportAfterStartMatch']>} LineImporter
 */

/**
 * Match a regular expression against the given text with the syntax restored. The index and the
 * matched string are those in the given text, so Lexical can split it, while the captured strings
 * have the restored syntax. It’s without the markers and the escapes of the block the text is in,
 * which are added back on export. A match that starts or ends within a piece of syntax is
 * skipped.
 * @param {string} text Text.
 * @param {RegExp} regExp Regular expression without the `g` flag.
 * @returns {RegExpMatchArray | null} Match.
 */
const matchUnmasked = (text, regExp) => {
  /** Difference in length of the text before each piece. */
  let difference = 0;

  const pieces = [...text.matchAll(GLOBAL_MASKED_SYNTAX_REGEX)].map(({ 0: piece, index }) => {
    const unmaskedStart = index - difference;
    const unmaskedEnd = unmaskedStart + unmaskSyntax(piece).length;
    const end = index + piece.length;

    difference = end - unmaskedEnd;

    return { end, unmaskedStart, unmaskedEnd };
  });

  if (!pieces.length) {
    return text.match(regExp);
  }

  const match = unmaskSyntax(text).match(regExp);

  if (!match) {
    return null;
  }

  /**
   * Get the index in the given text from the one in the unmasked text.
   * @param {number} unmaskedIndex Index in the unmasked text.
   * @returns {number} Index, or `-1` if it’s within a piece of syntax.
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

  // Look for another match after the first piece of syntax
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
 * Make the function that imports a component spanning lines get the lines with the syntax
 * restored.
 * @param {LineImporter} importComponent Original function.
 * @returns {LineImporter} Function.
 */
const createLineImporter = (importComponent) => {
  /**
   * Import the given lines.
   * @param {Parameters<LineImporter>[0]} args Arguments.
   * @param {UnmaskedLines} unmaskedLines Lines with the syntax restored.
   * @returns {ReturnType<LineImporter>} Result.
   */
  const importLines = (args, { lines, starts }) => {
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

    // The match ends within a piece of syntax, so it’s not an instance of the component
    args.rootNode.splice(size, args.rootNode.getChildrenSize() - size, []);

    return null;
  };

  // Import the lines as they are in the Markdown. If the component doesn’t match them, and starts
  // with a heading or a code block that has been converted, try the converted lines, as its pattern
  // can be for a `#` heading or a backtick fence. A fence with backticks after it can only be
  // written with tildes, so it’s left to `CODE`
  return (args) => {
    const { lines, startLineIndex } = args;
    const result = importLines(args, getOriginalLines());

    return result ||
      !isConvertedLine(startLineIndex) ||
      lines[startLineIndex].includes(INFO_BACKTICK)
      ? result
      : importLines(args, getImportedLines(lines));
  };
};

/**
 * Make the function that creates a component from the lines between its first and last ones get the
 * lines with the syntax restored. The lines are only given for an import.
 * @param {MultilineElementTransformer['replace']} replace Original function.
 * @returns {MultilineElementTransformer['replace']} Function.
 */
const createLineReplacer =
  (replace) =>
  (rootNode, children, startMatch, endMatch, lines, ...args) =>
    replace(
      rootNode,
      children,
      startMatch,
      endMatch,
      lines && lines.map(unmaskImportedLine),
      ...args,
    );

/**
 * Make a regular expression match the text with the syntax restored; see {@link matchUnmasked}.
 * @param {RegExp} regExp Regular expression without the `g` flag.
 * @returns {RegExp} Regular expression.
 */
const createUnmaskedRegExp = (regExp) => {
  /**
   * Match the text.
   * @param {string} text Text.
   * @returns {RegExpMatchArray | null} Match.
   */
  const match = (text) => matchUnmasked(text, regExp);

  // Lexical calls either of these; see `skipHtmlBlockPlaceholder()`
  return Object.assign(new RegExp(regExp), { exec: match, [Symbol.match]: match });
};

/**
 * Make the function that creates an inline component leave the source as syntax if it’s in a
 * heading but can’t be put on a single line, as it has a line comment, for example. The editor then
 * moves the syntax out of the heading.
 * @param {NonNullable<TextMatchTransformer['replace']>} replace Original function.
 * @returns {NonNullable<TextMatchTransformer['replace']>} Function.
 */
const createInlineReplacer =
  (replace) =>
  (node, ...args) => {
    const source = unmaskSyntax(node.getTextContent());

    if (node.getParent()?.getType() !== 'heading' || isSingleLineSource(source)) {
      return replace(node, ...args);
    }

    node.replace(createSyntaxNode(source.replaceAll('\t', CODE_TAB_PLACEHOLDER)));

    return undefined;
  };

/**
 * Make the export function of an inline component fit the Markdown in the block the component is
 * in, like syntax.
 * @param {(node: LexicalNode, ...args: any[]) => string | null} exportComponent Original function.
 * @returns {(node: LexicalNode, ...args: any[]) => string | null} Function.
 */
const createFittedExport =
  (exportComponent) =>
  (node, ...args) => {
    const markdown = exportComponent(node, ...args);

    return markdown && fitInlineSource(node, markdown);
  };

/**
 * Make an editor component’s transformer match the Markdown with the syntax replaced by
 * `maskSyntax()` restored, so a component whose pattern has a JSX tag, for example, takes
 * precedence over the syntax. This works for a multiline element transformer with the
 * `handleImportAfterStartMatch` option and a text match transformer. Any other multiline element
 * transformer, which Lexical matches itself, can’t match the syntax, but gets its source within the
 * lines. The import has to run within `withSourceLines()`.
 * @param {Transformer} transformer Transformer.
 * @returns {Transformer} Transformer.
 */
export const matchSyntaxSource = (transformer) => {
  if (transformer.type === 'multiline-element') {
    const { handleImportAfterStartMatch, replace } = transformer;

    return {
      ...transformer,
      handleImportAfterStartMatch:
        handleImportAfterStartMatch && createLineImporter(handleImportAfterStartMatch),
      replace: createLineReplacer(replace),
    };
  }

  if (transformer.type === 'text-match') {
    const { export: exportComponent, importRegExp, replace } = transformer;

    return {
      ...transformer,
      export: exportComponent && createFittedExport(/** @type {any} */ (exportComponent)),
      importRegExp: importRegExp && createUnmaskedRegExp(importRegExp),
      replace: replace && createInlineReplacer(replace),
    };
  }

  return transformer;
};
