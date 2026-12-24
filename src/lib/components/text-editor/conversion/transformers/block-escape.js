import {
  $isDecoratorNode as isDecoratorNode,
  $isElementNode as isElementNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
} from 'lexical';

import {
  DELIMITER_ROW,
  ATX_HEADING_MARKER,
  AUTOLINK_REGEX,
  countBackslashesBefore,
  isWordChar,
  MARKER_END,
  ORDERED_LIST_DELIMITER,
  ORDERED_LIST_NUMBER,
  SETEXT_UNDERLINE,
} from '../markdown/syntax.js';
import { RAW_TEXT_PLACEHOLDER } from '../placeholder-chars.js';
import { getFormatExportNode } from './inline-code.js';
import { getCachedResult, getCacheKey, getOrCacheResult } from './export-cache.js';
import { getRawSyntax } from './raw-syntax.js';
import { getImportedRawSyntax } from './raw-syntax-nodes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * Regular expression to match the block syntax at the start of a line that is escaped with a
 * backslash before its first character: an ATX heading, a bullet list item, a blockquote, a setext
 * heading underline or a thematic break. A `*` bullet is left out, as Lexical already escapes it. A
 * single `-` is a list item rather than a setext heading underline, which comes after it.
 */
const BLOCK_SYNTAX_REGEX = new RegExp(
  `^( {0,3})(${ATX_HEADING_MARKER}${MARKER_END}|[-+]${MARKER_END}|>|${SETEXT_UNDERLINE})`,
);

/**
 * Regular expression to match an ordered list item at the start of a line, whose number can’t be
 * escaped, unlike the delimiter after it.
 */
const ORDERED_LIST_ITEM_REGEX = new RegExp(
  `^( {0,3}${ORDERED_LIST_NUMBER})(${ORDERED_LIST_DELIMITER})${MARKER_END}`,
);

/**
 * Regular expression to match a line that would make a table header row of the line before it, to
 * be escaped like the block syntax.
 */
const DELIMITER_ROW_REGEX = new RegExp(`^([ \\t]*)(?=[|:-])(${DELIMITER_ROW})`);

/**
 * Escape the Markdown block syntax at the start of a line, so text that only looks like a heading,
 * a list item, a blockquote, a setext heading underline, a thematic break or the delimiter row of a
 * table stays text when the Markdown is read again. Lexical already escapes the inline syntax
 * characters, including `*`, `_`,
 * `` ` `` and `~`.
 * @param {string} text Exported Markdown of a line start.
 * @returns {string} Escaped Markdown.
 */
export const escapeBlockSyntax = (text) =>
  text
    .replace(BLOCK_SYNTAX_REGEX, '$1\\$2')
    .replace(ORDERED_LIST_ITEM_REGEX, '$1\\$2')
    .replace(DELIMITER_ROW_REGEX, '$1\\$2');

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
 * Get the first character of the given text as a code point, so an emoji isn’t taken for a word
 * character, as half of its surrogate pair would be.
 * @param {string | undefined} text Text.
 * @returns {string | undefined} Character.
 */
const getFirstChar = (text) => text?.match(/^./su)?.[0];
/**
 * Get the last character of the given text as a code point; see `getFirstChar()`.
 * @param {string | undefined} text Text.
 * @returns {string | undefined} Character.
 */
const getLastChar = (text) => text?.match(/.$/su)?.[0];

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
    (isWordChar(after) && isWordChar(getLastChar(lastText)))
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
 * Check if the given text node is at the start of a line where block syntax can start: at the start
 * of a paragraph, a list item or a blockquote, or after a line break, but not in a link or other
 * inline element, in a code block, which is exported verbatim, or in a heading, whose content is
 * only parsed for inline syntax.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
const isAtBlockSyntaxStart = (node) => {
  const parent = node.getParent();
  const previous = node.getPreviousSibling();

  return (
    !!parent &&
    !parent.isInline() &&
    !['code', 'heading'].includes(parent.getType()) &&
    (!previous || isLineBreakNode(previous))
  );
};

/**
 * Check if the given text could be a table delimiter row after nothing but whitespace on its line,
 * like a tab, which Lexical has as a node of its own.
 * @param {TextNode} node Text node.
 * @param {string} text Text of the node.
 * @returns {boolean} Result.
 */
