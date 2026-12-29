/**
 * Finding inline code in the HTML elements whose content kramdown doesn’t read as Markdown.
 */

import { $isTextNode as isTextNode } from 'lexical';
import { TAG_SOURCE, VOID_ELEMENTS } from '../markdown/html-elements.js';
import { getBlock, getInlineNodes } from '../nodes.js';
import { getCacheKey, getOrCacheResult } from './export-cache.js';
import { getRawSyntax } from './raw-syntax.js';

/**
 * @import { ElementNode, LexicalNode } from 'lexical';
 */

/**
 * Names of the elements in which kramdown reads Markdown, or which it takes for text within a
 * paragraph. The content of any other element is raw HTML.
 */
const MARKDOWN_ELEMENTS_REGEX = new RegExp(
  `^(?:${[
    'a|abbr|acronym|b|bdo|big|button|cite|caption|del|dfn|dt|em|h[1-6]|i|ins|label|legend|optgroup',
    'p|q|rb|rbc|rp|rt|rtc|ruby|select|small|span|strong|sub|sup|th|tt|address|article|aside|blockquote',
    'body|colgroup|dd|div|dl|fieldset|figcaption|footer|form|header|hgroup|html|head|iframe',
    'menu|li|main|map|nav|ol|pre|section|summary|table|tbody|td|thead|tfoot|tr|ul',
    ...VOID_ELEMENTS,
  ].join('|')})$`,
  'i',
);

/**
 * Regular expression to match a tag; see {@link TAG_SOURCE}.
 */
const TAG_REGEX = new RegExp(TAG_SOURCE, 'gi');

/**
 * Check if kramdown doesn’t read Markdown in the element with the given tag, by its name or the
 * `markdown` attribute.
 * @param {string} name Name.
 * @param {string} attributes Attributes.
 * @returns {boolean} Result.
 */
const isRawElement = (name, attributes) =>
  !MARKDOWN_ELEMENTS_REGEX.test(name) || /\smarkdown\s*=\s*["']?0/i.test(attributes);

/**
 * Get the keys of the inline code in the given block that is in an element whose content kramdown
 * doesn’t read as Markdown, like `<math>` or `<video>`, while CommonMark does.
 * @param {ElementNode} block Block.
 * @returns {Set<string>} Keys.
 */
const getRawElementCodeKeys = (block) => {
  /** @type {Set<string>} */
  const keys = new Set();
  /** @type {string | undefined} */
  let name;
  // Elements with the same name in it
  let depth = 0;

  getInlineNodes(block).forEach((node) => {
    if (!isTextNode(node)) {
      return;
    }

    if (node.hasFormat('code')) {
      if (name) {
        keys.add(node.getKey());
      }

      return;
    }

    [...(getRawSyntax(node) ?? '').replace(/<!--[^]*?-->/g, '').matchAll(TAG_REGEX)].forEach(
      ([, isClosing, tagName, attributes]) => {
        const lowerCaseName = tagName.toLowerCase();

        // The first element that is open has everything up to its closing tag
        if (!name) {
          if (!isClosing && !attributes.endsWith('/') && isRawElement(tagName, attributes)) {
            name = lowerCaseName;
            depth = 1;
          }
        } else if (lowerCaseName === name && !attributes.endsWith('/')) {
          depth += isClosing ? -1 : 1;
          name = depth ? name : undefined;
        }
      },
    );
  });

  return keys;
};

/**
 * Check if the given inline code is in an element that kramdown reads as raw HTML; see
 * {@link getRawElementCodeKeys}.
 * @param {LexicalNode} node Inline code.
 * @returns {boolean} Result.
 */
export const isInRawElement = (node) => {
  const block = getBlock(node);

  return (
    !!block &&
    getOrCacheResult(getCacheKey('element', block.getKey()), () =>
      getRawElementCodeKeys(block),
    ).has(node.getKey())
  );
};
