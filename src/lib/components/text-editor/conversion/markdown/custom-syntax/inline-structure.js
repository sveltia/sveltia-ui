/**
 * Finding the piece of inline content each tag is in, like a paragraph, a table cell, bold text or
 * a link, to tell if an element crosses its boundary.
 */

import { SYNTAX_FILL_PLACEHOLDER } from '../../placeholder-chars.js';
import { LINK_RESOURCE_SOURCE } from '../link-image-syntax.js';
import { FOOTNOTE_NAME, matchAt, matchCodeSpan } from '../syntax.js';
import { createDelimiterRun, findInnermostRanges, pairDelimiterRuns } from './delimiter-runs.js';
import { findInlineBlocks, normalizeLabel } from './inline-blocks.js';

/**
 * @import { TextEditorSyntax, TextEditorSyntaxToken } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from '../../../syntaxes/types.js';
 * @import { DelimiterRun, Range } from './delimiter-runs.js';
 */

/**
 * Opening bracket.
 * @typedef {object} Bracket
 * @property {number} start Start index.
 * @property {boolean} isImage Whether it’s that of an image.
 * @property {number} runCount Number of the delimiter runs before it.
 * @property {boolean} hasBrackets Whether there are other brackets in it, which a label can’t have.
 */

/**
 * Sticky regular expression to match a link reference definition at the start of a paragraph, which
 * can be over lines.
 * @see https://spec.commonmark.org/0.31.2/#link-reference-definitions
 */
const LINK_DEFINITION_REGEX = new RegExp(
  [
    String.raw`\s*\[(?!\^)((?:[^\\[\]]|\\[^])+)\]:[ \t\r]*(?:\n[ \t]*)?(?:<[^<>\n]*>|[^\s<]\S*)`,
    String.raw`(?:(?=\s)[ \t\r]*(?:\n[ \t]*)?`,
    String.raw`(?:"(?:[^"\\]|\\[^])*"|'(?:[^'\\]|\\[^])*'|\((?:[^()\\]|\\[^])*\)))?`,
    String.raw`[ \t\r]*(?:\n|$)`,
  ].join(''),
  'y',
);

/**
 * Sticky regular expression to match a reference to a footnote, capturing the label.
 */
const FOOTNOTE_REFERENCE_REGEX = new RegExp(`\\[(${FOOTNOTE_NAME})\\]`, 'y');
/**
 * Sticky regular expression to match the second part of a reference link, like `[b]` in `[a][b]`.
 * It has no label if the text of the link is the label.
 */
const LINK_REFERENCE_REGEX = /\[(?:[^\\[\]]|\\[^])*\]/y;

/**
 * Regular expression to match what matters in inline content: an escape, backticks, a delimiter
 * run, a bracket, or an email address or the start of a URL that GitHub Flavored Markdown makes a
 * link.
 * @see https://github.github.com/gfm/#autolinks-extension-
 */
const INLINE_SYNTAX_REGEX = new RegExp(
  [
    // The address comes first, as it can start with an underscore
    String.raw`(?<![\w.+/\-])[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+(?<=[A-Za-z])(?![\w\-])`,
    String.raw`\\[^A-Za-z\d\s]|\x60+|\*+|_+|~+|!?\[|\]`,
    String.raw`(?<![A-Za-z])[Hh][Tt]{2}[Pp][Ss]?:\/\/(?=[^\s\p{P}\p{S}])`,
    String.raw`(?<![^\s(*_[\]~])[Ww]{3}\.(?=[^\s\p{P}\p{S}])`,
  ].join('|'),
  'gu',
);

/**
 * Sticky regular expression to match the rest of a URL, where a delimiter is part of the URL.
 */
