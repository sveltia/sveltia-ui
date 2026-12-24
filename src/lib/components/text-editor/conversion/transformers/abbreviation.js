/**
 * Keeping abbreviation definitions, like `*[HTML]: Hyper Text`, as they are edited. A line is split
 * into several nodes of raw syntax, whose Markdown starts with `ABBREVIATION_PLACEHOLDER`.
 */

import { $isTextNode as isTextNode, $setState as setState } from 'lexical';

import { escapeAddedHtml } from '../link-safety.js';
import {
  ABBREVIATION_DEFINITION_REGEX,
  ABBREVIATION_PLACEHOLDER,
} from '../markdown/block-structure.js';
import { removeImportPlaceholders } from '../markdown/placeholders.js';
import { CODE_SPAN_SOURCE, HTML_OR_REFERENCE_SOURCES } from '../markdown/syntax.js';
import { cacheResult, getCachedResult, getCacheKey } from './export-cache.js';
import { getNodesOnLine } from './line-nodes.js';
import { getImportedRawSyntax, isAtLineStart, rawSyntaxState } from './raw-syntax-nodes.js';

/**
 * @import { TextNode } from 'lexical';
 */

/**
 * Check if raw syntax is a part of an abbreviation definition.
 * @param {string} markdown Markdown a text node was imported from.
 * @returns {boolean} Result.
 */
export const isAbbreviationSyntax = (markdown) => markdown.startsWith(ABBREVIATION_PLACEHOLDER);

/**
 * Regular expression to match the syntax in an abbreviation definition that is kept if the line is
 * no longer one: escapes, code spans, inline HTML, autolinks and character references. A code span
 * and an escape are included because a tag in them is not HTML.
 */
const ABBREVIATION_SYNTAX_REGEX = new RegExp(
  `(?:${[CODE_SPAN_SOURCE, String.raw`\\[!-/:-@[-\`{-~]`, ...HTML_OR_REFERENCE_SOURCES].join(
    '|',
  )})+`,
  'g',
);

/**
 * Check if the line the given text node is on is an abbreviation definition as it’s exported. Text
 * other than raw syntax is escaped, so an asterisk in it is no syntax. The line isn’t a definition
 * if any of its label is formatted or in a link, whose markers would come before or within it.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isInAbbreviationDefinition = (node) => {
  const cached = getCachedResult(getCacheKey('abbreviation', node.getKey()));

  if (cached !== undefined) {
    return cached;
  }

  const line = getNodesOnLine(node);

  const text = line
    .map((sibling) => {
      if (!isTextNode(sibling)) {
        return '-';
      }

      return getImportedRawSyntax(sibling)
        ? sibling.getTextContent()
        : sibling.getTextContent().replace(/[*\\]/g, '-');
    })
    .join('');

  const labelLength = text.match(ABBREVIATION_DEFINITION_REGEX)?.[0].length ?? 0;
  let offset = 0;

  const hasPlainLabel = line.every((sibling) => {
    const isInLabel = offset < labelLength;

    offset += isTextNode(sibling) ? sibling.getTextContentSize() : 1;

    return !isInLabel || !isTextNode(sibling) || !sibling.getFormat();
  });

  const result = !!labelLength && hasPlainLabel && !node.getParent()?.isInline();

  // The nodes on the line share the result, so the line is only read once
  line.forEach((sibling) => {
    cacheResult(getCacheKey('abbreviation', sibling.getKey()), result);
  });

  return result;
};

/**
 * Check if raw syntax is a part of a line that used to be an abbreviation definition, but has been
 * edited since, and has to be read as ordinary text. It would otherwise be saved without escapes,
 * like `[A]: b`, which is a link reference definition, once the `*` is removed. The start of the
 * line and any edited part are ordinary text then, as is text at the start of a new line, which
 * could be block syntax there. The rest, like a tag, is still the Markdown it was; see
 * {@link $splitAbbreviation}.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown the node was imported from.
 * @returns {boolean} Result.
 */
export const isFormerAbbreviation = (node, markdown) => {
  if (!isAbbreviationSyntax(markdown)) {
    return false;
  }

  const importedText = removeImportPlaceholders(markdown);

  return (
    (importedText !== node.getTextContent() ||
      ABBREVIATION_DEFINITION_REGEX.test(importedText) ||
      (isAtLineStart(node) && importedText.search(ABBREVIATION_SYNTAX_REGEX) !== 0)) &&
    !isInAbbreviationDefinition(node)
  );
};

/**
 * Get the Markdown of a part of an abbreviation definition. HTML or a script link typed as text
 * would otherwise be saved as such.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown the node was imported from.
 * @returns {string} Markdown.
 */
export const getAbbreviationMarkdown = (node, markdown) => {
  const importedText = removeImportPlaceholders(markdown);
  const text = node.getTextContent();

  return importedText === text
    ? text
    : escapeAddedHtml(text, importedText, { isLineEnd: !isTextNode(node.getNextSibling()) });
};

/**
 * Split a text node imported from an abbreviation definition around the HTML and the like in it, so
 * they’re still exported as is once the `*` is removed, while the text around them is escaped. The
 * label is left alone.
 * @param {TextNode} node Text node whose placeholders have been removed.
 */
export const $splitAbbreviation = (node) => {
  if (!isAbbreviationSyntax(getImportedRawSyntax(node) ?? '')) {
    return;
  }

  const text = node.getTextContent();
  const labelLength = text.match(ABBREVIATION_DEFINITION_REGEX)?.[0].length ?? 0;

  const offsets = [...text.slice(labelLength).matchAll(ABBREVIATION_SYNTAX_REGEX)].flatMap(
    ({ 0: syntax, index }) => [labelLength + index, labelLength + index + syntax.length],
  );

  if (offsets.length) {
    node.splitText(...offsets).forEach((piece) => {
      setState(piece, rawSyntaxState, `${ABBREVIATION_PLACEHOLDER}${piece.getTextContent()}`);
    });
  }
};