const isIndentedDelimiterRow = (node, text) => {
  if (!DELIMITER_ROW_REGEX.test(text)) {
    return false;
  }

  /** @type {LexicalNode} */
  let first = node;
  let previous = first.getPreviousSibling();

  while (isTextNode(previous) && !previous.getFormat() && !previous.getTextContent().trim()) {
    first = previous;
    previous = first.getPreviousSibling();
  }

  return isAtBlockSyntaxStart(/** @type {TextNode} */ (first));
};

/**
 * Global version of `AUTOLINK_REGEX`.
 */
const GLOBAL_AUTOLINK_REGEX = new RegExp(AUTOLINK_REGEX, 'g');

/**
 * Check if the given node is raw syntax with a tag or other HTML, or a tag in MDX. An autolink
 * doesn’t count.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const hasRawHtml = (node) =>
  isTextNode(node) &&
  /<[a-z!/?]/i.test((getImportedRawSyntax(node) ?? '').replace(GLOBAL_AUTOLINK_REGEX, ''));

/**
 * Regular expression to match text that can be part of a web address or the like, which GitHub
 * Flavored Markdown turns into a link without any other syntax.
 * @see https://github.github.com/gfm/#autolinks-extension-
 */
const ADDRESS_REGEX = /:\/\/|www\.|(?:mailto|xmpp):/i;

/**
 * Get the text nodes and decorators in the given element.
 * @param {ElementNode} element Element.
 * @returns {LexicalNode[]} Nodes.
 */
const getLeafNodes = (element) =>
  element
    .getChildren()
    .filter((node) => !isLineBreakNode(node))
    .flatMap((node) => (isElementNode(node) ? getLeafNodes(node) : node));

/**
 * Check if a web address in the given text node, or in one before it, can run up to the given
 * offset, which is the case if there’s no whitespace in between.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node.
 * @param {number} offset Offset in the Markdown.
 * @returns {boolean} Result.
 */
const isAfterAddress = (node, markdown, offset) => {
  const block = node.getTopLevelElement();

  const hasAddress =
    !isElementNode(block) ||
    getOrCacheResult(getCacheKey('address', block.getKey()), () => {
      const leaves = getLeafNodes(block);

      return (
        // An editor component can have one as well
        leaves.some((leaf) => !isTextNode(leaf)) ||
        ADDRESS_REGEX.test(leaves.map((leaf) => leaf.getTextContent()).join(''))
      );
    });

  if (!hasAddress) {
    return false;
  }

  // A line break within a text node is exported as a character reference. A long run isn’t worth
  // looking further into
  const start = Math.max(0, offset - 2000);
  const [run] = /** @type {RegExpMatchArray} */ (markdown.slice(start, offset).match(/[\S\n\r]*$/));
  const previous = node.getPreviousSibling();

  return (
    ADDRESS_REGEX.test(run) ||
    (run.length === offset - start && (start > 0 || (!!previous && !isLineBreakNode(previous))))
  );
};

/**
 * Check if a backslash before a `<` in the given text node might not be read as an escape, which
 * would leave a tag. That’s the case after a web address, which takes in the backslash with GitHub
 * Flavored Markdown, and in an HTML block, where no Markdown is read. An HTML block can be in a
 * blockquote or a list item, and run over blank lines, so any raw HTML in the document counts.
 * @param {TextNode} node Text node.
 * @param {object} context Where the `<` is.
 * @param {string} context.markdown Markdown exported from the node.
 * @param {number} context.offset Offset of the `<` in the Markdown.
 * @param {boolean} context.hasHtml Whether the format has HTML blocks, unlike MDX.
 * @returns {boolean} Result.
 */
const isBackslashUnsafe = (node, { markdown, offset, hasHtml }) => {
  const root = node.getParents().at(-1);

  return (
    !root ||
    (hasHtml && getOrCacheResult(getCacheKey('html'), () => getLeafNodes(root).some(hasRawHtml))) ||
    isAfterAddress(node, markdown, offset)
  );
};

/**
 * Escape a `<` in the given text node with a backslash, or with a character reference where a
 * backslash isn’t safe; see {@link isBackslashUnsafe}.
 * @param {TextNode} node Text node.
 * @param {object} context Where the `<` is.
 * @param {string} context.markdown Markdown exported from the node.
 * @param {number} context.offset Offset of the `<` in the Markdown.
 * @param {boolean} context.hasHtml Whether the format has HTML blocks, unlike MDX.
 * @returns {string} Escaped `<`.
 */