const URL_REST_REGEX = /(?:[^\s<\]]|\](?![[(]))*/y;
/**
 * Sticky regular expression to match the destination and the title of a link in parentheses.
 */
const LINK_RESOURCE_REGEX = new RegExp(LINK_RESOURCE_SOURCE, 'y');
/**
 * Characters that aren’t part of a URL at the end of it.
 */
const URL_TRAILING_CHARS = '!"&\'),.:;?]*_~';
/**
 * Piece that stands for the target of any link, so the tags in two of them don’t look split.
 * @type {Range}
 */
const LINK_TARGET = { start: -1, end: -1, isLinkTarget: true };

/**
 * Match what makes the text in brackets before the given index a link or an image: its destination
 * in parentheses, or a reference to a link definition.
 * @param {string} text Text.
 * @param {string} originalText Same text with the syntax, for the labels.
 * @param {string} targetText Either of them that the destinations are read from.
 * @param {number} index Index after the closing bracket.
 * @param {string | undefined} label Text in the brackets, if it can be a label.
 * @param {Set<string>} labels Labels of the link definitions.
 * @returns {string | undefined} Match, which is empty if the text is the label, or `undefined` if
 * the brackets are text.
 */
const matchLinkTarget = (text, originalText, targetText, index, label, labels) => {
  const [resource] = matchAt(LINK_RESOURCE_REGEX, targetText, index) ?? [];

  if (resource) {
    return resource;
  }

  const isDefined = label !== undefined && labels.has(normalizeLabel(label));

  if (text[index] !== '[') {
    return isDefined ? '' : undefined;
  }

  const [reference = ''] = matchAt(LINK_REFERENCE_REGEX, text, index) ?? [];
  const referenceLabel = originalText.slice(index + 1, index + reference.length - 1);

  return reference && (reference === '[]' ? isDefined : labels.has(normalizeLabel(referenceLabel)))
    ? reference
    : undefined;
};

/**
 * Find the formatted text, links and images in the given inline content.
 * @param {string} maskedText Text, where the syntax is replaced with `<` and `{` characters, which
 * are punctuation like the start and the end of a tag or an expression.
 * @param {string} originalText Same text with the syntax, for the labels.
 * @param {string} targetText Either of them that the destinations are read from.
 * @param {Range[]} syntaxRanges Ranges of the syntax in the text.
 * @param {number} contentStart Index to start at.
 * @param {Set<string>} labels Labels of the link definitions and the footnotes.
 * @returns {Range[]} Ranges, nested in each other but not in order.
 */
const findInlineRanges = (
  maskedText,
  originalText,
  targetText,
  syntaxRanges,
  contentStart,
  labels,
) => {
  /** @type {Range[]} */
  const ranges = [];
  /** @type {DelimiterRun[]} */
  const runs = [];
  /**
   * Opening brackets.
   * @type {Bracket[]}
   */
  const brackets = [];
  /** Number of the first brackets that can’t start a link, as a link can’t have another one. */
  let inactiveCount = 0;
  let index = contentStart;
  let syntaxIndex = 0;
  /** End index of the syntax that starts in a URL. What comes after the URL in it is text. */
  let plainEnd = 0;

  while (index < maskedText.length) {
    const isPlain = index < plainEnd;
    const text = isPlain ? originalText : maskedText;
    const match = matchAt(INLINE_SYNTAX_REGEX, text, index);

    if (isPlain && !(match && match.index < plainEnd)) {
      index = plainEnd;

      continue; // eslint-disable-line no-continue
    }

    if (!match) {
      break;
    }

    const start = match.index;
    const isEmail = match[0].includes('@');

    // An email address or a URL isn’t a link in brackets, which can be those of a link
    const [syntax] =
      isEmail && brackets.length
        ? /** @type {RegExpExecArray} */ (matchAt(/_+|[^]/y, text, start))
        : match;

    const char = syntax[0];

    index = start + syntax.length;

    if (isEmail && !brackets.length) {
      // The delimiters in the address are a part of it
      continue; // eslint-disable-line no-continue
    }

    if (char === '`') {
      index = start + (matchCodeSpan(text, start).span ?? syntax).length;
    } else if ('*_~'.includes(char)) {
      if (char !== '~' || syntax.length < 3) {
        runs.push(createDelimiterRun(text, start, syntax.length));
      }
    } else if (syntax.endsWith('[') && syntax.length < 3 && char !== '\\') {
      const [footnote, label] = matchAt(FOOTNOTE_REFERENCE_REGEX, text, index - 1) ?? [];

      if (footnote && labels.has(normalizeLabel(label))) {
        // The delimiters in the label are a part of it
        index += footnote.length - 1;
      } else {
        brackets.push({ start, isImage: char === '!', runCount: runs.length, hasBrackets: false });
      }
    } else if (char === ']') {
      const bracket = brackets.pop();
      const isActive = !!bracket && (bracket.isImage || brackets.length >= inactiveCount);
      const parentBracket = brackets.at(-1);

      const target = isActive
        ? matchLinkTarget(
            text,
            originalText,
            targetText,
            index,
            bracket.hasBrackets
              ? undefined
              : originalText.slice(bracket.start + (bracket.isImage ? 2 : 1), start),
            labels,
          )
        : undefined;

      if (parentBracket) {
        parentBracket.hasBrackets = true;
      }

      inactiveCount = Math.min(inactiveCount, brackets.length);

      if (bracket && target !== undefined) {
        ranges.push({ start: bracket.start, end: start });
        // The formatting can’t cross the link
        pairDelimiterRuns(runs.splice(bracket.runCount), true).forEach((range) =>
          ranges.push(range),
        );

        if (target) {
          ranges.push({ start: index, end: index + target.length, isLinkTarget: true });
          index += target.length;
        }

        if (!bracket.isImage) {
          inactiveCount = brackets.length;
        }
      }
    } else if (char !== '\\' && !brackets.length) {
      // A URL ends at a space, even one in an expression
      index += /** @type {RegExpExecArray} */ (matchAt(URL_REST_REGEX, originalText, index))[0]
        .length;

      while (URL_TRAILING_CHARS.includes(originalText[index - 1])) {
        index -= 1;
      }

      while (syntaxRanges[syntaxIndex]?.end <= index) {
        syntaxIndex += 1;
      }

      if (syntaxRanges[syntaxIndex]?.start < index) {
        plainEnd = syntaxRanges[syntaxIndex].end;
      }
    }
  }

  return [...ranges, ...pairDelimiterRuns(runs)];
};

/**
 * Find the innermost piece of inline content each of the given tags is in: a paragraph, a heading,
 * a table cell, formatted text, a link or an image. An element is only valid if both of its tags
 * are in the same one.
 * @param {string} value Markdown with the syntax.
 * @param {string} maskedValue Same Markdown, with each character of syntax replaced with
 * {@link SYNTAX_FILL_PLACEHOLDER}.
 * @param {TextEditorSyntaxToken[]} tokens Syntax in the value.
 * @param {(lineStart: number) => string | undefined} getContainer Function to get a string that’s
 * the same for two lines in the same blockquote and list item.
 * @param {TextEditorSyntax} syntax Syntax. If the destination of a link can have it, it’s read with
 * the syntax hidden.
 * @returns {Map<number, Range>} Piece for the start index of each tag. A tag on a line with nothing
 * but other syntax is in none.
 */
export const findInlineParents = (value, maskedValue, tokens, getContainer, syntax) => {
  const { readsLinkDestinations = false, hasBraceExpressions = false } =
    /** @type {BuiltinSyntax} */ (syntax);

  /** @type {Map<number, Range>} */
  const parents = new Map();
  /** @type {Set<string>} */
  const labels = new Set();
  let tokenIndex = 0;

  findInlineBlocks({ value, maskedValue, tokens, getContainer, labels, hasBraceExpressions })
    .map((block) => {
      const [originalText, maskedText] = [value, maskedValue].map((string) =>
        string
          .slice(block.start, block.end)
          // The container markers aren’t part of the content
          .replace(/(?<=\n)[ \t>]+/g, (markers) => ' '.repeat(markers.length)),
      );

      const text = maskedText.replaceAll(SYNTAX_FILL_PLACEHOLDER, (_char, offset) =>
        value[block.start + offset] === '<' ? '<' : '{',
      );

      let contentStart = 0;
      let definition = block.isParagraph && matchAt(LINK_DEFINITION_REGEX, text, 0);

      // The markers in link reference definitions aren’t part of the paragraph. A link can come
      // before its definition, so all of them have to be found first
      while (definition) {
        const labelStart = contentStart + definition[0].indexOf('[') + 1;
        const label = originalText.slice(labelStart, labelStart + definition[1].length);

        labels.add(normalizeLabel(label));
        contentStart = LINK_DEFINITION_REGEX.lastIndex;
        definition = matchAt(LINK_DEFINITION_REGEX, text, contentStart);
      }

      return { block, text, originalText, contentStart };
    })
    .forEach(({ block, text, originalText, contentStart }) => {
      /** @type {TextEditorSyntaxToken[]} */
      const blockTokens = [];

      while (tokens[tokenIndex]?.start < block.end) {
        if (tokens[tokenIndex].start >= block.start) {
          blockTokens.push(tokens[tokenIndex]);
        }

        tokenIndex += 1;
      }

      const starts = blockTokens
        .filter(({ kind }) => kind === 'open' || kind === 'close')
        .map(({ start }) => start);

      if (!starts.length) {
        return;
      }

      findInnermostRanges(
        findInlineRanges(
          text,
          originalText,
          readsLinkDestinations ? text : originalText,
          blockTokens.map(({ start, end }) => ({
            start: start - block.start,
            end: end - block.start,
          })),
          contentStart,
          labels,
        ),
        starts.map((start) => start - block.start),
      ).forEach((range, index) => {
        parents.set(starts[index], range?.isLinkTarget ? LINK_TARGET : (range ?? block));
      });
    });

  return parents;
};
