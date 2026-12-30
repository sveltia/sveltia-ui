/**
 * Placeholder characters used while converting Markdown. They’re Unicode code points that are
 * reserved for internal use like this, so a document has no reason to contain them, unlike those in
 * the Private Use Areas, which icon fonts use. A document can still have them, for example to make
 * the import turn text into raw HTML, so they’re removed from it first with
 * {@link neutralizePlaceholders}. Each placeholder has its own code point, so a new one takes the
 * next one that is free, up to U+FDEF.
 * @see https://www.unicode.org/faq/private_use.html
 */

/**
 * Placeholder for the text of a raw syntax node, which Lexical doesn’t escape.
 */
export const RAW_TEXT_PLACEHOLDER = '\uFDD0';

/**
 * Placeholder for a backtick in the info string of a code block fenced with tildes, which is
 * converted to one fenced with backticks before the Markdown is imported; see
 * `convertTildeFences()`. Unlike that of a tilde fence, the info string of a backtick fence can’t
 * contain a backtick.
 */
export const INFO_BACKTICK = '\uFDD1';

/**
 * Placeholder put after an escaped backslash at the end of a line; see `addImportPlaceholders()`.
 */
export const ESCAPED_BACKSLASH_PLACEHOLDER = '\uFDD2';

/**
 * Placeholder given as the text of inline code made only of whitespace when it’s exported, so
 * Lexical exports its formats; see `getFormatExportNode()`.
 */
export const WHITESPACE_CODE_PLACEHOLDER = '\uFDD4';

/**
 * Placeholder put in place of a tab in a code span; see `addImportPlaceholders()`.
 */
export const CODE_TAB_PLACEHOLDER = '\uFDD5';

/**
 * Placeholder put in place of a space in a code span made only of spaces; see
 * `addImportPlaceholders()`.
 */
export const CODE_SPACE_PLACEHOLDER = '\uFDD6';

/**
 * Placeholder put at the start of a line of an HTML block; see `addImportPlaceholders()`.
 */
export const HTML_BLOCK_PLACEHOLDER = '\uFDD7';

/**
 * Placeholder put before the encoded source of syntax; see `maskSyntax()`.
 */
export const SYNTAX_START_PLACEHOLDER = '\uFDD8';

/**
 * Placeholder put after the encoded source of syntax; see `maskSyntax()`.
 */
export const SYNTAX_END_PLACEHOLDER = '\uFDD9';

/**
 * Placeholder that stands for each character of syntax while looking for issues; see
 * `findSyntaxIssue()`.
 */
export const SYNTAX_FILL_PLACEHOLDER = '\uFDDA';

/**
 * Placeholder put in place of a `<` that isn’t the start of a tag, but would be read as one by
 * Lexical; see `hideTagsInLinks()` and `hideTagsInCodeSpans()`.
 */
export const LESS_THAN_PLACEHOLDER = '\uFDDB';

/**
 * Placeholder put in place of a `{` in the destination or the title of a link, which would be read
 * as an expression of a syntax like MDX; see `hideTagsInLinks()`.
 */
export const BRACE_PLACEHOLDER = '\uFDDC';

/**
 * Placeholder put in place of a backtick in the destination or the title of a link, which Lexical
 * would pair with another one as a code span, while CommonMark reads the link first; see
 * `hideTagsInLinks()`.
 */
export const BACKTICK_PLACEHOLDER = '\uFDDD';

/**
 * Placeholder put in place of a line break within an image or a link, which Lexical can’t read as
 * it reads Markdown line by line; see `joinMultilineLinks()`.
 */
export const LINE_BREAK_PLACEHOLDER = '\uFDDE';

/**
 * Temporary mark of a line break that `joinMultilineLinks()` removes, to count them.
 */
export const LINE_JOIN_PLACEHOLDER = '\uFDDF';

/**
 * Mark of a line break written as `\n` in a table cell, which is put in a break tag so the rest of
 * the cell is read as with a tag; see `encodeCellLineBreaks()`.
 */
export const LEGACY_LINE_BREAK_PLACEHOLDER = '\uFDE0';

/**
 * Placeholder put at the end of the opening fence of a code block fenced with tildes, once for each
 * of them, so the code block is exported with the same fence; see `convertTildeFences()`.
 */
export const TILDE_PLACEHOLDER = '\uFDE1';

/**
 * Placeholder put before a line made of an attribute list that has a line right before it; see
 * `markAttributeListLines()`.
 */
