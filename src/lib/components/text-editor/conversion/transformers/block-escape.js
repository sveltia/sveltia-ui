import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import { $isHeadingNode as isHeadingNode } from '@lexical/rich-text';
import {
  $isDecoratorNode as isDecoratorNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
} from 'lexical';

import { isCodeBlockSource } from '../markdown/custom-syntax/source.js';
import {
  countBackslashesBefore,
  getFirstChar,
  getLastChar,
  isWordChar,
} from '../markdown/syntax.js';
import { RAW_TEXT_PLACEHOLDER } from '../placeholder-chars.js';
import { markAttributeLists } from './attribute-list-marks.js';
import { checkCodeInBlock } from './double-backticks.js';
import { cacheResult, getCachedResult, getCacheKey } from './export-cache.js';
import { isEscapedBang } from './escaped-bang.js';
import { markInlineCode } from './html-code.js';
import { isFormerCode } from './indented-code-lines.js';
import { getFormatExportNode, getParagraphLineBreaks, isSpaceText } from './inline-code.js';
import {
  ADDRESS_REGEX,
  escapeKramdownTags,
  escapeLessThan,
  isInHtmlDocument,
} from './less-than.js';
import { escapeLineStart, escapeTableRow } from './line-start.js';
import { getExtraIndent, getListColumn } from './list-column.js';
import { getRawSyntax } from './raw-syntax.js';
import { exportRawSyntax } from './raw-syntax-export.js';
import { hasSpacedMarkers, unescapeSpacedMarkers } from './spaced-markers.js';
import { hideCodePipes } from './table-pipes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 * @import { SpacedMarkerReaders } from './spaced-markers.js';
 */

/**
 * Remove the backslashes Lexical adds before underscores and backslashes in text, where they’re not
 * needed, so `snake_case` and `C:\Users` aren’t exported as `snake\_case` and `C:\\Users`. Unlike
 * a global replacement, the escapes that are needed are kept: an underscore that could open or
 * close emphasis, like that in `\_not italic\_`, and a backslash that would otherwise escape the
 * next character or make a hard line break.
 * @param {string} markdown Markdown exported from a text node with its format, in which every
 * backslash starts an escape.
 * @returns {string} Tidied Markdown.
 * @see https://github.com/sveltia/sveltia-cms/issues/430
 * @see https://github.com/sveltia/sveltia-cms/issues/512
 */
