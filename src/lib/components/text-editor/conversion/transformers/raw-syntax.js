import { $isHeadingNode as isHeadingNode, $isQuoteNode as isQuoteNode } from '@lexical/rich-text';
import { $isLineBreakNode as isLineBreakNode } from 'lexical';

import { hasUnsafeLink } from '../link-safety.js';
import { ATTRIBUTE_LIST_REGEX } from '../markdown/attribute-lists.js';
import { ABBREVIATION_PLACEHOLDER } from '../markdown/block-structure.js';
import { MASKED_SYNTAX_REGEX } from '../markdown/custom-syntax/mask.js';
import {
  ATX_HEADING_MARKER,
  AUTOLINK_REGEX,
  CODE_FENCE,
  CODE_SPAN_SOURCE,
  DEFINITION_LABEL,
  DELIMITER_ROW,
  FOOTNOTE_LABEL,
  FOOTNOTE_REFERENCE,
  FOOTNOTE_REFERENCE_REGEX,
  INLINE_HTML_REGEX,
  LIST_MARKER,
  MARKER_END,
  NAMED_CHARACTER_REFERENCE_REGEX,
  THEMATIC_BREAK_MARKER,
  UNESCAPED_LOOKBEHIND,
} from '../markdown/syntax.js';
import { LINK_RESOURCE_SOURCE } from '../markdown/link-image-syntax.js';
import {
  HIDDEN_CHAR_PLACEHOLDER_REGEX,
  removeImportPlaceholders,
} from '../markdown/placeholders.js';
import {
  ATTACHED_AFTER_PLACEHOLDER,
  ATTACHED_BEFORE_PLACEHOLDER,
  CLOSING_SEQUENCE_PLACEHOLDER,
  BACKTICK_PLACEHOLDER,
  BRACE_PLACEHOLDER,
  LESS_THAN_PLACEHOLDER,
  SYNTAX_START_PLACEHOLDER,
  CODE_LINE_PLACEHOLDER,
  CODE_TAB_PLACEHOLDER,
  CODE_TAG_PLACEHOLDER,
  HTML_BLOCK_PLACEHOLDER,
  MARKER_PAIR_PLACEHOLDER,
  PLACEHOLDER_REFERENCE,
  TEXT_ESCAPE_PLACEHOLDER,
} from '../placeholder-chars.js';
import {
  getAbbreviationMarkdown,
  isAbbreviationSyntax,
  isFormerAbbreviation,
} from './abbreviation.js';
import { isFormerCode, isInIndentedCode } from './indented-code-lines.js';
import { isBrokenLiquidLink } from './liquid-link.js';
import {
  getImportedRawSyntax,
  IMPORT_ONLY,
  isAtLineStart,
  markRawSyntax,
  markRawToken,
  INDENTED_RAW_SYNTAX_REGEX,
  RAW_SYNTAX_REGEX,
} from './raw-syntax-nodes.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { TextNode } from 'lexical';
 */

/**
 * Get the Markdown of a text node imported from raw syntax.
 * @param {TextNode} node Text node.
 * @returns {string | undefined} The Markdown the node was imported from, or its current text if it
 * has been edited since. `undefined` if the node is not raw syntax, or no longer.
 */
export const getRawSyntax = (node) => {
  // So is any text added to code
  if (isInIndentedCode(node)) {
    return node.getTextContent();
  }

  const markdown = getImportedRawSyntax(node);

  if (
    !markdown ||
    isFormerCode(node) ||
    isFormerAbbreviation(node, markdown) ||
    isBrokenLiquidLink(node)
  ) {
    return undefined;
  }

  if (isAbbreviationSyntax(markdown)) {
    return getAbbreviationMarkdown(node);
  }

  // Raw syntax has no escapes, so the text is the Markdown, even if it has been edited since
  return node.getTextContent();
};

/**
 * Import-only transformer that marks the text imported from the Markdown syntax the editor doesn’t
 * support, like a list in a blockquote, so it’s exported as is, while the same text typed by the
 * user, pasted as text, or imported from escaped Markdown, like `\- a`, is escaped; see
 * `BLOCK_SYNTAX_ESCAPE`. Without it, the syntax from the Markdown would be escaped, changing the
 * meaning of the Markdown.
 * @type {TextMatchTransformer}
 */