export const ATTACHED_BEFORE_PLACEHOLDER = '\uFDE2';

/**
 * Placeholder put after a line made of an attribute list that has a line right after it; see
 * `markAttributeListLines()`.
 */
export const ATTACHED_AFTER_PLACEHOLDER = '\uFDE3';

/**
 * Placeholder put before a line of a paragraph that Lexical would take for a list item; see
 * `markParagraphLines()`.
 */
export const PARAGRAPH_LINE_PLACEHOLDER = '\uFDE4';

/**
 * Placeholder put before each line of an indented code block; see `markIndentedCode()`.
 */
export const CODE_LINE_PLACEHOLDER = '\uFDE5';

/**
 * Placeholder put after {@link CODE_LINE_PLACEHOLDER} for each blank line above the line of code
 * other than the first one, as they’re a part of the code, but Lexical takes them for a single one.
 */
export const CODE_BLANK_LINE_PLACEHOLDER = '\uFDE7';

/**
 * Placeholder put before each tag in a line of code that can’t be marked as a whole; see
 * `markIndentedCode()`.
 */
export const CODE_TAG_PLACEHOLDER = '\uFDE8';

/**
 * Placeholder put before a pair of markers that not every renderer takes for formatting, so Lexical
 * doesn’t pair them with others; see `markPunctuationPairs()`.
 */
export const MARKER_PAIR_PLACEHOLDER = '\uFDE9';

/**
 * Placeholder put before the closing sequence of an ATX heading, like `##` in `# a ##`, so it’s
 * kept as written, unlike a `#` that is part of the text; see `markClosingSequence()`.
 */
export const CLOSING_SEQUENCE_PLACEHOLDER = '\uFDEA';

/**
 * Placeholder put before an escaped pipe or `#` in Markdown that is imported as text, like a table
 * or a heading in a blockquote, so it’s kept as written; see `markTextTablePipes()` and
 * `markClosingSequence()`.
 */
export const TEXT_ESCAPE_PLACEHOLDER = '\uFDEB';

/**
 * Placeholder put before an escaped `!` with a link after it, like `\\![a](b)`, which would be an
 * image without the backslash; see `markEscapedBangs()`.
 */
export const ESCAPED_BANG_PLACEHOLDER = '\uFDEC';

/**
 * Placeholder put in place of a pipe in the Liquid code in a table row, like that of a filter. It
 * doesn’t separate cells, as the code is run first; see `createTableTransformer()`.
 */
export const LIQUID_PIPE_PLACEHOLDER = '\uFDE6';

/**
 * Placeholder put before a `{` in HTML that would start Liquid code without the character reference
 * it was written with; see `markInertLiquid()`.
 */
export const INERT_BRACE_PLACEHOLDER = '\uFDED';

/**
 * Regular expression to match any character that is, or can become, a placeholder.
 */
const PLACEHOLDER_REGEX = /[\uFDD0-\uFDEF]/g;

/**
 * Source of a regular expression to match a numeric character reference to any of the characters
 * matched by {@link PLACEHOLDER_REGEX}, like `&#xFDD2;` or `&#64978;`.
 */
export const PLACEHOLDER_REFERENCE =
  '&#(?:0*(?:6497[6-9]|649[89]\\d|6500[0-7])|[xX]0*[fF][dD][dDeE][\\da-fA-F]);';

/**
 * Global regular expression to match {@link PLACEHOLDER_REFERENCE}.
 */
const PLACEHOLDER_REFERENCE_REGEX = new RegExp(PLACEHOLDER_REFERENCE, 'g');

/**
 * Replace the references to placeholder characters in the URL or title of a link, which Lexical
 * would decode to the characters. Those in text are kept as they are; see `RAW_HTML`.
 * @param {string} value URL or title.
 * @returns {string} Value without any such reference.
 */
export const neutralizePlaceholderReferences = (value) =>
  value.replace(PLACEHOLDER_REFERENCE_REGEX, '\uFFFD');

/**
 * Replace the placeholder characters that are already in the given Markdown, before the import adds
 * its own. Otherwise, it would take them for its own, and could create a tag from text. They can’t
 * just be deleted, which would join the text around them, like `<` and `img`.
 * @param {string} value Markdown.
 * @returns {string} Markdown without any placeholder.
 */
export const neutralizePlaceholders = (value) => value.replace(PLACEHOLDER_REGEX, '\uFFFD');
