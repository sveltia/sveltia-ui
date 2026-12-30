/**
 * Regular expression sources and helpers to read the Markdown syntax, shared by the Markdown
 * processing and the transformers. They don’t depend on Lexical.
 */

import { CODE_TAB_PLACEHOLDER, LINE_BREAK_PLACEHOLDER } from '../placeholder-chars.js';

/**
 * Regular expression source to match the place after a character that isn’t escaped: one preceded
 * by an even number of backslashes, which escape each other.
 */
export const UNESCAPED_LOOKBEHIND = String.raw`(?<!(?:^|[^\\])(?:\\\\)*\\)`;

/**
 * Count the backslashes right before the given index, which escape the character there if their
 * number is odd. They’re counted rather than matched with a regular expression, which would take
 * quadratic time on a long run of backslashes.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {number} Number of backslashes.
 */
export const countBackslashesBefore = (text, index) => {
  let count = 0;

  while (text[index - count - 1] === '\\') {
    count += 1;
  }

  return count;
};

/**
 * Regular expression source to match a whitespace, punctuation or symbol character, which can
 * flank a delimiter run as opposed to a word character. It needs the `u` flag.
 * @see https://spec.commonmark.org/0.31.2/#left-flanking-delimiter-run
 */
export const WHITESPACE_OR_PUNCTUATION = String.raw`[\s\p{P}\p{S}]`;

/**
 * Regular expression to match a {@link WHITESPACE_OR_PUNCTUATION whitespace, punctuation or symbol
 * character}.
 */
export const WHITESPACE_OR_PUNCTUATION_REGEX = new RegExp(WHITESPACE_OR_PUNCTUATION, 'u');

/**
 * Regular expression to match an ASCII punctuation character, which every Markdown reader takes for
 * punctuation, unlike other symbols.
 */
