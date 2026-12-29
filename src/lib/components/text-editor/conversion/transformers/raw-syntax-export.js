/**
 * Exporting raw syntax as it was written, other than what the user has typed or pasted into it.
 */

import { $isListItemNode as isListItemNode } from '@lexical/list';
import { $isLineBreakNode as isLineBreakNode, $isTextNode as isTextNode } from 'lexical';
import {
  escapeAddedAttributes,
  escapeAddedBackticks,
  escapeAddedDefinition,
  escapeTypedHtml,
  escapeUnsafeLinks,
} from '../link-safety.js';
import { hasActiveAttributeList } from '../markdown/attribute-lists.js';
import { LIQUID_PIPE_PLACEHOLDER, PARAGRAPH_LINE_PLACEHOLDER } from '../placeholder-chars.js';
import { markAttachedList, markAttributeLists, markNestedNumber } from './attribute-list-marks.js';
import { markCode } from './html-code.js';
import {
  isCertainlyCode,
  isFormerCodeTag,
  isInIndentedCode,
  markCodeLine,
} from './indented-code-lines.js';
import { isInHtmlDocument } from './less-than.js';
import { getImportedRawSyntax, getRawSyntaxSource } from './raw-syntax-nodes.js';
import { isCodeSpan, isInScript } from './script.js';
import { isInTableCell } from './table-pipes.js';

/**
 * @import { TextNode } from 'lexical';
 */

/**
 * Escape the HTML and the unsafe links the user has typed into raw syntax, which would otherwise be
 * saved as such, as Lexical adds text typed right after a node to that node.
 * @param {TextNode} node Text node.
 * @param {string} rawSyntax Raw syntax; see `getRawSyntax()`.
 * @returns {string} Raw syntax.
 */
const escapeEditedRawSyntax = (node, rawSyntax) => {
  // Nothing is read in code, not even an escape
  if (isInIndentedCode(node) && isCertainlyCode(node)) {
    return rawSyntax;
  }

  if (isFormerCodeTag(node)) {
    return rawSyntax.replaceAll('<', '&#60;');
  }

  const markdownSource = getRawSyntaxSource(node) ?? '';

  // What was in a code span was text, even if it was HTML
  const source =
    isCodeSpan(markdownSource) && !isCodeSpan(rawSyntax) && !rawSyntax.includes(markdownSource)
      ? ''
      : markdownSource;

  const next = node.getNextSibling();
  const isScript = isInScript(node);

  // There’s no HTML in a script or a style sheet, nor an escape
  let markdown = isInIndentedCode(node)
    ? escapeUnsafeLinks(rawSyntax, !isTextNode(next))
    : rawSyntax;

  if (rawSyntax !== source && !isScript) {
    const isCode = isCodeSpan(rawSyntax);

    if (!isCode && !isInIndentedCode(node)) {
      markdown = escapeAddedDefinition(escapeAddedBackticks(markdown, source), source);
    }

    markdown = escapeTypedHtml(markdown, source, {
      isLineEnd: !isTextNode(next),
      isCode,
      // The backticks do nothing if the code span is a line of an HTML block
      lessThan: isCode ? markCode(node, '<') : undefined,
    });

    if (!isCode && isInHtmlDocument(node)) {
      markdown = escapeAddedAttributes(markdown, source);
    }

    // What’s typed into an attribute list is a part of it
    if (!isCode && !hasActiveAttributeList(source)) {
      markdown = markAttributeLists(markdown);
    }
  }

  // The text pasted after a `<` at the end would make a tag with it. A backslash doesn’t help in an
  // HTML block, where the whole line is raw syntax. In a script, it’s only escaped if that would
  // close the script
  const isTagStart =
    markdown.endsWith('<') &&
    isTextNode(next) &&
    (isScript ? /^[/!]/ : /^[a-z/!?]/i).test(next.getTextContent()) &&
    !(markdown.endsWith('\\<') && isTextNode(node.getPreviousSibling()));

  return isTagStart ? `${markdown.slice(0, -1)}&#60;` : markdown;
};

/**
 * Keep the pipes in the Liquid code in a table cell from being escaped if they weren’t; see
 * `createTableTransformer()`.
 * @param {TextNode} node Text node.
 * @param {string} rawSyntax Raw syntax.
 * @returns {string} Raw syntax.
 */
const hideLiquidPipes = (node, rawSyntax) =>
  getImportedRawSyntax(node)?.includes(LIQUID_PIPE_PLACEHOLDER) &&
  getRawSyntaxSource(node) === rawSyntax &&
  isInTableCell(node)
    ? rawSyntax.replace(/(?<!\\)\|/g, LIQUID_PIPE_PLACEHOLDER)
    : rawSyntax;

/**
 * Escape the marker at the start of a line that was read as a part of the paragraph, like `1945.`,
 * if the line above it has been removed, as it would start a list then. So is the marker of a line
 * in a list item, whose indentation isn’t kept.
 * @param {TextNode} node Text node.
 * @param {string} rawSyntax Raw syntax.
 * @returns {string} Raw syntax.
 */
const escapeParagraphLine = (node, rawSyntax) => {
  if (!getImportedRawSyntax(node)?.startsWith(PARAGRAPH_LINE_PLACEHOLDER)) {
    return rawSyntax;
  }

  const previous = node.getPreviousSibling();
  const above = isLineBreakNode(previous) ? previous.getPreviousSibling() : previous;

  return above && !isLineBreakNode(above) && !isListItemNode(node.getParent())
    ? rawSyntax
    : rawSyntax.replace(/^( *\d+)(?=[.)])|^( *)(?=[-+*])/, '$&\\');
};

/**
 * Export raw syntax, without the syntax of its format.
 * @param {TextNode} node Text node.
 * @param {string} rawSyntax Raw syntax; see `getRawSyntax()`.
 * @param {object} options Options; see `createSyntaxEscape()`.
 * @param {(node: TextNode, rawSyntax: string) => string} options.fitRawSyntax Function to fit raw
 * syntax in the place it’s exported to.
 * @param {boolean} options.hasHtml Whether the format has HTML blocks and indented code blocks.
 * @returns {string} Markdown.
 */
export const exportRawSyntax = (node, rawSyntax, { fitRawSyntax, hasHtml }) => {
  // MDX escapes all of the syntax in an edited text by itself
  if (!hasHtml) {
    return markNestedNumber(node, escapeParagraphLine(node, fitRawSyntax(node, rawSyntax)));
  }

  const escaped = hideLiquidPipes(node, escapeEditedRawSyntax(node, rawSyntax));
  const fitted = fitRawSyntax(node, escapeParagraphLine(node, escaped));

  return markCodeLine(node, markAttachedList(node, markNestedNumber(node, fitted)));
};
