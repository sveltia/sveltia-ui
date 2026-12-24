/**
 * Importing links that have images in their text, like `[![a](/a.png) b](/c)`. Lexical has no
 * images, and reads the `[a](/a.png)` in an image as a link, which makes the link around it text.
 */

import { $isLinkNode as isLinkNode } from '@lexical/link';

import { mapCodeSpans } from '../markdown/code-spans.js';
import {
  IMAGE_SOURCE,
  LINK_RESOURCE_SOURCE,
  LINK_TEXT_WITH_IMAGE,
} from '../markdown/link-image-syntax.js';
import { INLINE_HTML_REGEX, UNESCAPED_LOOKBEHIND } from '../markdown/syntax.js';
import { LINK } from './link.js';
import { markRawToken } from './raw-syntax-nodes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { TextNode } from 'lexical';
 */

/**
 * Regular expression to match a link with an image in its text: an inline link, like
 * `[![a](b)](c)`, a reference link, like `[![a](b)][c]`, or just the brackets. The parentheses that
 * aren’t those of a link are matched as well.
 */
const LINK_WITH_IMAGE_REGEX = new RegExp(
  [
    // Not an image, unless the `!` is escaped
    String.raw`(?=\[)${UNESCAPED_LOOKBEHIND}(?<!(?<!\\)!)`,
    String.raw`\[(${LINK_TEXT_WITH_IMAGE})\]`,
    String.raw`(?:${LINK_RESOURCE_SOURCE}|(\[[^\[\]]*\]|\([^()]*\)))?`,
  ].join(''),
);

/**
 * Regular expression to match the start of raw HTML that can have a `](` in it: a comment, a
 * declaration, a processing instruction, or a quoted attribute value.
 */
const HTML_WITH_BRACKETS_REGEX = /<(?:[!?]|[A-Za-z][^<>]*=\s*["'])/;
/**
 * All the inline HTML in a text.
 */
const GLOBAL_INLINE_HTML_REGEX = new RegExp(INLINE_HTML_REGEX.source, 'g');

/**
 * Check if raw HTML starts in a link text and doesn’t end in it. It comes before the link, as
 * CommonMark reads it, so the brackets aren’t those of a link.
 * @param {string} linkText Link text.
 * @returns {boolean} Result.
 */
const hasOpenHtml = (linkText) =>
  linkText.includes('<') &&
  HTML_WITH_BRACKETS_REGEX.test(
    mapCodeSpans(linkText, {
      /**
       * Leave out the code spans.
       * @returns {string} Nothing.
       */
      inside: () => '',
    }).replace(GLOBAL_INLINE_HTML_REGEX, ''),
  );

/**
 * Import-only transformer for a link with an image in its text, which the image transformers then
 * read. An inline link becomes a link node. The brackets of a reference link, or of other text,
 * can’t be anything else, so they’re raw syntax, kept as they are. An editor component that
 * matches the whole link, like a linked image, comes first.
 * @type {TextMatchTransformer}
 */
export const LINK_WITH_IMAGE = {
  dependencies: LINK.dependencies,
  /**
   * Leave the export to `LINK` and `BLOCK_SYNTAX_ESCAPE`.
   * @returns {null} Nothing.
   */
  export: () => null,
  importRegExp: LINK_WITH_IMAGE_REGEX,
  /**
   * Leave brackets that are in raw HTML alone.
   * @param {TextNode} _node Text node.
   * @param {RegExpMatchArray} match Match.
   * @returns {number | false} End index, or `false` to leave the text to other transformers.
   */
  getEndIndex: (_node, match) =>
    // The pattern has no `g` flag, so the match has an index
    !hasOpenHtml(match[1]) && /** @type {number} */ (match.index) + match[0].length,
  // Never used as a shortcut
  regExp: /(?!)/,
  /**
   * Import the link or the brackets.
   * @param {TextNode} node Text node with the matched text.
   * @param {RegExpMatchArray} match Match.
   * @returns {void | TextNode} Text node of the link text, for Lexical to go on with.
   */
  replace: (node, match) => {
    // Links don’t nest
    if (isLinkNode(node.getParent())) {
      return undefined;
    }

    const [text, linkText, ...rest] = match;
    const destination = rest.slice(0, -1);
    const { length } = linkText;

    if (rest.at(-1) === undefined && text[length + 2] === '(') {
      // Lexical would look for a link in the link text, so it gets a stand-in of the same length
      const linkTextNode = LINK.replace?.(
        node,
        /** @type {RegExpMatchArray} */ (
          Object.assign([text, 'x'.repeat(length), ...destination], {
            index: match.index,
            input: match.input,
          })
        ),
      );

      linkTextNode?.setTextContent(linkText);

      return linkTextNode;
    }

    const [opening, content, closing] = node.splitText(1, length + 1);

    markRawToken(opening);
    markRawToken(closing);

    return content;
  },
  type: 'text-match',
};

/**
 * Regular expression to match an image that isn’t escaped.
 */
const IMAGE_REGEX = new RegExp(String.raw`(?=!)${UNESCAPED_LOOKBEHIND}${IMAGE_SOURCE}`);

/**
 * Import-only transformer for an image in a link that no editor component reads. Elsewhere an
 * inline image is imported as `!` and a link, but a link can’t be in a link, so it’s raw syntax,
 * kept as it is. So is a reference image anywhere, like `![a][b]`, which isn’t a link.
 * @type {TextMatchTransformer}
 */
export const IMAGE_IN_LINK = {
  ...LINK_WITH_IMAGE,
  dependencies: [],
  importRegExp: IMAGE_REGEX,
  /**
   * Only match an image in a link, or a reference image.
   * @param {TextNode} node Text node.
   * @param {RegExpMatchArray} match Match.
   * @returns {number | false} End index, or `false` to leave the image to other transformers.
   */
  getEndIndex: (node, match) =>
    // The pattern has no `g` flag, so the match has an index
    (match[0].endsWith(']') || isLinkNode(node.getParent())) &&
    /** @type {number} */ (match.index) + match[0].length,
  replace: markRawToken,
};