export const escapeLessThan = (node, context) =>
  isBackslashUnsafe(node, context) ? '&#60;' : '\\<';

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
 * Check if the given node is inline code with a tag or an expression, or a code span kept as text;
 * see `RAW_CODE_SPAN`.
 * @param {LexicalNode | null} node Node.
 * @returns {boolean} Result.
 */
const isActiveCode = (node) =>
  isTextNode(node) &&
  (node.hasFormat('code') || !!getRawSyntax(node)?.startsWith('`')) &&
  /[<{]/.test(node.getTextContent());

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
 * Check if the text of the given text node needs tidying up by the transformer below: it has a
 * character whose escape or reference is tidied up, or block syntax at the start of a line.
 * @param {TextNode} node Text node that isn’t inline code or raw syntax.
 * @param {(text: string) => boolean} needsEscape Function to check if the text needs any other
 * escape.
 * @returns {boolean} Result.
 */
const needsTextTidyingUp = (node, needsEscape) => {
  const text = node.getTextContent();

  return (
    TIDIED_CHAR_REGEX.test(text) ||
    isLinkResource(node) ||
    isBeforeRawLink(node) ||
    (ADDRESS_REGEX.test(text) && isActiveCode(node.getNextSibling())) ||
    needsEscape(text) ||
    (isAtBlockSyntaxStart(node) && escapeBlockSyntax(text) !== text) ||
    isIndentedDelimiterRow(node, text)
  );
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
 * @param {boolean} [options.hasHtml] Whether the format has HTML blocks, unlike MDX.
 * @returns {TextMatchTransformer} Transformer.
 */
export const createSyntaxEscape = ({
  needsEscape = () => false,
  escapeText = (_node, markdown) => markdown,
  fitRawSyntax = (_node, rawSyntax) => rawSyntax,
  hasHtml = true,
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
    if (!isTextNode(node) || node.hasFormat('code')) {
      return null;
    }

    const rawSyntax = getRawSyntax(node);
    const formatNode = getFormatExportNode(node);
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
      !needsTextTidyingUp(node, needsEscape)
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

    if (rawSyntax !== undefined) {
      return markdown.replace(RAW_TEXT_PLACEHOLDER, () => fitRawSyntax(node, rawSyntax));
    }

    const parent = node.getParent();
    const next = node.getNextSibling();
    const isAtLineEnd = !next || isLineBreakNode(next);

    markdown = escapeNamedCharacterReferences(
      unescapeCharacterReferences(unescapeText(markdown), {
        isInLink: !!parent?.isInline(),
        isAtLineEnd,
        /**
         * Escape a `<` in the text.
         * @param {string} text Markdown exported from the node.
         * @param {number} offset Offset of the `<`.
         * @returns {string} Escaped `<`.
         */
        escapeLessThan: (text, offset) => escapeLessThan(node, { markdown: text, offset, hasHtml }),
      }),
    );

    // First, as a character that needs no escape before a line break can need one before a
    // reference
    markdown = escapeText(node, encodeLineBreaks(markdown));

    if (!parent?.isInline()) {
      // The next node is read on into unless the syntax of a format comes between them, or it’s
      // raw syntax, which is the Markdown as written
      markdown = escapeFootnoteBrackets(
        markdown,
        isTextNode(next) &&
          next.getFormat() === node.getFormat() &&
          getRawSyntax(next) === undefined
          ? next.getTextContent()[0]
          : undefined,
      );
    }

    // After a formatted text, like `**Wow!**`, there’s a marker in between
    if (markdown.endsWith('!') && isBeforeRawLink(node)) {
      markdown = `${markdown.slice(0, -1)}\\!`;
    }

    if (isActiveCode(next)) {
      markdown = escapeTrailingAddress(markdown);
    }

    if (markdown.startsWith('(') && isLinkResource(node)) {
      markdown = `\\${markdown}`;
    }

    if (!isAtBlockSyntaxStart(node) && !isIndentedDelimiterRow(node, node.getTextContent())) {
      return markdown;
    }

    // A formatted node starts with its own syntax, such as `**`, which is left as is
    return escapeBlockSyntax(markdown);
  },
  // Never used to import Markdown or as a shortcut
  regExp: /(?!)/,
  type: 'text-match',
});

/**
 * Transformer for Markdown; see {@link createSyntaxEscape}.
 */
export const BLOCK_SYNTAX_ESCAPE = createSyntaxEscape();