export const unescapeText = (markdown) =>
  markdown.replace(/((?:\\_)+)|\\(.)/gs, (match, underscores, char, offset, string) => {
    if (underscores) {
      return isWordChar(string[offset - 1]) && isWordChar(string[offset + match.length])
        ? underscores.replaceAll('\\', '')
        : match;
    }

    if (char === '\\') {
      const next = string[offset + 2];

      // The backslash is literal unless it’s followed by ASCII punctuation, which it would
      // escape, or a line break, which it would turn into a hard line break. The end of the node
      // is kept escaped, as the next node may start with either
      return next && !/[\n\r!-/:-@[-`{-~]/.test(next) ? char : match;
    }

    return match;
  });

/**
 * Characters for the numeric character references Lexical exports in place of literal text.
 * @type {Record<string, string>}
 */
const REFERENCED_CHARS = { 38: '&', 60: '<', 91: '[', 93: ']' };
/**
 * Regular expression to match the start of an email autolink after its `<`, which can start with a
 * digit or a symbol, like `<1@example.com>`.
 * @see https://spec.commonmark.org/0.31.2/#email-autolink
 */
const EMAIL_AUTOLINK_START_REGEX = /^[\w.!#$%&'*+/=?^`{|}~-]{1,64}@[A-Za-z\d]/;

/**
 * Replace the numeric character references Lexical exports for `<`, `&`, `[` and `]` in text, so
 * HTML, a character reference or a link isn’t read from it, with the characters themselves where
 * they can’t start one, so `a <= b`, `see [1]` and the `[ ]` of a task list item stay readable.
 * The others are escaped with a backslash instead, as the Markdown would be written by hand: a `<`
 * that could start a tag, a comment or an autolink, a `&` that could start a numeric reference, a
 * `[` that could start a footnote and a `]` that could end a link text or a link label. One at the
 * end of the node stays escaped, as the next node may complete the syntax, unless nothing but a
 * line break follows, which none of them can be followed by. A bracket in a link text stays escaped
 * too, as unbalanced brackets would end the link text early. Every replacement is punctuation,
 * like the reference, so the escapes left by `unescapeText()` stay valid. A `<` that needs an
 * escape can stay a reference; see {@link escapeLessThan}.
 * @param {string} markdown Markdown exported from a text node with its format.
 * @param {object} context Where the text node is.
 * @param {boolean} context.isInLink Whether the text node is in a link.
 * @param {boolean} context.isAtLineEnd Whether the text node is at the end of a line.
 * @param {(markdown: string, offset: number) => string} [context.escapeLessThan] Function to
 * escape a `<` at the given offset.
 * @returns {string} Tidied Markdown.
 * @see https://github.com/facebook/lexical/pull/9481
 */
export const unescapeCharacterReferences = (
  markdown,
  { isInLink, isAtLineEnd, escapeLessThan: escape = () => '\\<' },
) =>
  markdown.replace(/&#(38|60|91|93);/g, (match, code, offset, string) => {
    const char = REFERENCED_CHARS[code];
    // Enough for the local part of an email address, the longest the checks below need, without
    // copying the rest of a long text each time
    const next = string.slice(offset + match.length, offset + match.length + 70);

    const isNeeded =
      (!next && !isAtLineEnd) ||
      (char === '<' && (/^[A-Za-z/!?]/.test(next) || EMAIL_AUTOLINK_START_REGEX.test(next))) ||
      (char === '&' && /^#(?:\d{1,7}|[xX][\dA-Fa-f]{1,6});/.test(next)) ||
      (char === '[' && (isInLink || next.startsWith('^'))) ||
      (char === ']' && (isInLink || /^[(:[]/.test(next)));

    if (!isNeeded) {
      return char;
    }

    return char === '<' ? escape(string, offset) : `\\${char}`;
  });

/**
 * Escape a `[` before `^` in text, which would start a footnote reference. Lexical only escapes the
 * brackets that would start a link, an image, a link reference definition or a check list item, as
 * it doesn’t support footnotes, but a footnote reference in the Markdown is kept as raw syntax, so
 * the text would become one the next time the Markdown is read. A real footnote reference is raw
 * syntax, which isn’t escaped; see `RAW_SYNTAX`.
 * @param {string} markdown Markdown exported from a text node with its format.
 * @param {string | undefined} nextChar First character of the text after the node, if any.
 * @returns {string} Escaped Markdown.
 * @see https://github.com/facebook/lexical/pull/9600
 */
export const escapeFootnoteBrackets = (markdown, nextChar) =>
  markdown.replace(/\[(?=\^|$)/g, (bracket, offset) =>
    countBackslashesBefore(markdown, offset) % 2 === 0 && (markdown[offset + 1] ?? nextChar) === '^'
      ? '\\['
      : bracket,
  );

/**
 * Escape the `&` that would start a named character reference in text, like that in `&copy;`.
 * Lexical imports a named reference as text and exports the text as is, so the text, typed by the
 * user or imported from the escaped `\&copy;`, would become `©` the next time the Markdown is read
 * by another renderer. A named reference in the Markdown is imported as raw syntax instead, so it’s
 * exported as is; see `RAW_HTML`.
 * @param {string} markdown Markdown exported from a text node with its format, in which every
 * backslash starts an escape.
 * @returns {string} Escaped Markdown.
 * @see https://spec.commonmark.org/0.31.2/#entity-and-numeric-character-references
 */
export const escapeNamedCharacterReferences = (markdown) =>
  markdown.replace(/&(?=[A-Za-z][A-Za-z\d]*;)/g, '\\&');

/**
 * Write the line breaks within a text node as character references. They can only come from such
 * references, like `&#10;`, as the editor has a node of its own for a line break. Written as is,
 * they would end the line, and what’s after them could become a block, like a statement in MDX.
 * @param {string} markdown Markdown exported from a text node with its format.
 * @returns {string} Markdown on a single line.
 */
const encodeLineBreaks = (markdown) =>
  markdown.replace(/[\n\r]/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * Check if the given text node is italic and the italic text it’s part of starts or ends within a
 * word, with a word character on both sides of a delimiter, like `b` in `a*b*c`. The italic text
 * then needs the `*` delimiter instead of `_`, which can’t be used within a word. Next to
 * punctuation, like `『本』` in `これは『本』です。`, neither delimiter can open or close, so the
 * italic text keeps `_`, and Lexical writes the word character as a reference when it exports the
 * node itself, which it does unless the node needs tidying up.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isItalicWithinWord = (node) => {
  if (!node.hasFormat('italic')) {
    return false;
  }

  /**
   * Check if the given node is italic text.
   * @param {LexicalNode | null} sibling Node.
   * @returns {sibling is TextNode} Result.
   */
  const isItalicText = (sibling) => isTextNode(sibling) && sibling.hasFormat('italic');
  let first = node;
  let last = node;

  while (isItalicText(first.getPreviousSibling())) {
    first = /** @type {TextNode} */ (first.getPreviousSibling());
  }

  while (isItalicText(last.getNextSibling())) {
    last = /** @type {TextNode} */ (last.getNextSibling());
  }

  // Lexical puts the delimiters inside the leading and trailing whitespace, if any
  const firstText = first.getTextContent();
  const lastText = last.getTextContent();

  const before = /^\s/.test(firstText)
    ? ' '
    : getLastChar(first.getPreviousSibling()?.getTextContent());

  const after = /\s$/.test(lastText) ? ' ' : getFirstChar(last.getNextSibling()?.getTextContent());

  return (
    (isWordChar(before) && isWordChar(getFirstChar(firstText))) ||
    (isWordChar(after) && isWordChar(getLastChar(lastText))) ||
    // A web address that ends with an underscore would be longer with the delimiter
    (lastText.endsWith('_') && getRawSyntax(last) !== undefined)
  );
};

/**
 * Regular expression to match a character whose escape or character reference Lexical exports and
 * the transformer below tidies up: see `unescapeText()`, `unescapeCharacterReferences()`,
 * `escapeNamedCharacterReferences()` and `escapeFootnoteBrackets()`, or a line break; see
 * {@link encodeLineBreaks}.
 */
const TIDIED_CHAR_REGEX = /[\\_&<[\]\n\r]/;

/**
 * Escape a web address at the end of the given text, right before inline code. GitHub Flavored
 * Markdown would take the opening backtick as part of the address, and read the code as Markdown,
 * where a tag or an expression would become active.
 * @param {string} markdown Markdown exported from a text node.
 * @returns {string} Escaped Markdown.
 */
const escapeTrailingAddress = (markdown) =>
  markdown.replace(/(https?|ftp)(?=:\/\/[^\s<]*$)|(www)(?=\.[^\s<]*$)/gi, (match) => `${match}\\`);

/**
 * Check if a web address at the end of the given node could cut inline code with a tag or an
 * expression, or a code span kept as text; see `RAW_CODE_SPAN`. The code is right after the node,
 * or after links or other text without whitespace, like bold text, which the address takes in too.
 * If the code has neither, any other code in the block could be cut instead.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isBeforeActiveCode = (node) => {
  /** @type {string[]} */
  const keys = [];
  /** @type {boolean | undefined} */
  let result;
  let next = node.getNextSibling();

  while (result === undefined) {
    const key = next && getCacheKey('cut', next.getKey());

    result = key ? getCachedResult(key) : false;

    if (key && result === undefined) {
      keys.push(key);

      if (isTextNode(next)) {
        const text = next.getTextContent();
        const rawSyntax = getRawSyntax(next);

        if (next.hasFormat('code')) {
          result = checkCodeInBlock(node).isActive;
        } else if (rawSyntax?.startsWith('`')) {
          result = /[<{]/.test(text);
        } else if (
          // A line break within ordinary text is exported as a character reference
          (rawSyntax === undefined ? /[^\S\n\r]/ : /\s/).test(text) ||
          rawSyntax?.includes('<')
        ) {
          result = false;
        }
      } else if (!isLinkNode(next)) {
        result = false;
      }

      next = /** @type {LexicalNode} */ (next).getNextSibling();
    }
  }

  // The same goes for the nodes in between
  keys.forEach((key) => {
    cacheResult(key, result);
  });

  return result;
};

/**
 * Regular expression to match text that makes a link with a closing bracket before it, like `(b)`.
 * The destination of a link has no whitespace, and nothing but a title can follow it.
 */
const LINK_RESOURCE_START_REGEX = /^\((?:\s*<|\s*[^\s<]*(?:$|\)|\s+(?:$|["'()])))/;

/**
 * Check if the text of the given node would become a link with the raw syntax or the editor
 * component before it, like `(b)` after the footnote reference `[^a]`. Their Markdown isn’t
 * escaped.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isLinkResource = (node) => {
  const previous = node.getPreviousSibling();

  return (
    LINK_RESOURCE_START_REGEX.test(node.getTextContent()) &&
    (isTextNode(previous)
      ? !!getRawSyntax(previous)?.endsWith(']')
      : isDecoratorNode(previous) &&
        (getCachedResult(getCacheKey('bracket', previous.getKey())) ?? true))
  );
};

/**
 * Check if the text of the given node ends with a `!` that would make an image of the link after
 * it, which is raw syntax, like `[a]({% link b.md %})`. A footnote reference can’t be an image.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isBeforeRawLink = (node) => {
  const next = node.getNextSibling();

  return (
    node.getTextContent().endsWith('!') &&
    isTextNode(next) &&
    /^\[(?!\^)/.test(getRawSyntax(next) ?? '')
  );
};

/**
 * Check if the text of the given node ends with a `#` that would be read as the closing sequence of
 * the heading it ends, like that of `Issue #`, so it’s no longer part of the text.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isHeadingEnd = (node) => {
  const next = node.getNextSibling();

  if (!isHeadingNode(node.getParent()) || (next && !isLineBreakNode(next))) {
    return false;
  }

  const text = node.getTextContent().trimEnd();
  let start = text.length;

  while (text[start - 1] === '#') {
    start -= 1;
  }

  const before = start
    ? text[start - 1]
    : (node.getPreviousSibling()?.getTextContent().slice(-1) ?? '');

  return start < text.length && (!before || /[ \t]/.test(before));
};

/**
 * Escape each `#` at the end of the Markdown of a heading.
 * @param {string} markdown Markdown exported from a text node.
 * @returns {string} Escaped Markdown.
 */
const escapeTrailingHashes = (markdown) => {
  const text = markdown.trimEnd();
  let start = text.length;

  while (text[start - 1] === '#') {
    start -= 1;
  }

  return `${text.slice(0, start)}${'\\#'.repeat(text.length - start)}${markdown.slice(text.length)}`;
};

/**
 * Get the number of spaces missing before an indented line in a list item, whose content can start
 * at another column than in the source. A tag that is closed on a later line in MDX can’t have a
 * line that isn’t in the item.
 * @param {TextNode} node Text node.
 * @returns {number} Number of spaces, or `0` if the node isn’t at the start of such a line.
 */
const getMissingIndent = (node) => {
  const parent = node.getParent();
  const text = node.getTextContent();
  const [{ length }] = /** @type {RegExpMatchArray} */ (text.match(/^ */));

  return length &&
    isListItemNode(parent) &&
    isLineBreakNode(node.getPreviousSibling()) &&
    // A code block is indented along with its fence; see `fitSyntaxSource()`
    !(!text.trim() && isCodeBlockSource(node.getNextSibling()?.getTextContent() ?? ''))
    ? Math.max(getListColumn(parent) - length, 0)
    : 0;
};

/**
 * Check if the given text node starts a paragraph right after a code block with a `:`. Kramdown can
 * read a fenced code block of backticks as a paragraph with a code span, which would become the
 * term of a definition list, where a tag in the code is a tag.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isDefinitionBelowCode = (node) => {
  if (!/^[ \t]*:[ \t]/.test(node.getTextContent()) || node.getPreviousSibling()) {
    return false;
  }

  const block = node.getParent()?.getPreviousSibling();

  return isCodeNode(block) && block.getTextContent().includes('<');
};

/**
 * Check if the given text node starts a bulleted list item with a check box, which would make it a
 * task.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isTaskLikeItem = (node) => {
  const item = node.getParent();
  const list = item?.getParent();

  return (
    // The whitespace after the box can be in the next node, like formatted text
    /^\[[ xX]\](?:\s|$)/.test(
      `${node.getTextContent()}${node.getNextSibling()?.getTextContent() ?? ''}`,
    ) &&
    !node.getPreviousSibling() &&
    isListItemNode(item) &&
    isListNode(list) &&
    list.getListType() === 'bullet'
  );
};

/**
 * Check if the text of the given text node needs tidying up by the transformer below: it has a
 * character whose escape or reference is tidied up, or block syntax at the start of a line.
 * @param {TextNode} node Text node that isn’t inline code or raw syntax.
 * @param {object} options Options; see {@link createSyntaxEscape}.
 * @param {(text: string) => boolean} options.needsEscape Function to check if the text needs any
 * other escape.
 * @param {SpacedMarkerReaders | undefined} options.markerReaders What can read the markers.
 * @param {boolean} options.hasHtml Whether the format has HTML blocks and indented code blocks.
 * @param {boolean} options.hasTaskLists Whether the editor has task lists.
 * @param {boolean} options.hasTables Whether the editor has tables.
 * @returns {boolean} Result.
 */
const needsTextTidyingUp = (
  node,
  { needsEscape, markerReaders, hasHtml, hasTaskLists, hasTables },
) => {
  const text = node.getTextContent();

  return (
    TIDIED_CHAR_REGEX.test(text) ||
    hasSpacedMarkers(node, markerReaders) ||
    isLinkResource(node) ||
    isBeforeRawLink(node) ||
    isEscapedBang(node) ||
    isHeadingEnd(node) ||
    (ADDRESS_REGEX.test(text) && isBeforeActiveCode(node)) ||
    needsEscape(text) ||
    (!hasHtml && !!getMissingIndent(node)) ||
    (hasHtml &&
      (/\{(?=:|$)/.test(text) || (text.includes('`') && checkCodeInBlock(node).hasPipe))) ||
    isDefinitionBelowCode(node) ||
    (hasTaskLists && isTaskLikeItem(node)) ||
    (hasTables && escapeTableRow(node, text) !== text) ||
    escapeLineStart(node, text, {
      hasIndentedCode: hasHtml,
      isFormerCode: isFormerCode(node),
    }) !== text
  );
};

/**
 * Export inline code, or leave it to Lexical unless it can be in an HTML block, or has Liquid code
 * in a table cell.
 * @param {TextNode} node Inline code.
 * @param {(node: TextNode, textContent: string) => string} exportFormat Function to export a text
 * node with its format.
 * @param {boolean} hasHtml Whether the format has HTML blocks.
 * @returns {string | null} Markdown, or `null` to leave the node to the other transformers.
 */
const exportInlineCode = (node, exportFormat, hasHtml) => {
  const text = hideCodePipes(node);

  return text !== node.getTextContent() || (hasHtml && text.includes('<') && isInHtmlDocument(node))
    ? markInlineCode(node, exportFormat(node, text))
    : null;
};

/**
 * Tidy up and escape the Markdown of a text node that isn’t inline code or raw syntax.
 * @param {TextNode} node Text node.
 * @param {string} exported Markdown exported from the node with its format.
 * @param {object} options Options; see {@link createSyntaxEscape}.
 * @param {(node: TextNode, markdown: string) => string} options.escapeText Function to escape the
 * Markdown further.
 * @param {SpacedMarkerReaders | undefined} options.markerReaders What can read the markers.
 * @param {boolean} options.hasHtml Whether the format has HTML blocks and indented code blocks.
 * @param {boolean} options.hasTaskLists Whether the editor has task lists.
 * @param {boolean} options.hasTables Whether the editor has tables.
 * @returns {string} Markdown.
 */
const escapeExportedText = (
  node,
  exported,
  { escapeText, markerReaders, hasHtml, hasTaskLists, hasTables },
) => {
  const parent = node.getParent();
  const next = node.getNextSibling();
  const isAtLineEnd = !next || isLineBreakNode(next);

  let markdown = escapeNamedCharacterReferences(
    unescapeCharacterReferences(
      unescapeText(unescapeSpacedMarkers(node, exported, markerReaders)),
      {
        isInLink: !!parent?.isInline(),
        isAtLineEnd,
        /**
         * Escape a `<` in the text.
         * @param {string} text Markdown exported from the node.
         * @param {number} offset Offset of the `<`.
         * @returns {string} Escaped `<`.
         */
        escapeLessThan: (text, offset) => escapeLessThan(node, { markdown: text, offset, hasHtml }),
      },
    ),
  );

  // First, as a character that needs no escape before a line break can need one before a
  // reference
  markdown = escapeText(node, encodeLineBreaks(markdown));

  if (!parent?.isInline()) {
    // The next node is read on into unless the syntax of a format comes between them, or it’s
    // raw syntax, which is the Markdown as written
    markdown = escapeFootnoteBrackets(
      markdown,
      isTextNode(next) && next.getFormat() === node.getFormat() && getRawSyntax(next) === undefined
        ? next.getTextContent()[0]
        : undefined,
    );
  }

  // After a formatted text, like `**Wow!**`, there’s a marker in between
  if (markdown.endsWith('!') && (isBeforeRawLink(node) || isEscapedBang(node))) {
    markdown = `${markdown.slice(0, -1)}\\!`;
  }

  if (isHeadingEnd(node)) {
    markdown = escapeTrailingHashes(markdown);
  }

  if (hasHtml) {
    markdown = escapeKramdownTags(node, markdown);

    // Kramdown takes an escaped backtick for a delimiter when it looks for the cells of a table,
    // so the code after it would be split at a pipe
    if (markdown.includes('\\`') && checkCodeInBlock(node).hasPipe) {
      markdown = markdown.replace(/\\[^]/g, (match) => (match === '\\`' ? '&#96;' : match));
    }
  }

  if (isBeforeActiveCode(node)) {
    markdown = escapeTrailingAddress(markdown);
  }

  if (markdown.startsWith('(') && isLinkResource(node)) {
    markdown = `\\${markdown}`;
  }

  if (isDefinitionBelowCode(node) || (hasTaskLists && isTaskLikeItem(node))) {
    markdown = `\\${markdown.trimStart()}`;
  }

  markdown = escapeLineStart(node, markdown, {
    hasIndentedCode: hasHtml,
    isFormerCode: isFormerCode(node),
  });

  if (hasTables) {
    markdown = escapeTableRow(node, markdown);
  }

  return hasHtml
    ? markAttributeLists(markdown)
    : `${' '.repeat(getMissingIndent(node))}${markdown}`;
};

/**
 * Create an export-only transformer that tidies up the Markdown of a text node that isn’t inline
 * code, which Lexical exports verbatim. It removes the unnecessary escapes Lexical adds; see
 * `unescapeText()`. It uses `*` instead of `_` for italic text within a word, like `a*b*c`, which
 * would otherwise be exported as `a_b_c`, plain text. Last, it escapes the Markdown block syntax at
 * the start of a block or of a line after a line break. Without it, a paragraph typed as `## Hours`
 * with the Markdown shortcuts turned off, pasted as text, or imported from the escaped `\## Hours`
 * would be exported as is and become a heading the next time the Markdown is read. The text
 * imported from the syntax the editor doesn’t support, like a list in a blockquote, is exported as
 * is instead; see `RAW_SYNTAX`. A node that needs none of this is left to Lexical.
 * @param {object} [options] Options for a format based on Markdown, like MDX.
 * @param {(text: string) => boolean} [options.needsEscape] Function to check if the text of a node
 * has anything to be escaped with the next function.
 * @param {(node: TextNode, markdown: string) => string} [options.escapeText] Function to escape the
 * Markdown of a text node further.
 * @param {(node: TextNode, rawSyntax: string) => string} [options.fitRawSyntax] Function to fit raw
 * syntax in the place it’s exported to.
 * @param {boolean} [options.hasHtml] Whether the format has HTML blocks and indented code blocks,
 * unlike MDX.
 * @param {boolean} [options.hasTaskLists] Whether the editor has task lists, so any other item that
 * looks like a task isn’t one.
 * @param {boolean} [options.hasTables] Whether the editor has tables, so any other line that looks
 * like a table row isn’t one.
 * @param {SpacedMarkerReaders} [options.markerReaders] What can read a `*`, `_` or `~` with a space
 * on both sides, which is only escaped then; see `unescapeSpacedMarkers()`.
 * @returns {TextMatchTransformer} Transformer.
 */
export const createSyntaxEscape = ({
  needsEscape = () => false,
  escapeText = (_node, markdown) => markdown,
  fitRawSyntax = (_node, rawSyntax) => rawSyntax,
  hasHtml = true,
  hasTaskLists = false,
  hasTables = false,
  markerReaders,
} = {}) => ({
  dependencies: [],
  /**
   * Export a text node.
   * @param {LexicalNode} node Node.
   * @param {(node: ElementNode) => string} _exportChildren Function to export the children of an
   * element, unused.
   * @param {(node: TextNode, textContent: string) => string} exportFormat Function to export a text
   * node with its format.
   * @returns {string | null} Markdown, or `null` to leave the node to the other transformers.
   */
  export: (node, _exportChildren, exportFormat) => {
    if (!isTextNode(node)) {
      return null;
    }

    if (node.hasFormat('code')) {
      return exportInlineCode(node, exportFormat, hasHtml);
    }

    if (isSpaceText(node)) {
      const [before, after] = getParagraphLineBreaks(node);

      if (before || after) {
        return `${before}${node.getTextContent()}${after}`;
      }
    }

    const rawSyntax = getRawSyntax(node);
    const formatNode = getFormatExportNode(node);
    const extraIndent = getExtraIndent(node);
    const useAsterisks = isItalicWithinWord(node);

    // Lexical exports the node with the rest of the line, so it can write the character next to a
    // delimiter run as a reference where the run couldn’t open or close otherwise, like the `は`
    // and `で` in `これ&#12399;**「大事なこと」**&#12391;す。`. `exportFormat()` only sees the node, and
    // its output is taken as is, so the run would be read as literal asterisks
    // @see https://github.com/sveltia/sveltia-cms/issues/1244
    // @see https://github.com/meta/lexical/issues/10098
    if (
      rawSyntax === undefined &&
      formatNode === node &&
      !useAsterisks &&
      !extraIndent &&
      !needsTextTidyingUp(node, { needsEscape, markerReaders, hasHtml, hasTaskLists, hasTables })
    ) {
      return null;
    }

    // Raw syntax is exported as is, but with the syntax of its format, if any
    let markdown = exportFormat(
      formatNode,
      rawSyntax === undefined ? node.getTextContent() : RAW_TEXT_PLACEHOLDER,
    );

    if (useAsterisks) {
      // Every underscore in the text is escaped, so an unescaped one is an italic delimiter
      markdown = markdown.replace(/\\.|_/gs, (match) => (match === '_' ? '*' : match));
    }

    if (extraIndent) {
      // The placeholder of raw syntax has no indentation, so this only applies to other text
      markdown = markdown.replace(new RegExp(`^ {${extraIndent}}`), '');
    }

    if (rawSyntax !== undefined) {
      return markdown.replace(RAW_TEXT_PLACEHOLDER, () =>
        exportRawSyntax(node, rawSyntax, { fitRawSyntax, hasHtml }),
      );
    }

    return escapeExportedText(node, markdown, {
      escapeText,
      markerReaders,
      hasHtml,
      hasTaskLists,
      hasTables,
    });
  },
  // Never used to import Markdown or as a shortcut
  regExp: /(?!)/,
  type: 'text-match',
});

/**
 * Transformer for Markdown; see {@link createSyntaxEscape}.
 */
export const BLOCK_SYNTAX_ESCAPE = createSyntaxEscape();
