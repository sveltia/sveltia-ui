/**
 * Keeping the text format of an inline editor component, like the bold in `**![a](b)**`. The node
 * of a component has no format, as it’s not a text node, so the format is kept as its state.
 */

/* eslint-disable no-bitwise -- a format is a bit field */

import {
  $getState as getState,
  $isTextNode as isTextNode,
  $setState as setState,
  createState,
  IS_BOLD,
  IS_ITALIC,
  IS_STRIKETHROUGH,
  TextNode,
} from 'lexical';

import { isWordChar } from '../markdown/syntax.js';
import { RAW_TEXT_PLACEHOLDER } from '../placeholder-chars.js';
import { cacheResult, getCachedResult, getCacheKey } from './export-cache.js';

/**
 * @import { TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { LexicalNode } from 'lexical';
 */

/**
 * State of a component node holding the format of the text it was imported from, as a bit field
 * like that of a text node.
 */
const componentFormatState = createState('suiFormat', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {number} Format, or `0` if there’s none.
   */
  parse: (value) => (typeof value === 'number' ? value : 0),
});

/**
 * Regular expression to match punctuation or a symbol at either end of the text.
 */
const PUNCTUATION_REGEX = /[\p{P}\p{S}]/u;

/**
 * Get the format of the given node that’s written with markers around the text. Inline code, whose
 * backticks are part of it, is left out, and so are the formats Markdown has no syntax for, like an
 * underline.
 * @param {LexicalNode} node Text node or any other inline node.
 * @returns {number} Format, or `0` if there’s none.
 */
export const getNodeFormat = (node) =>
  (isTextNode(node) ? node.getFormat() : getState(node, componentFormatState)) &
  (IS_BOLD | IS_ITALIC | IS_STRIKETHROUGH);

/**
 * Get the character at the start or the end of the given node as exported. Inline code has its
 * backticks there. A component is taken for punctuation, like the `<` of a tag.
 * @param {LexicalNode} node Text node or component node.
 * @param {boolean} isStart Whether to get the first character rather than the last one.
 * @returns {string | undefined} Character.
 */
const getEdgeChar = (node, isStart) => {
  if (!isTextNode(node) || node.hasFormat('code')) {
    return '`';
  }

  return node.getTextContent().match(isStart ? /^./su : /.$/su)?.[0];
};

/**
 * Check if the given format can be exported on one side of a component. The format can go on in the
 * text next to the component, so the markers are where it ends. Between a word character and
 * punctuation, they would be read as text. Between two word characters, italic text needs `*`
 * instead of `_`, while the text and the component are exported apart from each other.
 * @param {LexicalNode} component Component node.
 * @param {number} format Format.
 * @param {'getPreviousSibling' | 'getNextSibling'} method Method to get the next node on that side.
 * @returns {boolean} Result.
 */
const canEndFormat = (component, format, method) => {
  const isNext = method === 'getNextSibling';
  /** @type {string[]} */
  const cacheKeys = [];
  let last = component;
  /** @type {LexicalNode | null} */
  let sibling = component;
  /** @type {boolean | undefined} */
  let result;

  // All the nodes up to the end have the same result
  while (sibling?.isInline() && (getNodeFormat(sibling) & format) === format) {
    const cacheKey = getCacheKey('format', method, format, sibling.getKey());

    result = getCachedResult(cacheKey);

    if (result !== undefined) {
      break;
    }

    cacheKeys.push(cacheKey);
    last = sibling;
    sibling = sibling[method]();
  }

  if (result === undefined) {
    const char = getEdgeChar(last, !isNext) ?? ' ';

    result =
      !isTextNode(sibling) ||
      // The markers of another format of the text come in between, which are punctuation
      !!(getNodeFormat(sibling) & ~format) ||
      !isWordChar(getEdgeChar(sibling, isNext)) ||
      !(PUNCTUATION_REGEX.test(char) || (format & IS_ITALIC && isWordChar(char)));
  }

  cacheKeys.forEach((cacheKey) => {
    cacheResult(cacheKey, result);
  });

  return result;
};

/**
 * Get the text format the given component is exported with.
 * @param {LexicalNode} node Component node.
 * @returns {number} Format, or `0` if there’s none or it can’t be exported where the component is.
 */
export const getComponentFormat = (node) => {
  const format = getNodeFormat(node);

  return format &&
    canEndFormat(node, format, 'getPreviousSibling') &&
    canEndFormat(node, format, 'getNextSibling')
    ? format
    : 0;
};

/**
 * Get a view of the given component node as a text node with the format of the component, so
 * Lexical can export its format and that of the text next to it as one.
 * @param {LexicalNode} node Component node.
 * @returns {TextNode} View with a placeholder as its text.
 */
export const getComponentTextView = (node) => {
  const { __key, __parent, __prev, __next } = node.getLatest();
  /** @type {TextNode} */
  const view = Object.create(TextNode.prototype);

  return Object.assign(view, {
    __key,
    __parent,
    __prev,
    __next,
    __format: getComponentFormat(node),
    __text: RAW_TEXT_PLACEHOLDER,
    /**
     * Get the latest version of the node, which is the view itself.
     * @returns {TextNode} View.
     */
    getLatest: () => view,
  });
};

/**
 * Make the transformer of an inline editor component keep the format of the text it replaces.
 * @param {Transformer} transformer Transformer.
 * @param {(node: TextNode) => TextNode} getFormatExportNode Function to get the view of a node to
 * export its format with, where its siblings have their format as well.
 * @returns {Transformer} Transformer. One for a block component is returned as is.
 */
export const keepComponentFormat = (transformer, getFormatExportNode) => {
  if (transformer.type !== 'text-match') {
    return transformer;
  }

  const { export: exportComponent, replace } = transformer;

  return /** @type {TextMatchTransformer} */ ({
    ...transformer,
    replace:
      replace &&
      ((node, match) => {
        const format = node.getFormat();
        const parent = node.getParent();
        const previous = node.getPreviousSibling();
        const next = node.getNextSibling();
        const result = replace(node, match);
        const component = previous ? previous.getNextSibling() : parent?.getFirstChild();

        // The component can leave the text as it is, or remove it
        if (format && component && !isTextNode(component) && !component.is(next)) {
          setState(component, componentFormatState, format);
        }

        return result;
      }),
    export:
      exportComponent &&
      ((node, exportChildren, exportFormat) => {
        const markdown = exportComponent(node, exportChildren, exportFormat);

        if (markdown) {
          cacheResult(getCacheKey('bracket', node.getKey()), markdown.endsWith(']'));
        }

        return markdown && getComponentFormat(node)
          ? exportFormat(
              getFormatExportNode(getComponentTextView(node)),
              RAW_TEXT_PLACEHOLDER,
            ).replace(RAW_TEXT_PLACEHOLDER, () => markdown)
          : markdown;
      }),
  });
};
