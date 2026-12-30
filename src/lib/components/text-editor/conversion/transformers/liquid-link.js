/**
 * Keeping Liquid code, and links with it in their destination, as used by Jekyll, in Markdown
 * without a syntax that would read it.
 */

import {
  $getState as getState,
  $isTextNode as isTextNode,
  $setState as setState,
  createState,
  TextNode,
} from 'lexical';

import { countBackticks, hasAddedHtml, hasUnsafeLink } from '../link-safety.js';
import { hasAddedAttributeList } from '../markdown/attribute-lists.js';
import { LIQUID_CODE_REGEX, LIQUID_LINK_SOURCE } from '../markdown/liquid-syntax.js';
import { LESS_THAN_PLACEHOLDER, LIQUID_PIPE_PLACEHOLDER } from '../placeholder-chars.js';
import { removeImportPlaceholders } from '../markdown/placeholders.js';
import { UNESCAPED_LOOKBEHIND } from '../markdown/syntax.js';
import { cacheResult, getCachedResult, getCacheKey } from './export-cache.js';
import { getNodesOnLine } from './line-nodes.js';
import {
  getImportedRawSyntax,
  getRawSyntaxSource,
  IMPORT_ONLY,
  markRawSyntax,
  rawSyntaxState,
} from './raw-syntax-nodes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { LexicalEditor, LexicalNode } from 'lexical';
 */

/**
 * Regular expression to match a link or an image with Liquid code in its destination.
 */
const LIQUID_LINK_REGEX = new RegExp(`(?=!?\\[)${UNESCAPED_LOOKBEHIND}${LIQUID_LINK_SOURCE}`);
/**
 * Global regular expression to match a link or an image with Liquid code, or Liquid code on its
 * own.
 */
const LIQUID_REGEX = new RegExp(`${LIQUID_LINK_REGEX.source}|${LIQUID_CODE_REGEX.source}`, 'g');

/**
 * What a text node with Liquid code is: a link or an image, or nothing but the code.
 * @typedef {'link' | 'code'} LiquidKind
 */

/**
 * State of a text node with raw syntax that is a link with Liquid code, or the code itself, or a
 * piece of one. Its raw syntax is kept up to date as the text is edited; see
 * {@link registerLiquidLinkEditing}.
 */
const liquidLinkState = createState('suiLiquidLink', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {LiquidKind | undefined} What the node is, or `undefined` for any other node.
   */
  parse: (value) => (value === 'link' || value === 'code' ? value : undefined),
});

/**
 * Update the Markdown of a node as its text is edited. The pipes in the code in a table cell stay
 * as they are; see `createTableTransformer()`.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown.
 */
const $setMarkdown = (node, markdown) => {
  setState(
    node,
    rawSyntaxState,
    getImportedRawSyntax(node)?.includes(LIQUID_PIPE_PLACEHOLDER)
      ? markdown.replaceAll('|', LIQUID_PIPE_PLACEHOLDER)
      : markdown,
  );
};

/**
 * Get the first link with Liquid code, or the first Liquid code, in the given text, if it can be
 * saved as is.
 * @param {string} text Text.
 * @param {LiquidKind | undefined} kind What to look for.
 * @returns {string | undefined} Link or code, or `undefined` if there is none, or it’s unsafe.
 */
const findSafeLiquidLink = (text, kind) => {
  const [link] =
    text.match(kind === 'code' ? new RegExp(LIQUID_CODE_REGEX.source) : LIQUID_LINK_REGEX) ?? [];

  return link && !hasUnsafeLink(link) ? link : undefined;
};

/**
 * Check if a link has code that isn’t in the one it was edited from, so it was typed as text: HTML,
 * a backtick, or an attribute list that can run a script.
 * @param {string} text Edited link.
 * @param {string} source Link it was edited from.
 * @returns {boolean} Result.
 */
const hasAddedCode = (text, source) =>
  hasAddedHtml(text, source) ||
  countBackticks(text) > countBackticks(source) ||
  hasAddedAttributeList(text, source);

/**
 * Get where the links with Liquid code, and any other Liquid code, that can be saved as is are in
 * the given text.
 * @param {string} text Text.
 * @param {boolean} imageOnly Whether to only look for images, like within a link.
 * @returns {{ start: number, end: number }[]} Ranges in order.
 */
