/**
 * Removing the placeholders added to the Markdown from the nodes imported from it.
 */

import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $generateNodesFromMarkdownString as generateNodesFromMarkdownString } from '@lexical/markdown';
import { $isQuoteNode as isQuoteNode } from '@lexical/rich-text';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $isElementNode as isElementNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
  $setState as setState,
} from 'lexical';

import { getAllNodes } from './nodes.js';
import { unmaskSyntaxInLinkTitle } from './markdown/custom-syntax/mask.js';
import { removeImportPlaceholders } from './markdown/index.js';
import { HIDDEN_CHARS } from './markdown/placeholders.js';
import { ATTACHED_BEFORE_PLACEHOLDER, LINE_BREAK_PLACEHOLDER } from './placeholder-chars.js';
import { $splitAbbreviation } from './transformers/abbreviation.js';
import { $rememberEscapedBang } from './transformers/escaped-bang.js';
import { $rememberAttachedBlocks } from './transformers/attribute-list-marks.js';
import { updateLinkSource } from './transformers/link.js';
import {
  getImportedRawSyntax,
  markRawSyntax,
  markRawToken,
  rawSyntaxState,
} from './transformers/raw-syntax-nodes.js';
import { $rememberCodePipes } from './transformers/table-pipes.js';
import { trustLinkPart } from './transformers/trusted-links.js';

/**
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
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
 * Create a line break node for a hard line break made with a backslash. Lexical has no function to
 * do that, but its Markdown import keeps the backslash in the node, which it doesn’t show.
 * @returns {LexicalNode} Line break node.
 */
const $createHardLineBreakNode = () => {
  const [paragraph] = generateNodesFromMarkdownString('a\\\nb', []);

  return /** @type {LexicalNode} */ (
    /** @type {ElementNode} */ (paragraph).getChildren().find(isLineBreakNode)
  );
};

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
  // The backslash of a hard line break would be escaped as text, so it’s kept by the line break
  // node instead, unless it’s raw syntax
  let isHardBreak = false;

  text.split(LINE_BREAK_PLACEHOLDER).forEach((part, index, parts) => {
    if (index) {
      node.insertBefore(isHardBreak ? $createHardLineBreakNode() : createLineBreakNode());
    }

    isHardBreak = rawSyntax === undefined && index < parts.length - 1 && part.endsWith('\\');
    addText(isHardBreak ? part.slice(0, -1) : part, markPart);
  });

  node.remove();

  return textNodes;
};

/**
 * Remove the placeholders from the URL and title of an imported link, and trust them.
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
  }

  updateLinkSource(link);

  // The link is from the Markdown of the value, or typed or pasted as Markdown by the user
  trustLinkPart(link.getURL());
  trustLinkPart(link.getTitle());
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
 * Move an attribute list out of a blockquote if it’s on the line right after it, which Lexical
 * takes for a part of the quote. The list applies to the quote then, rather than to a paragraph
 * in it.
 * @param {TextNode} node Text node.
 */
const $moveAttributeList = (node) => {
  if (!getImportedRawSyntax(node)?.startsWith(ATTACHED_BEFORE_PLACEHOLDER)) {
    return;
  }

  const quote = node.getParents().find(isQuoteNode);
  const lineBreak = node.getPreviousSibling();

  if (quote && isLineBreakNode(lineBreak)) {
    // The line after the list is a paragraph of its own
    const [nextLineBreak, ...siblings] = node.getNextSiblings();

    if (siblings.length) {
      quote.insertAfter(createParagraphNode().append(...siblings));
    }

    nextLineBreak?.remove();
    lineBreak.remove();
    quote.insertAfter(createParagraphNode().append(node));
  }
};

/**
 * Remove the placeholders added by `addImportPlaceholders()` from the imported nodes: the text, the
 * Markdown of raw syntax, and the URL and title of a link. The text of raw syntax is restored from
 * the Markdown it was imported from, as Lexical has removed its escapes, which are not escapes in
 * raw HTML; see `RAW_HTML`.
 * @param {LexicalNode[]} nodes Imported nodes.
 */
export const removePlaceholders = (nodes) => {
  const textNodes = nodes
    .flatMap((node) => (isElementNode(node) ? node.getAllTextNodes() : node))
    .filter((node) => isTextNode(node))
    .flatMap(splitAtLineBreaks);

  textNodes.forEach((node) => {
    removeLineBreakMarker(node);

    const text = node.getTextContent();
    const newText = removeImportPlaceholders(getImportedRawSyntax(node) ?? text);

    $rememberCodePipes(node, newText);
    $rememberEscapedBang(node);

    if (newText !== text) {
      node.setTextContent(newText);
    }

    $splitAbbreviation(node);
    $moveAttributeList(node);
  });

  // Once each list is in its place
  textNodes.forEach($rememberAttachedBlocks);

  getAllNodes(nodes).filter(isLinkNode).forEach(removeLinkPlaceholders);
};
