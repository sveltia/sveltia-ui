/**
 * Escaping text that looks like the syntax of the editor, and fitting the syntax in the block it’s
 * exported in.
 */

import {
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $isRootNode as isRootNode,
  $isTextNode as isTextNode,
} from 'lexical';
import { $isListItemNode as isListItemNode } from '@lexical/list';
import { CHECK_LIST } from '@lexical/markdown';
import { $isHeadingNode as isHeadingNode } from '@lexical/rich-text';

import { escapeAddedBackticks, escapeUnsafeLinks } from '../link-safety.js';
import { ABBREVIATION_DEFINITION_REGEX, TABLE_ROW_REGEX } from '../markdown/block-structure.js';
import { getLineIndents } from '../markdown/line-indents.js';
import {
  fitSyntaxSource,
  isCodeBlockSource,
  removeCodeIndent,
} from '../markdown/custom-syntax/source.js';
import { LIST_MARKER, MARKER_END } from '../markdown/syntax.js';
import { getComponentPatterns } from './component-patterns.js';
import { BLOCK_SYNTAX_ESCAPE, createSyntaxEscape } from './block-escape.js';
import { cacheResult, getCachedResult, getCacheKey } from './export-cache.js';
import { escapeBlockSyntax } from './line-start.js';
import { getComponentFormat } from './component-format.js';
import { createEscapeCheck } from './escape-check.js';
import { getNodesBeforeOnLine } from './line-nodes.js';
import { getListColumn } from './list-column.js';
import {
  $getEditorSyntax,
  getTransformerSyntax,
  $isSyntaxNode as isSyntaxNode,
} from './syntax-node.js';
import { getRawSyntax } from './raw-syntax.js';
import { getRawSyntaxSource } from './raw-syntax-nodes.js';

/**
 * @import { TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 * @import { BuiltinSyntax } from '../../syntaxes/types.js';
 */

/**
 * Check if the line before the given line break ends a block, so the next line starts one, where a
 * syntax can read a statement: an empty line, or one with other syntax at either end. That’s syntax
 * like a tag, an editor component, or block syntax the editor has as text, like a thematic break.
 * A line of text goes on in the next one instead.
 * @param {LexicalNode} lineBreak Line break.
 * @returns {boolean} Result.
 */
