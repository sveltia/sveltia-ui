/**
 * Finding the lines of a script or a style sheet in an HTML block, where neither HTML nor a
 * character reference is read.
 */

import { $isLineBreakNode as isLineBreakNode, $isTextNode as isTextNode } from 'lexical';
import { readHtml } from '../markdown/html-state.js';
import { getCacheKey, getOrCacheResult } from './export-cache.js';
import { getRawSyntaxSource } from './raw-syntax-nodes.js';

/**
 * @import { ElementNode, LexicalNode } from 'lexical';
 * @import { HtmlState } from '../markdown/html-state.js';
 */

/**
 * Regular expression to match a text that is a single code span, so there’s no other run of as many
 * backticks in it.
 */
const CODE_SPAN_REGEX = /^(`+)(?!`)(?:(?!(?<!`)\1(?!`))[^])*(?<!`)\1$/;

/**
 * Check if a text is a single code span, in which there’s no HTML.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
export const isCodeSpan = (text) => CODE_SPAN_REGEX.test(text);

/**
 * Names of the elements whose content is a script or a style sheet.
 */
export const SCRIPT_ELEMENTS = ['script', 'style'];

/**
 * Names of the elements in which a {@link SCRIPT_ELEMENTS script or style tag} is text, or is read
 * in another way.
 */
const OTHER_CONTENT_ELEMENTS = [
  'iframe',
  'math',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
  'select',
  'svg',
  'textarea',
  'title',
  'xmp',
];

/**
 * Get the text of the given node as HTML. Ordinary text is escaped once saved, and so may be a tag
 * in raw syntax the user has edited, so neither starts a script.
 * @param {LexicalNode} node Node.
 * @returns {string} HTML.
 */
const getHtml = (node) => {
  if (isLineBreakNode(node)) {
    return '\n';
  }

  const text = node.getTextContent();
  const source = isTextNode(node) ? getRawSyntaxSource(node) : undefined;

  if (source === undefined || isCodeSpan(text)) {
    return text.replaceAll('<', ' ');
  }

  return text === source ? text : text.replace(/<(?=script|style)/gi, ' ');
};

/**
 * Get the keys of the children of the given element that are within a script or a style sheet that
 * starts and ends in other nodes.
 * @param {ElementNode} element Element.
 * @returns {Set<string>} Keys.
 */
const getScriptNodeKeys = (element) => {
  /** @type {Set<string>} */
  const keys = new Set();
  /** @type {HtmlState | undefined} */
  let state;

  element.getChildren().forEach((node) => {
    const previousState = state;

    state = readHtml(getHtml(node), state, [...SCRIPT_ELEMENTS, ...OTHER_CONTENT_ELEMENTS]);

    if (state === previousState && SCRIPT_ELEMENTS.includes(state?.end?.slice(2) ?? '')) {
      keys.add(node.getKey());
    }
  });

  return keys;
};

/**
 * Check if the given node is within a script or a style sheet in an HTML block, which starts and
 * ends in other nodes.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
export const isInScript = (node) => {
  const parent = node.getParent();

  return (
    !!parent &&
    getOrCacheResult(getCacheKey('script', parent.getKey()), () => getScriptNodeKeys(parent)).has(
      node.getKey(),
    )
  );
};