export const RAW_SYNTAX = {
  ...IMPORT_ONLY,
  importRegExp: RAW_SYNTAX_REGEX,
  /**
   * Leave the text to the other transformers unless it’s at the start of a line. What’s left of a
   * line after formatting or a link can look like block syntax, like ``` ```x``` ```, which is a
   * code span there.
   * @param {TextNode} node Text node.
   * @param {RegExpMatchArray} match Match.
   * @returns {number | false} End index, or `false` to leave the text to other transformers.
   */
  getEndIndex: (node, match) =>
    isAtLineStart(node) ? /** @type {number} */ (match.index) + match[0].length : false,
  /**
   * Mark the text node as raw syntax. The node is left out of the other transformers, as nothing
   * in the syntax is converted.
   * @param {TextNode} node Text node with the matched text.
   */
  replace: markRawSyntax,
};

/**
 * Regular expression to match what can only be in a list with that much indentation, as it would be
 * an indented code block otherwise: a rule, a definition, the delimiter row of a table, or a code
 * fence with its info string. So is a blockquote or a heading, but the indentation is left out of
 * the match, as it can change along with the list.
 */
const NESTED_SYNTAX_REGEX = new RegExp(
  [
    [
      '(?:^ {4,}|(?=\\S)(?<=^ *\\t[ \\t]*))',
      `(?:${THEMATIC_BREAK_MARKER} *$|${DEFINITION_LABEL}|${DELIMITER_ROW}|`,
      `${CODE_FENCE}[^\\t\\n]*)`,
    ].join(''),
    `(?=[>#])(?<=^(?: {4}| *\\t)[ \\t]*)(?:>|${ATX_HEADING_MARKER}${MARKER_END})`,
  ].join('|'),
);

/**
 * Import-only transformer that marks the syntax in a nested list; see {@link RAW_SYNTAX}. A fence
 * is only text in a blockquote, which can have any indentation before a list.
 * @type {TextMatchTransformer}
 */
