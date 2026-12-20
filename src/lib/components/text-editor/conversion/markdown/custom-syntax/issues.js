/**
 * Finding the problems with the tags and other syntax that make a site build fail.
 */

import { SYNTAX_FILL_PLACEHOLDER } from '../../placeholder-chars.js';
import { getLineIndents } from '../line-indents.js';
import { LIST_MARKER, MARKER_END, PARAGRAPH_INTERRUPTER } from '../syntax.js';
import { findSyntaxTokens } from './tokens.js';

/**
 * @import { TextEditorSyntax, TextEditorSyntaxIssue } from '#lib/typedefs.js';
 * @import { TextEditorSyntaxToken } from '#lib/typedefs.js';
 */

/**
 * Regular expression to match the markers of the quotes and list items a line starts with.
 */
const CONTAINER_MARKERS_REGEX = new RegExp(`^(?:[ \\t]*(?:>|${LIST_MARKER}${MARKER_END}))*`);
/**
 * Regular expression to match a line that ends the paragraph before it: a blank line or the start
 * of another block.
 */
const PARAGRAPH_END_REGEX = new RegExp(`\\n[ \\t>]*(?:\\n|${PARAGRAPH_INTERRUPTER})`);

/**
 * Get the markers of the quotes and list items the given line starts with.
 * @param {string} line Line.
 * @returns {string} Markers with the whitespace around them.
 */
const getContainerMarkers = (line) =>
  /** @type {RegExpMatchArray} */ (line.match(CONTAINER_MARKERS_REGEX))[0];

/**
 * Find the line that starts the innermost blockquote and the outermost list item each line is in.
 * @param {string[]} lines Lines of Markdown with the syntax.
 * @returns {string[]} String for each line that’s the same for two lines in the same ones.
 */
const getContainers = (lines) => {
  /**
   * Index of the line that starts each of the nested quotes the current line is in.
   * @type {number[]}
   */
  let quotes = [];
  /** Index of the line that starts the list item the current line is in, or `-1`. */
  let itemLineIndex = -1;
  let previousColumn = Infinity;

  return getLineIndents(lines).map(({ indent, listColumn }, index) => {
    const line = lines[index];
    const markers = getContainerMarkers(line);
    const { length: depth } = markers.replace(/[^>]/g, '');

    if (listColumn === Infinity) {
      itemLineIndex = -1;
    } else if (line.trim() && indent < previousColumn) {
      itemLineIndex = index;
    }

    previousColumn = listColumn;

    // A blank line ends the quotes it’s not in
    if (!line.slice(markers.length).trim()) {
      quotes = quotes.slice(0, depth);
    }

    while (quotes.length < depth) {
      quotes = [...quotes, index];
    }

    return `${quotes.slice(0, depth).join('>')}:${itemLineIndex}`;
  });
};

/**
 * Create a function to check if a pair of tags is split: one of them is part of a paragraph that
 * the other one isn’t in, or they’re not in the same list item or blockquote. This is easily caused
 * by pressing the Enter key within a pair of tags on the same line, or turning the line of a tag
 * into a list.
 * @param {string} value Markdown with the syntax.
 * @param {TextEditorSyntaxToken[]} tokens Syntax in the value.
 * @returns {(openTag: TextEditorSyntaxToken, closeTag: TextEditorSyntaxToken) => boolean} Function.
 */