const isAfterBlock = (lineBreak) => {
  /**
   * Check if the given node is a piece of syntax or an editor component.
   * @param {LexicalNode} node Node.
   * @returns {boolean} Result.
   */
  const isSyntax = (node) => !isTextNode(node) || isSyntaxNode(node);
  const line = getNodesBeforeOnLine(lineBreak);
  const [last] = line;
  // Indentation doesn’t count, like a tab, which Lexical has as a node of its own
  const first = line.findLast((node) => !isTextNode(node) || !!node.getTextContent().trim());
  const firstRawSyntax = (isTextNode(first) && getRawSyntax(first)) || '';

  return (
    !first ||
    !last ||
    isSyntax(first) ||
    isSyntax(last) ||
    !last.getTextContent().trim() ||
    // Other raw syntax, like a character reference, an autolink, a code span, a footnote or an
    // abbreviation definition, is part of the text
    (/^(?![&<`]|\[\^)./.test(firstRawSyntax) && !ABBREVIATION_DEFINITION_REGEX.test(firstRawSyntax))
  );
};

/**
 * Check if the given text node is at the start of a block where a syntax can read a statement, like
 * `import` in MDX: the start of a paragraph outside any container, like a table cell, or of a line
 * after another block; see {@link isAfterBlock}. So is a line in a list item, as it’s exported
 * without indentation, or after a heading, which only has one line.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isAtStatementStart = (node) => {
  const parent = node.getParent();
  const previous = node.getPreviousSibling();

  if (isListItemNode(parent) || parent?.getType() === 'heading') {
    return isLineBreakNode(previous);
  }

  return (
    isParagraphNode(parent) &&
    isRootNode(parent.getParent()) &&
    (!previous || (isLineBreakNode(previous) && isAfterBlock(previous)))
  );
};

/**
 * Regular expression to match the marker of a blockquote or a list item at the start of a line.
 */
const CONTAINER_MARKER_REGEX = new RegExp(`^\\s*(?:>|${LIST_MARKER}${MARKER_END})`);

/**
 * What’s on one side of a node on its line.
 * @typedef {object} LineContent
 * @property {string} text Text.
 * @property {string} syntax First character of the nearest piece of other syntax, or `{{` if any
 * two in a row start with a `{`. Keeping them all would take quadratic time on a long line.
 * @property {LexicalNode | null} lastNode Node at the start or the end of the line, if any.
 */

/**
 * Get what’s on the same line as a piece of syntax, on either side of it, including what’s
 * around the link the syntax is in, if any. It’s remembered for each node on the line.
 * @param {LexicalNode} node Node of the syntax, or an inline editor component.
 * @param {'getPreviousSibling' | 'getNextSibling'} method Method to get the next node on that side.
 * @returns {LineContent} Content.
 */
const getLineContent = (node, method) => {
  const isNext = method === 'getNextSibling';
  const siblings = [];
  let current = node;
  /** @type {LineContent | undefined} */
  let content = getCachedResult(getCacheKey('line', method, node.getKey()));

  while (!content) {
    const parent = current.getParent();
    const sibling = current[method]() ?? (parent?.isInline() ? parent[method]() : null);

    if (!sibling || isLineBreakNode(sibling)) {
      content = { text: '', syntax: '', lastNode: null };
    } else {
      siblings.push({ current, sibling });
      current = sibling;
      content = getCachedResult(getCacheKey('line', method, current.getKey()));
    }
  }

  return siblings.reduceRight((rest, { current: item, sibling }) => {
    const siblingText = sibling.getTextContent();

    // An inline editor component has no text, while the code format makes even a space text
    const text =
      siblingText.trim() || (isTextNode(sibling) && !sibling.hasFormat('code'))
        ? siblingText
        : 'component';

    // The markers of a format are text as well
    const isOtherSyntax = isSyntaxNode(sibling) && !sibling.getFormat();
    const hasBracePair = rest.syntax === '{{' || (rest.syntax === '{' && text[0] === '{');

    return cacheResult(
      getCacheKey('line', method, item.getKey()),
      isOtherSyntax
        ? {
            ...rest,
            syntax: hasBracePair ? '{{' : text[0],
            lastNode: rest.lastNode ?? sibling,
          }
        : {
            ...rest,
            text: isNext ? text + rest.text : rest.text + text,
            lastNode: rest.lastNode ?? sibling,
          },
    );
  }, content);
};

/**
 * Fit the source of an inline node over several lines, which is either syntax or an editor
 * component, in the block the node is in; see `fitSyntaxSource()`.
 * @param {LexicalNode} node Node.
 * @param {string} source Source.
 * @returns {string} Source.
 */
export const fitInlineSource = (node, source) => {
  if (!source.includes('\n')) {
    return source;
  }

  const parent = node.getParent();
  const isInLink = !!parent?.isInline();
  const block = isInLink ? /** @type {ElementNode} */ (parent).getParent() : parent;
  const before = getLineContent(node, 'getPreviousSibling');
  const after = getLineContent(node, 'getNextSibling');
  const lineText = before.lastNode?.getTextContent() ?? '';

  // A blockquote or a list the editor has as text also has its markers within the source, so the
  // lines have to stay as they are. A marker typed by the user is escaped instead
  const isInTextContainer =
    !isSyntaxNode(before.lastNode) &&
    CONTAINER_MARKER_REGEX.test(before.text) &&
    ((isTextNode(before.lastNode) && getRawSyntax(before.lastNode) !== undefined) ||
      escapeBlockSyntax(lineText) === lineText);

  const isOnNextLine = isLineBreakNode((before.lastNode ?? node).getPreviousSibling());

  // The markers of a format and a link are text as well
  const isFormatted =
    !!(isTextNode(node) ? node.getFormat() : getComponentFormat(node)) || isInLink;

  // A code block that used to be in a list item
  const isMovedCode = !before.lastNode && !isListItemNode(block) && isCodeBlockSource(source);

  return fitSyntaxSource(isMovedCode ? removeCodeIndent(source) : source, {
    isInHeading: block?.getType() === 'heading',
    listColumn: isInTextContainer && !isListItemNode(block) ? 0 : getListColumn(block),
    lineIndent:
      isOnNextLine && !isInTextContainer ? getLineIndents([before.text])[0].indent : undefined,
    hasTextBefore: !isInTextContainer && (isFormatted || !!before.text.trim()),
    hasTextAfter: !isInTextContainer && (isFormatted || !!after.text.trim()),
    hasSyntaxBefore: !!before.syntax,
    hasSyntaxAfter: !!after.syntax,
    // An expression right after another one makes the line a paragraph, unlike one next to a tag
    isInParagraph:
      !isInTextContainer &&
      !!(/** @type {BuiltinSyntax | undefined} */ ($getEditorSyntax())?.hasBraceExpressions) &&
      `${before.syntax}${source[0]}${after.syntax}`.includes('{{'),
  });
};

/**
 * Check if the given syntax is the opening tag of an MDX element that takes several lines, and is
 * in a heading after some text, which is the case once the element has been joined with the
 * heading. A heading can’t go on in the next line, so the element would be split.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isBlockInHeading = (node) =>
  isSyntaxNode(node) &&
  isHeadingNode(node.getParent()) &&
  !!node.getPreviousSibling() &&
  isLineBreakNode(node.getNextSibling()) &&
  /** @type {BuiltinSyntax | undefined} */ ($getEditorSyntax())?.hasHtml === false &&
  node.getTagKind() === 'open';

/**
 * Create a function to get the source of raw syntax to be exported. Syntax is fitted in the block
 * it’s in. The text of a node is escaped if it’s not the one it was imported from, which can only
 * be the case for syntax if it was pasted.
 * @param {(node: TextNode, markdown: string) => string} escapeText Function to escape text.
 * @returns {(node: TextNode, rawSyntax: string) => string} Function that takes the text node and
 * the raw syntax; see `getRawSyntax()`.
 */
const createFitRawSyntax = (escapeText) => (node, rawSyntax) => {
  const source = getRawSyntaxSource(node) ?? '';

  if (rawSyntax !== source) {
    return escapeUnsafeLinks(
      escapeText(node, escapeAddedBackticks(rawSyntax, source)),
      !isTextNode(node.getNextSibling()),
    );
  }

  if (isBlockInHeading(node)) {
    return `\n\n${rawSyntax}`;
  }

  return isSyntaxNode(node) ? fitInlineSource(node, rawSyntax) : rawSyntax;
};

/**
 * Escape the given Markdown with a backslash before each of the given characters, unless it’s
 * already escaped.
 * @param {string} markdown Markdown exported from a text node with its format.
 * @param {string} characters Characters to escape.
 * @returns {string} Escaped Markdown.
 */
const escapeCharacters = (markdown, characters) =>
  markdown.replace(
    new RegExp(`\\\\[^]|[${characters.replace(/[\\\]^-]/g, '\\$&')}]`, 'g'),
    (match) => (match.length > 1 ? match : `\\${match}`),
  );

/**
 * Get the transformer that goes with the given ones: the one for the syntax of the editor, if any,
 * where text that looks like the syntax is escaped as well, or the one for Markdown.
 * @param {Transformer[]} transformers Transformers.
 * @returns {TextMatchTransformer} Transformer.
 */
export const getSyntaxEscape = (transformers) => {
  const syntax = getTransformerSyntax(transformers);
  const patterns = getComponentPatterns(transformers);

  // The transformers can come wrapped in a `$state` proxy, which leaves a regular expression as is.
  // `TASK_LIST` has the one of Lexical’s transformer
  const hasTaskLists = transformers.some(
    (transformer) => 'regExp' in transformer && transformer.regExp === CHECK_LIST.regExp,
  );

  const hasTables = transformers.some(
    (transformer) => 'regExp' in transformer && transformer.regExp === TABLE_ROW_REGEX,
  );

  if (!syntax) {
    return patterns.length || hasTaskLists || hasTables
      ? createSyntaxEscape({ hasTaskLists, hasTables, markerReaders: { patterns } })
      : BLOCK_SYNTAX_ESCAPE;
  }

  // The functions are called as methods, as a syntax can be a class instance that uses `this`
  const builtin = /** @type {BuiltinSyntax} */ (syntax);
  const { escapeCharacters: characters = '', hasHtml = true } = builtin;

  /**
   * Escape the text of the given node.
   * @param {TextNode} node Text node.
   * @param {string} markdown Markdown exported from the node with its format.
   * @returns {string} Escaped Markdown.
   */
  const escapeText = (node, markdown) => {
    const escaped = characters ? escapeCharacters(markdown, characters) : markdown;

    return builtin.escape ? builtin.escape(escaped, node) : escaped;
  };

  return createSyntaxEscape({
    // A `<` is always checked
    needsEscape: createEscapeCheck(builtin),
    escapeText,
    fitRawSyntax: createFitRawSyntax(escapeText),
    hasHtml,
    hasTaskLists,
    hasTables,
    markerReaders: { characters: `${builtin.startCharacters}${characters}`, patterns },
  });
};
