/**
 * Finding the problems with the tags and other syntax that make a site build fail.
 */

import { withMath } from '../../../syntaxes/math/index.js';
import { SYNTAX_FILL_PLACEHOLDER } from '../../placeholder-chars.js';
import { getLineIndents } from '../line-indents.js';
import { getBlockquoteLevel, PARAGRAPH_INTERRUPTER } from '../syntax.js';
import { getContainerMarkers } from './inline-blocks.js';
import { findInlineParents } from './inline-structure.js';
import { findSyntaxTokens } from './tokens.js';

/**
 * @import { TextEditorSyntax, TextEditorSyntaxIssue } from '#lib/typedefs.js';
 * @import { TextEditorSyntaxToken } from '#lib/typedefs.js';
 */

/**
 * Regular expression to match a line that ends the paragraph before it: a blank line or the start
 * of another block.
 */
const PARAGRAPH_END_REGEX = new RegExp(`\\n[ \\t>]*(?:\\n|${PARAGRAPH_INTERRUPTER})`);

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
    const depth = getBlockquoteLevel(markers);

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
 * Functions to check the tags in a value.
 * @typedef {object} TagChecker
 * @property {(tag: TextEditorSyntaxToken) => boolean} isText Function to check if a tag is only
 * text in the URL or the title of a link.
 * @property {(openTag: TextEditorSyntaxToken, closeTag: TextEditorSyntaxToken) => boolean} isSplit
 * Function to check if a pair of tags is split.
 */

/**
 * Create the functions to check the tags in the given value. A pair of tags is split if one of
 * them is part of a paragraph that the other one isn’t in, or they’re not in the same list item or
 * blockquote. This is easily caused by pressing the Enter key within a pair of tags on the same
 * line, or turning the line of a tag into a list. The tags are also split if they’re not in the
 * same table cell, formatted text or link, like `<B>a **b</B> c**`.
 * @param {string} value Markdown with the syntax.
 * @param {TextEditorSyntaxToken[]} tokens Syntax in the value.
 * @param {TextEditorSyntax} syntax Syntax.
 * @returns {TagChecker} Functions.
 */
const createTagChecker = (value, tokens, syntax) => {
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

  const inlineParents = findInlineParents(
    value,
    maskedValue,
    tokens,
    (lineStart) => containers[lineIndexes.get(lineStart)],
    syntax,
  );

  /**
   * Get the start of the line the given tag is on. If syntax over lines ends on the line, it’s that
   * of the line the syntax starts on.
   * @param {TextEditorSyntaxToken} tag Tag.
   * @returns {number} Index.
   */
  const getLineStart = ({ start }) => maskedValue.lastIndexOf('\n', start - 1) + 1;

  /**
   * Check if the given tag shares its line with text, including inline math, so it’s part of a
   * paragraph. A tag on a line with nothing but other syntax is a block on its own.
   * @param {TextEditorSyntaxToken} tag Tag.
   * @returns {boolean} Result.
   */
  const isTagInText = (tag) => {
    const lineStart = getLineStart(tag);

    if (!textLines.has(lineStart)) {
      const line = maskedValue.slice(lineStart, maskedValue.indexOf('\n', tag.end));

      textLines.set(
        lineStart,
        inlineParents.has(tag.start) ||
          !!line
            .slice(getContainerMarkers(line).length)
            .replaceAll(SYNTAX_FILL_PLACEHOLDER, '')
            .trim(),
      );
    }

    return textLines.get(lineStart);
  };

  /**
   * Check if the tags of the given pair, which are on different lines, are in different blocks.
   * @param {TextEditorSyntaxToken} openTag Opening tag.
   * @param {TextEditorSyntaxToken} closeTag Closing tag.
   * @returns {boolean} Result.
   */
  const isSplitOverLines = (openTag, closeTag) => {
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

  /**
   * Check if the given tag is only text in the URL or the title of a link.
   * @type {TagChecker['isText']}
   */
  const isText = ({ start }) =>
    !syntax.readsLinkDestinations && !!inlineParents.get(start)?.isLinkTarget;

  /**
   * Check if the given pair of tags is split.
   * @type {TagChecker['isSplit']}
   */
  const isSplit = (openTag, closeTag) =>
    inlineParents.get(openTag.start) !== inlineParents.get(closeTag.start) ||
    isSplitOverLines(openTag, closeTag);

  return { isText, isSplit };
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
 * @param {TextEditorSyntax} baseSyntax Syntax.
 * @param {object} [options] Options.
 * @param {boolean} [options.math] Whether the value can have TeX math between dollar signs, like
 * with the `math` option of the editor, so TeX like `a <b` isn’t read as syntax.
 * @returns {TextEditorSyntaxIssue | undefined} Problem, if any.
 */
export const findSyntaxIssue = (value, baseSyntax, { math = false } = {}) => {
  const syntax = math ? withMath(baseSyntax) : baseSyntax;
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
  const checker = allowSplitTags ? undefined : createTagChecker(value, tokens, syntax);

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
    if (checker?.isText(token)) {
      return false;
    }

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

    if (!splitTag && checker?.isSplit(openTag, token)) {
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