const getSafeLinkRanges = (text, imageOnly) =>
  [...text.matchAll(LIQUID_REGEX)]
    .filter(({ 0: link }) => !(imageOnly && link.startsWith('[')) && !hasUnsafeLink(link))
    .map(({ 0: link, index }) => ({ start: index, end: index + link.length }));

/**
 * Check if the given text node is a link with Liquid code that can be saved as is, or a piece of
 * one along with the text next to it.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isPartOfSafeLink = (node) => {
  const text = node.getTextContent();
  // A link can’t have another link in it
  const imageOnly = !!node.getParent()?.isInline();

  if (
    getSafeLinkRanges(text, imageOnly).some(({ start, end }) => start === 0 && end === text.length)
  ) {
    return true;
  }

  const cached = getCachedResult(getCacheKey('liquid', node.getKey()));

  if (cached !== undefined) {
    return cached;
  }

  /** @type {TextNode[][]} */
  const runs = [[]];

  // Only text can be a part of the link
  getNodesOnLine(node).forEach((sibling) => {
    if (isTextNode(sibling)) {
      runs[runs.length - 1].push(sibling);
    } else {
      runs.push([]);
    }
  });

  let result = false;

  // The nodes on the line are looked up in the links together, so the line is only read once
  runs.forEach((run) => {
    const ranges = getSafeLinkRanges(
      run.map((sibling) => sibling.getTextContent()).join(''),
      imageOnly,
    );

    let end = 0;
    let index = 0;

    run.forEach((sibling) => {
      const start = end;

      end += sibling.getTextContentSize();

      while (index < ranges.length && ranges[index].end < end) {
        index += 1;
      }

      const isPart = index < ranges.length && ranges[index].start <= start;

      cacheResult(getCacheKey('liquid', sibling.getKey()), isPart);

      if (sibling.is(node)) {
        result = isPart;
      }
    });
  });

  return result;
};

/**
 * Check if raw syntax used to be a link with Liquid code, or a piece of one, but has been edited so
 * that there is no longer a link that can be saved as is, so it’s ordinary text.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isBrokenLiquidLink = (node) => {
  if (!getState(node, liquidLinkState)) {
    return false;
  }

  return getRawSyntaxSource(node) !== node.getTextContent() || !isPartOfSafeLink(node);
};

/**
 * Check if the given link or code can be exported as is: it has no link that runs a script, and no
 * `<` that was hidden from the import. The latter comes from a code span or a link over lines that
 * can’t be imported as one, so a tag in it would become active without the code span.
 * @param {string} text Text with the import placeholders.
 * @returns {boolean} Result.
 */
const canKeepSource = (text) =>
  !text.includes(LESS_THAN_PLACEHOLDER) && !hasUnsafeLink(removeImportPlaceholders(text));

/**
 * Import-only transformer that marks a link or an image whose destination has Liquid code with
 * whitespace, like `[a]({% link a.md %})`, so it’s exported as is. CommonMark doesn’t read it as a
 * link, so it would be imported as text, whose brackets and underscores are escaped.
 * @type {TextMatchTransformer}
 * @see https://github.com/decaporg/decap-cms/issues/4360
 */
export const RAW_LIQUID_LINK = {
  ...IMPORT_ONLY,
  importRegExp: LIQUID_LINK_REGEX,
  /**
   * Mark the text node as raw syntax, unless the link, or a link or an image in its text, has a
   * scheme that runs a script, or a hidden tag. It stays escaped then.
   * @param {TextNode} node Text node with the matched text.
   */
  replace: (node) => {
    if (canKeepSource(node.getTextContent())) {
      markRawSyntax(node);
      setState(node, liquidLinkState, 'link');
    }
  },
};

/**
 * Import-only transformer that keeps Liquid code outside a link as it is if it has anything that is
 * escaped in text, or read as Markdown, like `{% include a.html b="*c*" %}`. Any other code is
 * ordinary text.
 * @type {TextMatchTransformer}
 */
export const RAW_LIQUID_CODE = {
  ...IMPORT_ONLY,
  importRegExp: new RegExp(
    [
      `(?=\\{)${UNESCAPED_LOOKBEHIND}`,
      // The pipe of a filter in a table cell is one as well
      `(?=\\{[^{}\\n]*\\{?[^{}\\n]*[*_~\`&<[\\\\${LIQUID_PIPE_PLACEHOLDER}])`,
      `(?:${LIQUID_CODE_REGEX.source})`,
    ].join(''),
  ),
  /**
   * Mark the text node as raw syntax, unless it has a link that runs a script or a hidden tag.
   * @param {TextNode} node Text node with the matched text.
   */
  replace: (node) => {
    if (canKeepSource(node.getTextContent())) {
      markRawSyntax(node);
      setState(node, liquidLinkState, 'code');
    }
  },
};