export const NESTED_RAW_SYNTAX = {
  ...IMPORT_ONLY,
  importRegExp: NESTED_SYNTAX_REGEX,
  /**
   * Leave a fence out of a blockquote to the other transformers.
   * @param {TextNode} node Text node.
   * @param {RegExpMatchArray} match Match.
   * @returns {number | false} End index, or `false` to leave the text to other transformers.
   */
  getEndIndex: (node, match) =>
    isAtLineStart(node) && (!/^ *[`~]/.test(match[0]) || isQuoteNode(node.getParent()))
      ? /** @type {number} */ (match.index) + match[0].length
      : false,
  replace: markRawSyntax,
};

/**
 * Version of {@link RAW_SYNTAX} for a format without indented code blocks, like MDX.
 * @type {TextMatchTransformer}
 */
export const INDENTED_RAW_SYNTAX = { ...RAW_SYNTAX, importRegExp: INDENTED_RAW_SYNTAX_REGEX };

/**
 * Import-only transformer that marks a code span as raw syntax if inline code isn’t enabled. A tag
 * in it would otherwise be taken for raw HTML, which it would become, as the backticks are escaped.
 * @type {TextMatchTransformer}
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
export const RAW_CODE_SPAN = {
  ...IMPORT_ONLY,
  importRegExp: new RegExp(CODE_SPAN_SOURCE),
  replace: markRawSyntax,
};

/**
 * Regular expression source to match a link or an image without text, like `![](a.png)`, which the
 * editor can’t show.
 */
const EMPTY_LINK_SOURCE = [
  `(?=!?\\[)${UNESCAPED_LOOKBEHIND}`,
  `!?\\[[ \\t]*\\]${LINK_RESOURCE_SOURCE}`,
].join('');

/**
 * Regular expression to match a {@link EMPTY_LINK_SOURCE link without text}, or one with a footnote
 * reference for the text, at the start.
 */
const RAW_LINK_START_REGEX = new RegExp(`^!?(?:\\[[ \\t]*\\]|${FOOTNOTE_REFERENCE})\\(`);

/**
 * Regular expression source to match a numeric character reference to a brace, which keeps text
 * like `{{ a }}` from being run by a template language, or to a `%` or a `#` next to a brace.
 */
const BRACE_REFERENCE = [
  '&#(?:0*12[35]|[Xx]0*7[BbDd]);',
  String.raw`(?<=\{)&#(?:0*3[57]|[Xx]0*2[35]);`,
  String.raw`&#(?:0*3[57]|[Xx]0*2[35]);(?=\})`,
].join('|');

/**
 * Regular expression source to match the label a footnote starts with, and the whitespace after it.
 * Any tab has been replaced with a placeholder.
 */
const FOOTNOTE_START = `${FOOTNOTE_LABEL}[ ${CODE_TAB_PLACEHOLDER}]*`;
/**
 * Regular expression source to match the start of a web address.
 */
const ADDRESS_START = String.raw`(?:https?:\/\/|www\.)`;
/**
 * Regular expression source to match a character of a web address that would be read as a marker or
 * escaped: a `~`, a `*`, or a `_` that isn’t within a word.
 */
const ADDRESS_MARKER = String.raw`(?:[~*]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}]))`;

/**
 * Regular expression source to match a character of a web address before the syntax of a template
 * language: anything but the syntax itself, and a hidden character that isn’t read as one.
 */
const ADDRESS_CHAR = [
  String.raw`[^\s<>[\]\\\x60*`,
  `${SYNTAX_START_PLACEHOLDER}${LESS_THAN_PLACEHOLDER}${BRACE_PLACEHOLDER}${BACKTICK_PLACEHOLDER}]`,
].join('');

/**
 * Regular expression to match raw HTML: a line of an HTML block, or a link reference definition,
 * after the placeholder that marks it, inline HTML, like a tag, an autolink or a footnote
 * reference, which would otherwise be escaped on export as text that only looks like one. So is a
 * reference to a placeholder character, which Lexical would otherwise decode, and the import then
 * take for its own, or to a brace, which a template language would then read. An abbreviation
 * definition has a placeholder as well. The placeholder is left out of the match, so an editor
 * component that matches the line after it, which comes first, still takes precedence; see
 * `removePlaceholdersFromMatch()` in `editor-components.js`. It’s included if the line starts
 * with a formatting marker, though: Lexical prefers formatting to a text match that covers the
 * same text, so a line like `*foo*` would otherwise be imported as italic. A component pattern
 * doesn’t start with one.
 */
const RAW_HTML_REGEX = new RegExp(
  [
    // One with a hidden character is in a code span, and there can be HTML after it
    [
      `${ABBREVIATION_PLACEHOLDER}(?!.*${HIDDEN_CHAR_PLACEHOLDER_REGEX.source})`,
      `(?:(?!${MASKED_SYNTAX_REGEX.source}).)+`,
    ].join(''),
    `^${HTML_BLOCK_PLACEHOLDER}(?=[*_~=]).+`,
    [
      `(?<=^${HTML_BLOCK_PLACEHOLDER})`,
      `(?!${HTML_BLOCK_PLACEHOLDER}.*${HIDDEN_CHAR_PLACEHOLDER_REGEX.source}).+`,
    ].join(''),
    // Also along with its placeholder, which tells it from other raw syntax
    `(?<=^[ \\t>]*)${CODE_LINE_PLACEHOLDER}.+`,
    `${CODE_TAG_PLACEHOLDER}?${INLINE_HTML_REGEX.source}`,
    AUTOLINK_REGEX.source,
    // Along with a link destination, which makes it a link unless the footnote is defined
    String.raw`${FOOTNOTE_REFERENCE_REGEX.source}(?:\([^\s()<>]*(?:[ \t]+"[^"\n]*")?\))?`,
    NAMED_CHARACTER_REFERENCE_REGEX.source,
    // Along with the placeholders of a line made of one
    [
      `${ATTACHED_BEFORE_PLACEHOLDER}?${ATTRIBUTE_LIST_REGEX.source}`,
      `(?:[ \\t]*${ATTACHED_AFTER_PLACEHOLDER})?`,
    ].join(''),
    EMPTY_LINK_SOURCE,
    // The closing sequence of a heading, and an escape in a table or a heading kept as text, or in
    // what would be Liquid code, an attribute list or a reference link
    `${CLOSING_SEQUENCE_PLACEHOLDER}#+`,
    `${TEXT_ESCAPE_PLACEHOLDER}\\\\[|#{%[\\]]`,
    `(?=&)${UNESCAPED_LOOKBEHIND}(?:${PLACEHOLDER_REFERENCE}|${BRACE_REFERENCE})`,
  ].join('|'),
);

/**
 * Import-only transformer that marks raw HTML, so it’s exported as is. Neither the Markdown syntax
 * nor the escapes are read in raw HTML, so an escape added to it on export, like `\_` in an
 * attribute value or `\*` in the text of an HTML block, would show up as a backslash. Lexical
 * removes the escapes from the text it has imported, so the text is restored with
 * `getImportedRawSyntax()` once the import is done.
 * @type {TextMatchTransformer}
 * @see https://spec.commonmark.org/0.31.2/#raw-html
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 * @see https://github.com/sveltia/sveltia-cms/issues/1105
 * @see https://github.com/sveltia/sveltia-cms/issues/1106
 */
export const RAW_HTML = {
  ...IMPORT_ONLY,
  importRegExp: RAW_HTML_REGEX,
  /**
   * Mark the text node as raw syntax, unless it’s a link that runs a script, which stays escaped.
   * So does anything with a hidden character; see {@link UNREAD_MARKERS}.
   * @param {TextNode} node Text node with the matched text.
   */
  replace: (node) => {
    const text = node.getTextContent();

    if (
      !HIDDEN_CHAR_PLACEHOLDER_REGEX.test(text) &&
      !(RAW_LINK_START_REGEX.test(text) && hasUnsafeLink(removeImportPlaceholders(text)))
    ) {
      markRawSyntax(node);
    }
  },
};

/**
 * Regular expression to match a line that opens a code block, capturing the label of a footnote it
 * starts with, if any.
 */
const FENCE_LINE_REGEX = new RegExp(
  [
    `^[ \\t]*(${FOOTNOTE_LABEL})?[ \\t]*`,
    `(?:${FOOTNOTE_LABEL}[ \\t]*|(?:${LIST_MARKER}|:)[ \\t]+|>[ \\t]*)*`,
    '(?:`{3,}[^`]*$|~{3,})',
  ].join(''),
);

/**
 * Check if a line that opened a code block no longer does so once it’s edited, or is no longer in a
 * footnote, so what’s in the info string is read as Markdown.
 * @param {string} text Edited line.
 * @param {string} source Markdown it was edited from.
 * @returns {boolean} Result.
 */
export const isBrokenFence = (text, source) => {
  const [sourceMatch, sourceLabel] = source.match(FENCE_LINE_REGEX) ?? [];
  const [match, label] = text.match(FENCE_LINE_REGEX) ?? [];

  return !!sourceMatch && (!match || (!!sourceLabel && !label));
};

/**
 * Import-only transformer that marks a web address that runs into the syntax of a template
 * language, like `https://a.com/{b}`, which GitHub Flavored Markdown reads as a part of the address, while
 * Lexical would break the address on export, and leave the syntax active. One with a marker, before
 * or after the syntax, is left to {@link UNREAD_MARKERS}, which takes the whole address. The
 * lookbehind is slow, so it comes after the start of the address is found.
 * @type {TextMatchTransformer}
 */
export const RAW_ADDRESS = {
  ...IMPORT_ONLY,
  importRegExp: new RegExp(
    [
      String.raw`(?=${ADDRESS_START})(?<!${ADDRESS_START}[^\s<>[\]\\\x60*]{0,500})`,
      String.raw`(?!${ADDRESS_START}[^\s<>[\]\\\x60]*?${ADDRESS_MARKER})`,
      `${ADDRESS_START}${ADDRESS_CHAR}*(?=${MASKED_SYNTAX_REGEX.source})`,
    ].join(''),
    'u',
  ),
  replace: markRawSyntax,
};

/**
 * Regular expression source to look ahead for a fence with a `<` after it on the line.
 */
const TAGGED_FENCE_LOOKAHEAD = '(?=[^\\n<`~]*(?:`{3}|~{3})[^\\n<]*<)';

/**
 * Import-only transformer that marks the line of a footnote or a definition of kramdown that starts
 * with a code block, which can be in a list item or a blockquote, as no escapes can be added to it.
 * So is any other line that opens a code block the editor has as text, if there’s a tag in the info
 * string, so the tag is escaped once the fence is gone; see {@link isBrokenFence}.
 * It comes before {@link RAW_HTML}, which would take the label for a footnote reference.
 * @type {TextMatchTransformer}
 */
export const RAW_NOTE_FENCE = {
  ...IMPORT_ONLY,
  importRegExp: new RegExp(
    [
      '(?<=^ {0,3})',
      `(?:${FOOTNOTE_START}|:[ ${CODE_TAB_PLACEHOLDER}]+|${TAGGED_FENCE_LOOKAHEAD})`,
      `(?:${FOOTNOTE_START}`,
      `|(?:${LIST_MARKER}|:)[ ${CODE_TAB_PLACEHOLDER}]+`,
      `|>[ ${CODE_TAB_PLACEHOLDER}]*)*`,
      '(?:`{3,}[^`\\t\\n]*$|~{3,}(?!~)[^\\t\\n]*$)',
    ].join(''),
  ),
  /**
   * Leave the text to the other transformers unless it’s at the start of a line outside a heading.
   * So is one with a link that runs a script, as not every renderer reads a footnote or a
   * definition, or with a hidden character, which was in a code span.
   * @param {TextNode} node Text node.
   * @param {RegExpMatchArray} match Match.
   * @returns {number | false} End index, or `false` to leave the text to other transformers.
   */
  getEndIndex: (node, match) =>
    isAtLineStart(node) &&
    !isHeadingNode(node.getParent()) &&
    !HIDDEN_CHAR_PLACEHOLDER_REGEX.test(match[0]) &&
    !hasUnsafeLink(removeImportPlaceholders(match[0]))
      ? /** @type {number} */ (match.index) + match[0].length
      : false,
  replace: markRawSyntax,
};

/**
 * Regular expression source to match an escape, or a character other than the given one.
 * @param {string} char Character.
 * @returns {string} Pattern.
 */
const getMarkerContent = (char) => String.raw`(?:\\[^\n]|[^${char}\\\n])*`;
/**
 * Regular expression source to match the place before or after a `~` that isn’t in a web address.
 */
const OUTSIDE_ADDRESS = String.raw`(?<!${ADDRESS_START}\S{0,500})`;

/**
 * Get the regular expression sources to match a pair of markers, like `**`, with punctuation inside
 * and a letter outside.
 * @param {string} char Character the marker is made of.
 * @param {number} length Number of the characters.
 * @returns {string[]} Patterns.
 */
const getPunctuationPairs = (char, length) => {
  const marker = `[${char}]{${length}}`;

  return [
    // Any marker before them can be the start of formatted text that ends there
    [
      String.raw`(?=[${char}])${UNESCAPED_LOOKBEHIND}(?<=^[^${char}]*)`,
      String.raw`${marker}(?![\s${char}])${getMarkerContent(char)}`,
      String.raw`(?<=(?![${char}])[\p{P}\p{S}])${marker}(?=[\p{L}\p{N}])`,
    ].join(''),
    [
      String.raw`(?<=^[^${char}]*[\p{L}\p{N}])${marker}(?=[\p{P}\p{S}])(?![${char}])`,
      String.raw`${getMarkerContent(char)}(?<![\s${char}])${marker}(?![${char}])`,
    ].join(''),
  ];
};

/**
 * Regular expression to match the markers that only some Markdown readers take for formatting, and
 * the editor for text, with the text between them: a pair of single tildes, and a pair of `*`,
 * `**`, `***` or `~~` with punctuation inside and a letter outside, like in `**「大事」**です`, which
 * kramdown reads. So is a link that has a space in its destination, like `[a](my file.pdf)`, a web
 * address with a `~`, or a `_` that isn’t within a word, which would get a backslash as a part of
 * it, and an equation if the editor has no math.
 * @see https://github.github.com/gfm/#strikethrough-extension-
 */
const UNREAD_MARKERS_REGEX = new RegExp(
  [
    // The placeholder comes first, so Lexical takes this rather than formatting with more text
    [
      `${MARKER_PAIR_PLACEHOLDER}(?<pair>[*]{1,3}|~~)`,
      String.raw`(?:\\[^\n]|(?!\k<pair>)[^\\\n])+\k<pair>`,
    ].join(''),
    // A pair in a web address is left to the last pattern
    [
      String.raw`(?=~)${UNESCAPED_LOOKBEHIND}(?<!~)${OUTSIDE_ADDRESS}~(?![\s~])`,
      String.raw`${getMarkerContent('~')}(?<!\s)${OUTSIDE_ADDRESS}~(?!~)`,
    ].join(''),
    ...getPunctuationPairs('*', 3),
    ...getPunctuationPairs('*', 2),
    ...getPunctuationPairs('*', 1),
    ...getPunctuationPairs('~', 2),
    // Liquid code in a destination is left to `RAW_LIQUID_LINK` or the syntax of the editor
    [
      String.raw`(?=!?\[)${UNESCAPED_LOOKBEHIND}!?\[[^[\]\n]*\]`,
      String.raw`\([^\s()<>"'{}]+[ \t]+(?![\s()<>"'])[^()<>"'{}\n]*\)`,
    ].join(''),
    String.raw`(?<![\\$])\$\$(?!\$)[^$]+\$\$(?!\$)`,
    // With no `*` before it on the line, other than one between spaces, those in an address can’t
    // close anything, so they’re all
    // a part of it, as GitHub Flavored Markdown reads it. An address with one is checked first, so
    // the lookbehind only goes back as far as the previous one
    [
      String.raw`(?<=(?:^|\s)\(?)`,
      String.raw`(?=${ADDRESS_START}[^\s*]*\*)`,
      String.raw`(?<=^(?:[^*]|(?<=\s)\*(?=\s))*)`,
      String.raw`${ADDRESS_START}[^\s<>[\]\\\x60]*(?=$|[\s<>])`,
    ].join(''),
    // An address that runs into code or formatting keeps its escapes. A `*` is fine if it’s the
    // only one on the line, as it can’t be a pair then
    [
      String.raw`(?<=(?:^|\s)\(?)`,
      String.raw`(?=${ADDRESS_START}\S*?${ADDRESS_MARKER})`,
      String.raw`${ADDRESS_START}[^\s<>[\]\\\x60*]*`,
      String.raw`(?:(?<=^[^*]*)\*(?=[^*]*$)[^\s<>[\]\\\x60*]*)?(?=$|[\s<>])`,
    ].join(''),
  ].join('|'),
  'u',
);

/**
 * Regular expression to match the marker at the start of a pair, capturing it without the
 * placeholder.
 */
const MARKER_REGEX = new RegExp(`^${MARKER_PAIR_PLACEHOLDER}?(~~?|[*]{1,3})`);

/**
 * Check if a piece of Markdown ends within the destination or the title of a link.
 * @param {string} markdown Markdown.
 * @returns {boolean} Result.
 */
const endsInLinkResource = (markdown) => {
  const start = markdown.lastIndexOf('](');
  let depth = 0;

  return (
    start > -1 &&
    !markdown
      .slice(start + 2)
      .split('')
      .some((char) => {
        depth += { '(': 1, ')': -1 }[char] ?? 0;

        return depth < 0;
      })
  );
};

/**
 * Check if a piece of Markdown has a square bracket whose counterpart is outside it.
 * @param {string} markdown Markdown.
 * @returns {boolean} Result.
 */
const hasUnpairedBracket = (markdown) => {
  let depth = 0;

  return (
    (markdown.match(/\\[^]|[[\]]/g) ?? []).some((bracket) => {
      depth += { '[': 1, ']': -1 }[bracket] ?? 0;

      return depth < 0;
    }) || depth > 0
  );
};

/**
 * Import-only transformer that marks the markers of {@link UNREAD_MARKERS_REGEX} as raw syntax, so
 * they’re not escaped.
 * @type {TextMatchTransformer}
 */
export const UNREAD_MARKERS = {
  ...IMPORT_ONLY,
  importRegExp: UNREAD_MARKERS_REGEX,
  /**
   * Leave a web address alone if something other than text comes right after it, like code, which
   * would be a part of the address without the escape. So is anything that starts or ends in a
   * link, which would no longer be one. What’s around the link is looked at again after it’s
   * imported. A hidden character was in a code span the editor can’t read, whose backticks are
   * escaped, so it would no longer be inert if it were saved as is.
   * @param {TextNode} node Text node.
   * @param {RegExpMatchArray} match Match.
   * @returns {number | false} End index, or `false` to leave the text to other transformers.
   */
  getEndIndex: (node, match) => {
    // The pattern has no `g` flag, so the match has an index
    const end = /** @type {number} */ (match.index) + match[0].length;
    const next = node.getNextSibling();
    const text = node.getTextContent();
    const [closing] = /** @type {RegExpMatchArray} */ (match[0].match(/~{1,2}$|\*{1,3}$|\$\$$|$/));

    return (end === text.length && next && !isLineBreakNode(next)) ||
      endsInLinkResource(text.slice(0, match.index)) ||
      endsInLinkResource(text.slice(0, end - closing.length)) ||
      hasUnpairedBracket(match[0]) ||
      HIDDEN_CHAR_PLACEHOLDER_REGEX.test(match[0])
      ? false
      : end;
  },
  /**
   * Mark the markers, or the web address or the equation.
   * @param {TextNode} node Text node with the matched text.
   * @returns {void | TextNode} Text between the markers, for Lexical to go on with.
   */
  replace: (node) => {
    const text = node.getTextContent();
    const [marker, characters] = text.match(MARKER_REGEX) ?? [];

    if (!marker) {
      if (!hasUnsafeLink(text)) {
        markRawSyntax(node);
      }

      return undefined;
    }

    const [opening, content, closing] = node.splitText(
      marker.length,
      text.length - characters.length,
    );

    markRawToken(opening);
    markRawToken(closing);

    return content;
  },
};
