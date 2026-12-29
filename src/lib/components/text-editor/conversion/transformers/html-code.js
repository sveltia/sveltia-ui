/**
 * Keeping code in an HTML block as text. No Markdown is read there, so neither the backticks nor
 * the fence around the code would keep the HTML in it from being live.
 */

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import {
  createState,
  $getRoot as getRoot,
  $getState as getState,
  $isTextNode as isTextNode,
  $setState as setState,
} from 'lexical';
import { findHtmlLines } from '../markdown/html-lines.js';
import { getAllNodes, isInlineCode } from '../nodes.js';
import { $rememberBackticks, writeCodeAsHtml } from './double-backticks.js';
import { withExportCache } from './export-cache.js';
import { createMarkKey, writeMark } from './export-marks.js';
import { isInRawElement } from './raw-elements.js';
import { getRawSyntax } from './raw-syntax.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Key of the marks put after each `<` in exported code.
 */
const CODE_KEY = createMarkKey('\uFDD0');
/**
 * Regular expression to match a mark, capturing the `<` before it, if any, and the key of the node.
 */
const MARK_REGEX = new RegExp(`(<?)${writeMark(CODE_KEY, '-([^\uFDD0]*)')}`, 'g');

/**
 * State of inline code or a code block holding its text if it was already in raw HTML in the
 * imported Markdown, where what it has is live. It’s then exported as it was, unless it’s edited.
 * It isn’t kept in JSON, which could come from another page.
 */
const liveCodeState = createState('suiLiveCode', {
  /**
   * Ignore the value in JSON.
   * @returns {string} Empty string.
   */
  parse: () => '',
});

/**
 * Check if the given code was already live in the imported Markdown, and hasn’t been edited since.
 * @param {LexicalNode} node Inline code or a code block.
 * @returns {boolean} Result.
 */
const isLiveCode = (node) => getState(node, liveCodeState) === node.getTextContent();
/**
 * Make the mark for the given code.
 * @param {LexicalNode} node Inline code or a code block.
 * @returns {string} Mark.
 */
const getMark = (node) => writeMark(CODE_KEY, `-${node.getKey()}`);

/**
 * Mark each `<` in the given code, to be escaped later if it’s in an HTML block. A code block has a
 * mark at the end of the opening fence as well: if that is in an HTML block, the whole code block
 * is escaped, as the code itself could end the HTML block.
 * @param {LexicalNode} node Inline code or a code block.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Marked Markdown.
 */
export const markCode = (node, markdown) => {
  if (!markdown.includes('<') || isLiveCode(node)) {
    return markdown;
  }

  const mark = getMark(node);

  return markdown.replace(/\n|$/, (end) => `${mark}${end}`).replaceAll('<', `<${mark}`);
};

/**
 * Mark each `<` in the given inline code; see {@link markCode}. It’s escaped right away next to raw
 * syntax with a backtick, which would be read as a part of the marker. In an element that only
 * CommonMark reads Markdown in, the code is written as HTML, which reads the same either way.
 * @param {TextNode} node Inline code.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Marked Markdown.
 */
export const markInlineCode = (node, markdown) => {
  if (!markdown.includes('<') || isLiveCode(node)) {
    return markdown;
  }

  if (isInRawElement(node)) {
    return writeCodeAsHtml(node, markdown);
  }

  const [before, after] = [node.getPreviousSibling(), node.getNextSibling()].map((sibling) =>
    isTextNode(sibling) ? (getRawSyntax(sibling) ?? '') : '',
  );

  return before.endsWith('`') || after.startsWith('`')
    ? markdown.replaceAll('<', '&#60;')
    : markCode(node, markdown);
};

/**
 * Get the keys of the nodes whose code is in an HTML block.
 * @param {string[]} lines Lines of the Markdown with the marks.
 * @returns {Set<string>} Keys.
 */
const findCodeKeysInHtml = (lines) => {
  // Code can’t start or end an HTML block, as it’s either not in one or escaped
  const htmlLines = findHtmlLines(
    lines.map((line) => line.replace(MARK_REGEX, (_mark, char) => (char ? '&#60;' : ''))),
  );

  return new Set(
    lines.flatMap((line, index) =>
      htmlLines[index].isInBlock ? [...line.matchAll(MARK_REGEX)].map(([, , key]) => key) : [],
    ),
  );
};

/**
 * Escape each `<` marked with {@link markCode} that is in an HTML block, and remove the marks.
 * @param {string} markdown Exported Markdown.
 * @param {boolean} hasHtml Whether the format has HTML blocks, unlike MDX.
 * @returns {string} Markdown.
 */
export const escapeCodeInHtml = (markdown, hasHtml) => {
  if (!markdown.includes(CODE_KEY)) {
    return markdown;
  }

  const keys = hasHtml ? findCodeKeysInHtml(markdown.split('\n')) : new Set();

  return markdown.replace(MARK_REGEX, (_mark, char, key) =>
    char && keys.has(key) ? '&#60;' : char,
  );
};

/**
 * Remember the code that is in raw HTML in the imported Markdown, so it’s exported as it was. The
 * HTML can only be in a list item or a blockquote, or the code would have been imported as raw
 * HTML. Called within an editor update.
 * @param {string} source Imported Markdown.
 * @param {() => string} exportMarked Function to export the content with the marks.
 */
export const $rememberLiveCode = (source, exportMarked) => {
  const allNodes = getAllNodes(getRoot().getChildren());

  $rememberBackticks(allNodes, source);

  // Without any HTML out of code, there’s nothing for the code to be in
  if (!allNodes.some((node) => isTextNode(node) && getRawSyntax(node)?.includes('<'))) {
    return;
  }

  const nodes = allNodes.filter(
    (node) => (isCodeNode(node) || isInlineCode(node)) && node.getTextContent().includes('<'),
  );

  if (!nodes.length) {
    return;
  }

  const keys = findCodeKeysInHtml(exportMarked().split('\n'));
  const lines = source.split('\n');
  const htmlLines = findHtmlLines(lines);

  const html = lines
    .filter((_line, index) => htmlLines[index].isInBlock && htmlLines[index].isCertain)
    .join('\n');

  // The cache is of the elements the code is in, whose nodes don’t change until all are checked
  withExportCache(() =>
    nodes.filter(
      (node) =>
        isInRawElement(node) ||
        // It has to be in raw HTML both ways, or saving it would make it live
        (keys.has(node.getKey()) &&
          node
            .getTextContent()
            .split('\n')
            .every((line) => !line.includes('<') || html.includes(line))),
    ),
  ).forEach((node) => {
    setState(node, liveCodeState, node.getTextContent());
  });
};