/**
 * Check if a node next to a piece of a link with Liquid code can be joined with it.
 * @param {LexicalNode | null} sibling Sibling.
 * @param {TextNode} node Piece of the link.
 * @returns {sibling is TextNode} Result.
 */
const isJoinable = (sibling, node) =>
  isTextNode(sibling) && sibling.isSimpleText() && sibling.getFormat() === node.getFormat();

/**
 * Join the pieces of a link with Liquid code, as Lexical splits the text when a selection in it is
 * replaced, and what’s typed is ordinary text, which would be escaped. The pieces stay apart if
 * they have different formats, or if the link is unsafe with the new text, or has code typed as
 * text.
 * @param {TextNode} node Any piece.
 */
const $joinLiquidLink = (node) => {
  const kind = getState(node, liquidLinkState);
  const startRegex = kind === 'code' ? /^\{[{%]/ : /^!?\[/;
  let first = node;

  // Only the edited piece may be updated, so look for the one the link starts with
  while (!(getState(first, liquidLinkState) === kind && startRegex.test(first.getTextContent()))) {
    const previous = first.getPreviousSibling();

    if (!isJoinable(previous, node)) {
      return;
    }

    first = previous;
  }

  let count = 0;
  let text = first.getTextContent();
  // The line break keeps HTML from being found across two pieces
  let source = text;
  let sibling = first.getNextSibling();

  while (isJoinable(sibling, node)) {
    count += 1;
    text += sibling.getTextContent();

    const isPiece = getState(sibling, liquidLinkState);

    if (isPiece) {
      source += `\n${sibling.getTextContent()}`;
    }

    if (isPiece && findSafeLiquidLink(text, kind) === text) {
      if (hasAddedCode(text, source)) {
        return;
      }

      let link = first.getLatest();

      // This moves the selection along with the text. Lexical compares the node with the current
      // sibling, and each merge can replace the objects of the nodes, so get the sibling every time
      for (let index = 0; index < count; index += 1) {
        link = link.mergeWithSibling(/** @type {TextNode} */ (link.getNextSibling()));
      }

      $setMarkdown(link, text);

      return;
    }

    sibling = sibling.getNextSibling();
  }
};

/**
 * Keep the raw syntax of a link with Liquid code up to date once its text has been edited. Text
 * typed before or after the link becomes part of the same node, so it’s split off as ordinary text,
 * which is escaped. If the text is no longer a link, or has code typed as text, the raw syntax is
 * left as it was, and the text is escaped, until it’s a link again.
 * @param {TextNode} node Text node.
 */
const $updateLiquidLink = (node) => {
  const kind = getState(node, liquidLinkState);
  const link = kind ? getRawSyntaxSource(node) : undefined;

  if (!link) {
    return;
  }

  const text = node.getTextContent();
  const safeLink = findSafeLiquidLink(text, kind);
  const newLink = safeLink && !hasAddedCode(safeLink, link) ? safeLink : undefined;

  // The link itself, or a piece of it, as a part of it has been formatted or replaced
  if (newLink === text || link.includes(text)) {
    if (text !== link) {
      $setMarkdown(node, text);
    }

    if (newLink !== text) {
      $joinLiquidLink(node);
    }

    return;
  }

  const part = newLink ?? (text.includes(link) ? link : undefined);

  if (!part) {
    return;
  }

  const start = text.indexOf(part);

  node.splitText(start, start + part.length).forEach((piece) => {
    const isLink = piece.getTextContent() === part;

    $setMarkdown(piece, isLink ? part : '');
    setState(piece, liquidLinkState, isLink ? kind : undefined);
  });
};

/**
 * Register the transform that keeps the links with Liquid code valid as they’re edited.
 * @param {LexicalEditor} editor Editor.
 * @returns {() => void} Cleanup handler.
 */
export const registerLiquidLinkEditing = (editor) =>
  editor.registerNodeTransform(TextNode, $updateLiquidLink);