export const ASCII_PUNCTUATION_REGEX = /[!-/:-@[-`{-~]/;
/**
 * Regular expression to match a letter or a digit, which no Markdown reader takes for punctuation.
 */
export const LETTER_OR_DIGIT_REGEX = /[\p{L}\p{N}]/u;

/**
 * Check if the given character is a word character, which is neither whitespace nor punctuation
 * (or a symbol). An underscore next to one on both sides can’t open or close emphasis.
 * @param {string | undefined} char Character.
 * @returns {boolean} Result.
 * @see https://spec.commonmark.org/0.31.2/#left-flanking-delimiter-run
 */
export const isWordChar = (char) => !!char && !WHITESPACE_OR_PUNCTUATION_REGEX.test(char);

/**
 * Get the first character of the given text as a code point, so an emoji isn’t taken for a word
 * character, as half of its surrogate pair would be.
 * @param {string | undefined} text Text.
 * @returns {string | undefined} Character.
 */
export const getFirstChar = (text) => text?.match(/^./su)?.[0];

/**
 * Get the last character of the given text as a code point; see `getFirstChar()`.
 * @param {string | undefined} text Text.
 * @returns {string | undefined} Character.
 */
export const getLastChar = (text) => text?.match(/.$/su)?.[0];

/**
 * Regular expression source to match the characters of a thematic break. Each character is spelled
 * out rather than matched with a backreference, so the source can be combined with other capturing
 * groups.
 */
export const THEMATIC_BREAK_MARKER = String.raw`(?:${[
  String.raw`-(?:[ \t]*-){2,}`,
  String.raw`\*(?:[ \t]*\*){2,}`,
  String.raw`_(?:[ \t]*_){2,}`,
].join('|')})`;

/**
 * Regular expression source to match a thematic break after its indentation, like `***` or
 * `- - -`, up to the end of the line.
 * @see https://spec.commonmark.org/0.31.2/#thematic-breaks
 */
export const THEMATIC_BREAK = String.raw`${THEMATIC_BREAK_MARKER}[ \t]*$`;

/**
 * Regular expression source to match the characters of a setext heading underline.
 */
export const SETEXT_UNDERLINE_MARKER = '(?:=+|-+)';

/**
 * Regular expression source to match a setext heading underline after its indentation, like `===`
 * or `---`, up to the end of the line. A single `-` is also a bullet list item, so where both are
 * matched as alternatives, the list item comes first.
 * @see https://spec.commonmark.org/0.31.2/#setext-headings
 */
export const SETEXT_UNDERLINE = String.raw`${SETEXT_UNDERLINE_MARKER}[ \t]*$`;

/**
 * Regular expression source to match the opening sequence of an ATX heading, like `##`, which has
 * to be followed by {@link MARKER_END}.
 * @see https://spec.commonmark.org/0.31.2/#atx-headings
 */
export const ATX_HEADING_MARKER = '#{1,6}';
/**
 * Regular expression source to match a bullet list marker, which has to be followed by
 * {@link MARKER_END}.
 * @see https://spec.commonmark.org/0.31.2/#list-items
 */
export const BULLET_LIST_MARKER = '[-+*]';
/**
 * Regular expression source to match the number of an ordered list marker.
 * @see https://spec.commonmark.org/0.31.2/#list-items
 */
export const ORDERED_LIST_NUMBER = String.raw`\d{1,9}`;
/**
 * Regular expression source to match the delimiter after the number of an ordered list marker.
 */
export const ORDERED_LIST_DELIMITER = '[.)]';

/**
 * Regular expression source to match an ordered list marker, like `1.` or `1)`.
 */
const ORDERED_LIST_MARKER = `${ORDERED_LIST_NUMBER}${ORDERED_LIST_DELIMITER}`;

/**
 * Regular expression source to match a bullet or ordered list marker, which has to be followed by
 * {@link MARKER_END}.
 */
export const LIST_MARKER = `(?:${BULLET_LIST_MARKER}|${ORDERED_LIST_MARKER})`;
/**
 * Regular expression source to match the place after an ATX heading or list marker: whitespace or
 * the end of the line.
 */
export const MARKER_END = String.raw`(?=[ \t]|$)`;
/**
 * Regular expression source to match a code fence, made of three or more backticks or tildes.
 * @see https://spec.commonmark.org/0.31.2/#fenced-code-blocks
 */
export const CODE_FENCE = '(?:`{3,}|~{3,})';
/**
 * Regular expression source to match a code fence that can open a block: one of backticks can’t be
 * followed by a backtick on the same line. It only works on a single line.
 * @see https://spec.commonmark.org/0.31.2/#fenced-code-blocks
 */
export const OPENING_FENCE = '(?:`{3,}(?=[^`]*$)|~{3,})';

/**
 * Get the number of blockquote markers in what comes before the content of a line, which is the
 * nesting level of the blockquote.
 * @param {string} markers Start of a line, with nothing but markers and whitespace.
 * @returns {number} Level, or `0` if the line isn’t in a blockquote.
 */
export const getBlockquoteLevel = (markers) => markers.split('>').length - 1;

/**
 * Placeholders of whitespace within an HTML tag: a tab and a line break; see
 * `addImportPlaceholders()` and `joinMultilineLinks()`.
 */
const SPACE_PLACEHOLDERS = `${CODE_TAB_PLACEHOLDER}${LINE_BREAK_PLACEHOLDER}`;
/**
 * Whitespace within an HTML tag.
 */
const TAG_SPACE = `[ \\t${SPACE_PLACEHOLDERS}]`;

/**
 * Regular expression source to match an HTML open tag or closing tag.
 * @see https://spec.commonmark.org/0.31.2/#raw-html
 */
export const HTML_TAG_SOURCE =
  `<[A-Za-z][A-Za-z0-9-]*(?:${TAG_SPACE}+[A-Za-z_:][\\w.:-]*` +
  `(?:${TAG_SPACE}*=${TAG_SPACE}*` +
  `(?:[^\\s"'=<>\`${SPACE_PLACEHOLDERS}]+|'[^'\\n]*'|"[^"\\n]*"))?)*` +
  `${TAG_SPACE}*/?>|</[A-Za-z][A-Za-z0-9-]*${TAG_SPACE}*>`;

/**
 * Regular expression source to match the place before a `<` that isn’t escaped. The lookahead comes
 * first, so the lookbehind is only tried before a `<`.
 */
const UNESCAPED_LT_SOURCE = `(?=<)${UNESCAPED_LOOKBEHIND}`;

/**
 * Regular expression to match inline raw HTML on a line: an open tag, a closing tag, a comment, a
 * processing instruction, a declaration or a CDATA section, which isn’t escaped.
 * @see https://spec.commonmark.org/0.31.2/#raw-html
 */
export const INLINE_HTML_REGEX = new RegExp(
  [
    UNESCAPED_LT_SOURCE,
    '(?:',
    [
      HTML_TAG_SOURCE,
      // Comment
      String.raw`<!-->|<!--->|<!--.*?-->`,
      // Processing instruction
      String.raw`<\?.*?\?>`,
      // Declaration
      String.raw`<![A-Za-z][^>]*>`,
      // CDATA section
      String.raw`<!\[CDATA\[.*?\]\]>`,
    ].join('|'),
    ')',
  ].join(''),
);

/**
 * Regular expression to match inline raw HTML that can span lines, from a `<`. What isn’t a tag
 * ends at another one of its kind, so the time it takes to match many that are never closed stays
 * linear. It has to be used with the `y` flag.
 */
export const MULTILINE_HTML_REGEX = new RegExp(
  [
    HTML_TAG_SOURCE.replaceAll('[ \\t', '[ \\t\\n').replaceAll(/\\n\]\*(['"])/g, ']*$1'),
    String.raw`<!--(?:(?!<!--)[^])*?-->`,
    String.raw`<\?(?:(?!<\?)[^])*?\?>`,
    '<![A-Za-z][^<>]*>',
    String.raw`<!\[CDATA\[(?:(?!<!\[CDATA\[)[^])*?\]\]>`,
  ].join('|'),
  'y',
);

/**
 * Regular expression source to match a URI scheme that runs a script or embeds content, in any
 * case, as a scheme is case-insensitive.
 */
export const UNSAFE_SCHEME_SOURCE = `(?:${['javascript', 'vbscript', 'data']
  .map((scheme) => scheme.replace(/[a-z]/g, (char) => `[${char}${char.toUpperCase()}]`))
  .join('|')})`;

/**
 * Regular expression to match an autolink, like `<https://example.com>` or `<foo@example.com>`,
 * which isn’t escaped.
 * @see https://spec.commonmark.org/0.31.2/#autolinks
 */
export const AUTOLINK_REGEX = new RegExp(
  [
    UNESCAPED_LT_SOURCE,
    '(?:',
    [
      // URI, other than one with a scheme that runs a script or embeds content, which is left to
      // be escaped as text
      String.raw`<(?!${UNSAFE_SCHEME_SOURCE}:)[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>`,
      // Email address
      String.raw`<[\w.!#$%&'*+/=?^\x60{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?` +
        String.raw`(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*>`,
    ].join('|'),
    ')',
  ].join(''),
);

/**
 * Regular expression source to match the label of a link reference definition or a footnote
 * definition, like `[foo]:` in `[foo]: https://example.com` or `[^1]:` in `[^1]: Note`.
 * @see https://spec.commonmark.org/0.31.2/#link-reference-definitions
 */
export const DEFINITION_LABEL = String.raw`\[(?:[^\\[\]]|\\.)+\]:`;

/**
 * Regular expression source to match the label a footnote starts with, like `[^1]:`, which can have
 * an escaped bracket. Any whitespace other than spaces and tabs, like a no-break space, is a part
 * of the label.
 * @see https://github.github.com/gfm/
 */
export const FOOTNOTE_LABEL = String.raw`\[\^(?:[^ \t\r\n\\[\]]|\\[^ \t\r\n])+\]:`;
/**
 * Regular expression source to match the label of a footnote for any renderer. Some, like
 * Python-Markdown, allow whitespace or an opening bracket in it, unlike {@link FOOTNOTE_LABEL}. Use
 * it to keep what’s in the footnote there, rather than to tell if there is one.
 */
export const LOOSE_FOOTNOTE_LABEL = String.raw`\[\^(?:[^\\\]\n]|\\.)+\]:`;
/**
 * Regular expression source to match the name of a footnote in a reference, like `^1` in `[^1]`,
 * which can have an escaped bracket.
 */
export const FOOTNOTE_NAME = String.raw`\^(?:[^\s\\[\]]|\\\S)+`;
/**
 * Regular expression source to match a footnote reference, like `[^1]`. That includes text that
 * only looks like one, as its last bracket is escaped, so it’s kept as written.
 */
export const FOOTNOTE_REFERENCE = String.raw`\[(?:${FOOTNOTE_NAME}|\^[^\s[\]]+)\]`;
/**
 * Regular expression to match the opening fence of a code block on the line of the label of a
 * footnote, capturing the markers of any list item and blockquote it’s in, if any, and the
 * fence. A tab can have been replaced with a placeholder.
 */
export const FOOTNOTE_FENCE_REGEX = new RegExp(
  [
    `^ {0,3}${FOOTNOTE_LABEL}[ \\t${CODE_TAB_PLACEHOLDER}]*`,
    `((?:${LIST_MARKER}[ \\t${CODE_TAB_PLACEHOLDER}]+|>[ \\t${CODE_TAB_PLACEHOLDER}]*)*)`,
    `(${OPENING_FENCE})`,
  ].join(''),
);

/**
 * Regular expression source to match the destination of a link reference definition, which is
 * either in angle brackets, on a single line, or has no whitespace.
 * @see https://spec.commonmark.org/0.31.2/#link-destination
 */
export const DEFINITION_DESTINATION = String.raw`(?:<[^<>\n]*>|[^\s<]\S*)`;

/**
 * Regular expression to match a footnote reference, like `[^1]`, which isn’t escaped. Footnotes
 * aren’t supported, but they’re read by GitHub and many other renderers.
 * @see https://github.github.com/gfm/
 */
export const FOOTNOTE_REFERENCE_REGEX = new RegExp(`${UNESCAPED_LOOKBEHIND}${FOOTNOTE_REFERENCE}`);
/**
 * Regular expression to match a named character reference, like `&copy;`, which isn’t escaped.
 * Lexical imports it as text, the same as the escaped `\&copy;`, which is exported escaped; see
 * `escapeNamedCharacterReferences()`. The lookahead comes first, so the lookbehind is only tried
 * before a `&`.
 * @see https://spec.commonmark.org/0.31.2/#entity-and-numeric-character-references
 */
export const NAMED_CHARACTER_REFERENCE_REGEX = new RegExp(
  `(?=&)${UNESCAPED_LOOKBEHIND}&[A-Za-z][A-Za-z\\d]*;`,
);

/**
 * Pattern to match the start of a block that can interrupt a paragraph, after the indentation: a
 * list item, a heading or a code fence. An ordered list can only do so if it starts with 1.
 * @see https://spec.commonmark.org/0.31.2/#paragraphs
 */
export const PARAGRAPH_INTERRUPTER = '(?:[-+*]|#{1,6}|1[.)])[ \\t]|`{3}|~{3}';

/**
 * Match a sticky regular expression at the given index.
 * @param {RegExp} regExp Regular expression with the `y` flag.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {RegExpExecArray | null} Match.
 */
export const matchAt = (regExp, text, index) => {
  regExp.lastIndex = index;

  return regExp.exec(text);
};

/**
 * Match the code span that starts at the given index, or the run of backticks if it opens none. A
 * code span ends within the same paragraph.
 * @param {string} text Text.
 * @param {number} index Index of the first backtick.
 * @returns {{ runLength: number, span: string | undefined }} Length of the run, and the code span.
 */
export const matchCodeSpan = (text, index) => {
  const [{ length }] = /** @type {RegExpExecArray} */ (matchAt(/`+/y, text, index));

  const [span] =
    matchAt(
      new RegExp(`\`{${length}}(?:(?!\\n[ \\t]*\\n)[^])*?(?<!\`)\`{${length}}(?!\`)`, 'y'),
      text,
      index,
    ) ?? [];

  return { runLength: length, span };
};

/**
 * A line that can be the delimiter row of a table, which makes the line before it a header row,
 * even within a paragraph: nothing but dashes with a pipe or a colon.
 */
export const DELIMITER_ROW = String.raw`(?=[^\n]*-)(?=[^\n]*[|:])[|: \t-]+$`;

/**
 * Regular expression source to match a code span. It has a capture group.
 */
export const CODE_SPAN_SOURCE = [
  `(?=\`)${UNESCAPED_LOOKBEHIND}(?<!${UNESCAPED_LOOKBEHIND}\`)`,
  '(`+)(?!`)[^]*?(?<!`)\\1(?!`)',
].join('');

/**
 * Regular expression sources to match what a text that is saved as is would be read as: inline
 * HTML, an autolink, or a named or numeric character reference, which can have any number of digits
 * in kramdown.
 */
export const HTML_OR_REFERENCE_SOURCES = [
  INLINE_HTML_REGEX.source,
  AUTOLINK_REGEX.source,
  NAMED_CHARACTER_REFERENCE_REGEX.source,
  String.raw`&#(?:\d+|[xX][\da-fA-F]+);`,
];