const createSplitTagFinder = (value, tokens) => {
  const lines = value.split('\n');
  const containers = getContainers(lines);
  /** Index of each line by the index of its first character. */
  const lineIndexes = new Map();
  /** Cache for {@link isTagInText} by the start of the line. */
  const textLines = new Map();
  let maskedValue = '';
  let offset = 0;

  lines.forEach((line, index) => {
    lineIndexes.set(offset, index);
    offset += line.length + 1;
  });

  // Hide the syntax, including its line breaks, as it can have lines that look like a block. The
  // indexes stay the same
  tokens.forEach(({ start, end }) => {
    maskedValue +=
      value.slice(maskedValue.length, start) + SYNTAX_FILL_PLACEHOLDER.repeat(end - start);
  });

  // End the last line as well
  maskedValue += `${value.slice(maskedValue.length)}\n`;

  /**
   * Get the start of the line the given tag is on. If syntax over lines ends on the line, it’s that
   * of the line the syntax starts on.
   * @param {TextEditorSyntaxToken} tag Tag.
   * @returns {number} Index.
   */
  const getLineStart = ({ start }) => maskedValue.lastIndexOf('\n', start - 1) + 1;

  /**
   * Check if the given tag shares its line with text, so it’s part of a paragraph. A tag on a line
   * with nothing but other syntax is a block on its own.
   * @param {TextEditorSyntaxToken} tag Tag.
   * @returns {boolean} Result.
   */
  const isTagInText = (tag) => {
    const lineStart = getLineStart(tag);

    if (!textLines.has(lineStart)) {
      const line = maskedValue.slice(lineStart, maskedValue.indexOf('\n', tag.end));

      textLines.set(
        lineStart,
        !!line
          .slice(getContainerMarkers(line).length)
          .replaceAll(SYNTAX_FILL_PLACEHOLDER, '')
          .trim(),
      );
    }

    return textLines.get(lineStart);
  };

  return (openTag, closeTag) => {
    const content = maskedValue.slice(openTag.end, closeTag.start);

    if (!content.includes('\n')) {
      return false;
    }

    const isOpenTagInText = isTagInText(openTag);
    const openLine = maskedValue.slice(getLineStart(openTag), openTag.start);
    const closeLine = content.slice(content.lastIndexOf('\n') + 1);

    return (
      isOpenTagInText !== isTagInText(closeTag) ||
      (isOpenTagInText &&
        (PARAGRAPH_END_REGEX.test(content) ||
          // A heading and a table row can only have one line
          /^\s*(?:#{1,6}[ \t]|\|)/.test(openLine.slice(getContainerMarkers(openLine).length)))) ||
      // The closing tag is on the first line of another list item
      /[-+*.)]/.test(getContainerMarkers(closeLine)) ||
      containers[lineIndexes.get(getLineStart(openTag))] !==
        containers[lineIndexes.get(getLineStart(closeTag))]
    );
  };
};

/**
 * Format a tag the default way, like `<Callout>`.
 * @type {NonNullable<TextEditorSyntax['formatTag']>}
 */
const formatTag = (name, kind) => (kind === 'close' ? `</${name}>` : `<${name}>`);

/**
 * Find the first problem with the syntax in the given value. Each tag has to be closed in the
 * right order, unlike in HTML, where some tags like `<br>` don’t have to be.
 * @param {string} value Markdown with the syntax.
 * @param {TextEditorSyntax} syntax Syntax.
 * @returns {TextEditorSyntaxIssue | undefined} Problem, if any.
 */
export const findSyntaxIssue = (value, syntax) => {
  const { tokens, errorIndex } = findSyntaxTokens(value, syntax);
  const { allowSplitTags = false } = syntax;
  /**
   * Format a tag the way of the syntax, if it has one. It’s called as a method, as a syntax can be
   * a class instance that uses `this`.
   * @type {NonNullable<TextEditorSyntax['formatTag']>}
   */
  const format = (...args) => (syntax.formatTag ? syntax.formatTag(...args) : formatTag(...args));
  /** @type {TextEditorSyntaxToken[]} */
  const openTags = [];
  /** @type {TextEditorSyntaxToken | undefined} */
  let splitTag;
  const isSplit = createSplitTagFinder(value, tokens);

  /**
   * Create an object for the problem at the given index.
   * @param {TextEditorSyntaxIssue['type']} type Type.
   * @param {number} index Index.
   * @param {string} [tag] Tag.
   * @returns {TextEditorSyntaxIssue} Problem.
   */
  const createIssue = (type, index, tag) => ({
    type,
    line: value.slice(0, index).split('\n').length,
    ...(tag === undefined ? {} : { tag }),
  });

  const unopenedTag = tokens.find((token) => {
    if (token.kind === 'open') {
      openTags.push(token);
    }

    if (token.kind !== 'close') {
      return false;
    }

    if (openTags.at(-1)?.name !== token.name) {
      return true;
    }

    const openTag = /** @type {TextEditorSyntaxToken} */ (openTags.pop());

    if (!splitTag && !allowSplitTags && isSplit(openTag, token)) {
      splitTag = openTag;
    }

    return false;
  });

  const unclosedTag = openTags.at(-1);

  // A closing tag that doesn’t match the last opening one is the first sign that the latter isn’t
  // closed, unless it has no opening tag at all
  if (unopenedTag && !openTags.some(({ name }) => name === unopenedTag.name)) {
    return createIssue(
      'unopened_tag',
      unopenedTag.start,
      format(unopenedTag.name ?? '', 'close', unopenedTag.variant),
    );
  }

  // The closing tag may come after the syntax that can’t be read
  if (errorIndex !== undefined && !unopenedTag) {
    return createIssue('unreadable', errorIndex);
  }

  if (unclosedTag) {
    return createIssue(
      'unclosed_tag',
      unclosedTag.start,
      format(unclosedTag.name ?? '', 'open', unclosedTag.variant),
    );
  }

  return splitTag
    ? createIssue(
        'split_tag',
        splitTag.start,
        format(splitTag.name ?? '', 'open', splitTag.variant),
      )
    : undefined;
};
