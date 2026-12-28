/**
 * Removing the placeholders added to the Markdown from the nodes imported from it.
 */

import { $isLinkNode as isLinkNode } from '@lexical/link';
import {
  $createLineBreakNode as createLineBreakNode,
  $createTextNode as createTextNode,
  $isElementNode as isElementNode,
  $isTextNode as isTextNode,
  $setState as setState,
} from 'lexical';

import { unmaskSyntaxInLinkTitle } from './markdown/custom-syntax/mask.js';
import { removeImportPlaceholders } from './markdown/index.js';
import { HIDDEN_CHARS } from './markdown/placeholders.js';
import { LINE_BREAK_PLACEHOLDER } from './placeholder-chars.js';
import { $splitAbbreviation } from './transformers/abbreviation.js';
import { titleLineBreakState } from './transformers/link.js';
import {
  getImportedRawSyntax,
  markRawSyntax,
  markRawToken,
  rawSyntaxState,
} from './transformers/raw-syntax-nodes.js';
import { trustLinkPart } from './transformers/trusted-links.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 * @import { LinkNode } from '@lexical/link';
 */

/**
 * Regular expression to match the backslash before the placeholder of a hidden character.
 */
const ESCAPED_HIDDEN_CHAR_REGEX = new RegExp(
  `\\\\(?=[${HIDDEN_CHARS.map(([, placeholder]) => placeholder).join('')}])`,
  'g',
);

/**
 * Turn the placeholders of the line breaks in a text node, added by `joinMultilineLinks()`, into
 * line breaks. A line break in a text node would be exported as a character reference.
 * @param {TextNode} node Text node.
 * @returns {TextNode[]} Text nodes it has been split into, which can be the node itself.
 */
const splitAtLineBreaks = (node) => {
  const rawSyntax = getImportedRawSyntax(node);
  const text = rawSyntax ?? node.getTextContent();

  if (!text.includes(LINE_BREAK_PLACEHOLDER)) {
    return [node];
  }

  /** @type {TextNode[]} */
  const textNodes = [];

  /**
   * Add a text node before the node.
   * @param {string} content Text.
   * @param {((textNode: TextNode) => void)} [mark] Function to mark it as raw syntax with.
   */
  const addText = (content, mark) => {
    if (content) {
      const textNode = createTextNode(content).setFormat(node.getFormat());

      node.insertBefore(textNode);
      mark?.(textNode);
      textNodes.push(textNode);
    }
  };

  // A part of raw syntax is raw syntax, which can be typed into if the whole can
  const markRaw = node.getMode() === 'token' ? markRawToken : markRawSyntax;
  const markPart = rawSyntax === undefined ? undefined : markRaw;

  text.split(LINE_BREAK_PLACEHOLDER).forEach((part, index, parts) => {
    if (index) {
      node.insertBefore(createLineBreakNode());
    }

    // The backslash of a hard line break would be escaped, unless it’s raw syntax
    if (rawSyntax === undefined && index < parts.length - 1 && part.endsWith('\\')) {
      addText(part.slice(0, -1));
      addText('\\', markRawToken);
    } else {
      addText(part, markPart);
    }
  });

  node.remove();

  return textNodes;
};

/**
 * Get the link nodes among the given nodes and the nodes in them.
 * @param {LexicalNode[]} nodes Nodes.
 * @returns {LinkNode[]} Link nodes.
 */
export const getLinkNodes = (nodes) =>
  nodes.flatMap((node) => {
    if (!isElementNode(node)) {
      return [];
    }

    return [...(isLinkNode(node) ? [node] : []), ...getLinkNodes(node.getChildren())];
  });

/**
 * Remove the placeholders from the URL and title of an imported link.
 * @param {LinkNode} link Link node.
 */
const removeLinkPlaceholders = (link) => {
  const url = link.getURL();
  const title = link.getTitle();

  if (removeImportPlaceholders(url) !== url) {
    link.setURL(removeImportPlaceholders(url));
  }

  if (title) {
    // A character hidden from Lexical isn’t read as escaped, so the backslash of its escape is
    // still there, and would be escaped again on each save
    const newTitle = removeImportPlaceholders(
      unmaskSyntaxInLinkTitle(title).replace(ESCAPED_HIDDEN_CHAR_REGEX, ''),
    );

    if (newTitle !== title) {
      link.setTitle(newTitle);
    }

    if (title.includes(LINE_BREAK_PLACEHOLDER)) {
      setState(link, titleLineBreakState, newTitle);
    }
  }
};

/**
 * Remove the spaces or the backslash of a hard line break from the end of the Markdown a text node
 * was imported from, if it’s raw syntax. Lexical has moved them from the text to the line break
 * node, which exports them, so they would otherwise be doubled on each save. The Markdown has to
 * match the text, or the text would be taken as edited, and the syntax in it would be escaped.
 * @param {TextNode} node Text node.
 */
const removeLineBreakMarker = (node) => {
  const rawSyntax = getImportedRawSyntax(node);
  const [marker] = rawSyntax?.match(/(?<! ) {2,}$|\\$/) ?? [];

  if (rawSyntax && marker && !node.getTextContent().endsWith(marker)) {
    setState(node, rawSyntaxState, rawSyntax.slice(0, -marker.length));
  }
};

/**
 * Remove the placeholders added by `addImportPlaceholders()` from the imported nodes: the text, the
 * Markdown of raw syntax, and the URL and title of a link. The text of raw syntax is restored from
 * the Markdown it was imported from, as Lexical has removed its escapes, which are not escapes in
 * raw HTML; see `RAW_HTML`.
 * @param {LexicalNode[]} nodes Imported nodes.
 * @param {object} [options] Options.
 * @param {boolean} [options.trustLinks] Whether to trust the URLs and titles of the links, which
 * are from the Markdown of the value, or typed or pasted as Markdown by the user.
 */
export const removePlaceholders = (nodes, { trustLinks = true } = {}) => {
  nodes
    .flatMap((node) => (isElementNode(node) ? node.getAllTextNodes() : node))
    .filter((node) => isTextNode(node))
    .flatMap(splitAtLineBreaks)
    .forEach((node) => {
      removeLineBreakMarker(node);

      const text = node.getTextContent();
      const newText = removeImportPlaceholders(getImportedRawSyntax(node) ?? text);

      if (newText !== text) {
        node.setTextContent(newText);
      }

      $splitAbbreviation(node);
    });

  getLinkNodes(nodes).forEach((link) => {
    removeLinkPlaceholders(link);

    if (trustLinks) {
      trustLinkPart(link.getURL());
      trustLinkPart(link.getTitle());
    }
  });
};
