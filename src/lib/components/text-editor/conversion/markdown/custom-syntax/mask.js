/**
 * Hiding the syntax in Markdown from the Markdown import, and restoring it.
 */

import {
  neutralizePlaceholderReferences,
  SYNTAX_END_PLACEHOLDER,
  SYNTAX_START_PLACEHOLDER,
} from '../../placeholder-chars.js';
import { findCodeBlocks, getCodeBlocks, splitLines } from '../code-blocks.js';
import { getLineIndents, LIST_ITEM_REGEX } from '../line-indents.js';
import { SETEXT_UNDERLINE_REGEX, TABLE_ROW_REGEX } from '../block-structure.js';
import { joinSourceLines } from './source.js';
import {
  findFootnoteCodeBlocks,
  findSyntaxTokens,
  hideFootnoteCode,
  findQuotedCodeBlocks,
  createLinePrefixReader,
  getLineStarts,
} from './tokens.js';

/**
 * @import { TextEditorSyntax, TextEditorSyntaxToken } from '#lib/typedefs.js';
 */

/**
 * Letter between the two sources of syntax encoded by {@link encodeSyntax}, which isn’t used for
 * either of them.
 */
const SOURCE_SEPARATOR = 'q';

/**
 * Turn each of the given numbers into as many letters from `a` to `p` as given, one for each
 * hexadecimal digit.
 * @param {Iterable<number>} codes Numbers.
 * @param {number} size Number of letters for each.
 * @returns {string} Letters.
 */
const toLetters = (codes, size) =>
  Array.from(codes, (code) =>
    code
      .toString(16)
      .padStart(size, '0')
      .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16))),
  ).join('');

/**
 * Random letters at the start of the encoded source of syntax. Text that looks like an encoded
 * source, which could be in the Markdown, or typed or pasted into a table cell, would otherwise be
 * decoded to raw syntax, like a `<script>` tag.
 */
const MASK_KEY = toLetters(crypto.getRandomValues(new Uint8Array(16)), 2);

/**
 * Characters before and after the encoded source, including the brackets seen as punctuation.
 */
const [MASK_START, MASK_END] = [
  `⟦${SYNTAX_START_PLACEHOLDER}${MASK_KEY}`,
  `${SYNTAX_END_PLACEHOLDER}⟧`,
];

/**
 * Regular expression to match the source of syntax encoded by {@link maskSyntax}, capturing the
 * encoded source, and the one in the Markdown if it’s different.
 */
export const MASKED_SYNTAX_REGEX = new RegExp(
  `${MASK_START}([a-p]*)(?:${SOURCE_SEPARATOR}([a-p]*))?${MASK_END}`,
);

/**
 * Global version of {@link MASKED_SYNTAX_REGEX}.
 */
export const GLOBAL_MASKED_SYNTAX_REGEX = new RegExp(MASKED_SYNTAX_REGEX, 'g');

/**
 * Regular expression to match a line with nothing but syntax replaced with {@link maskSyntax}.
 */
const MASKED_SYNTAX_LINE_REGEX = new RegExp(`^[ \\t]*(?:${MASKED_SYNTAX_REGEX.source}[ \\t]*)+$`);

/**
 * Check if the given line has nothing but syntax replaced with {@link maskSyntax}, like a tag on a
 * line of its own. Such a line is a block on its own, unlike one with text.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
export const isSyntaxLine = (line) => MASKED_SYNTAX_LINE_REGEX.test(line);

/**
 * Turn each UTF-16 code unit of the given source into 4 letters; see {@link decodeSyntax}.
 * @param {string} source Source.
 * @returns {string} Letters.
 */
const encodeSource = (source) =>
  toLetters(
    Array.from({ length: source.length }, (_, index) => source.charCodeAt(index)),
    4,
  );

/**
 * Encode the source of syntax as letters, so nothing in it is read as Markdown. The result is
 * wrapped with punctuation, like the source, so the formatting delimiters next to it are read the
 * same way.
 * @param {string} source Source.
 * @param {string} [original] Source as it is in the Markdown, with the markers and the escapes of
 * the block it’s in; see {@link unmaskOriginalSyntax}.
 * @returns {string} Encoded source.
 * @see https://spec.commonmark.org/0.31.2/#left-flanking-delimiter-run
 */
export const encodeSyntax = (source, original = source) => {
  const originalLetters = original === source ? '' : `${SOURCE_SEPARATOR}${encodeSource(original)}`;

  return `${MASK_START}${encodeSource(source)}${originalLetters}${MASK_END}`;
};

/**
 * Decode the source of syntax encoded as letters.
 * @param {string} letters Encoded source without the characters around it.
 * @returns {string} Source.
 */
export const decodeSyntax = (letters) =>
  letters.replace(/.{4}/g, (unit) =>
    String.fromCharCode(
      [...unit].reduce((code, letter) => code * 16 + letter.charCodeAt(0) - 97, 0),
    ),
  );

/**
 * Add the content of list items and quotes that the editor can’t have there, and would move out or
 * read as text, to the syntax to be hidden: a fenced code block, also in a footnote, and a JSX
 * element in a list item that has a list or an underlined heading. Moving either could split the
 * element it’s in, or is, which is an error in MDX and other syntaxes.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntaxToken[]} tokens Syntax in the Markdown.
 * @returns {{ start: number, end: number }[]} Ranges to be hidden, in the order they appear.
 */
const addContainerContent = (markdown, tokens) => {
  const sourceLines = splitLines(markdown);
  const lineStarts = getLineStarts(sourceLines);
  const footnoteCodeBlocks = findFootnoteCodeBlocks(sourceLines);
  // Anything in those is hidden along with them
  const lines = hideFootnoteCode(sourceLines, footnoteCodeBlocks);
  const listLines = getLineIndents(lines).map(({ listColumn }) => listColumn !== Infinity);
  const codeBlocks = getCodeBlocks(lines);

  const containerCodeBlocks = [
    ...codeBlocks.filter(({ start }) => listLines[start]),
    ...findQuotedCodeBlocks(lines),
  ];

  if (!containerCodeBlocks.length && !footnoteCodeBlocks.length && !listLines.includes(true)) {
    return tokens;
  }

  /** Indexes of the lines that start a block the editor moves, other than those in a code block. */
  const blockStarts = lineStarts.filter(
    (_start, index) =>
      (LIST_ITEM_REGEX.test(lines[index]) || SETEXT_UNDERLINE_REGEX.test(lines[index])) &&
      !codeBlocks.some(({ start, end }) => index > start && index <= end),
  );

  /** @type {(TextEditorSyntaxToken | { start: number, end: number, kind?: undefined })[]} */
  const ranges = [
    ...tokens,
    ...[
      ...containerCodeBlocks.map(({ start, end }) => ({
        start: lineStarts[start] + lines[start].search(/`{3}|~{3}/),
        end: lineStarts[end] + lines[end].length,
      })),
      // Along with the label of the footnote, which the opening fence has to stay next to
      ...footnoteCodeBlocks.map(({ start, end }) => ({
        start: lineStarts[start] + sourceLines[start].search(/\S/),
        end: lineStarts[end] + sourceLines[end].length,
      })),
    ]
      // What looks like a code block can be part of the syntax, e.g. of a template literal
      .filter(({ start, end }) => !tokens.some((token) => token.start < end && token.end > start)),
  ].sort((a, b) => a.start - b.start);

  /** @type {{ start: number, end: number }[]} */
  const result = [];
  let lineIndex = 0;

  for (let index = 0; index < ranges.length; index += 1) {
    const { start, kind } = ranges[index];
    let closeIndex = index;

    while (lineStarts[lineIndex + 1] <= start) {
      lineIndex += 1;
    }

    if (kind === 'open' && listLines[lineIndex]) {
      let depth = 1;

      while (depth && closeIndex + 1 < ranges.length) {
        closeIndex += 1;
        depth += { open: 1, close: -1, 'self-closing': 0 }[
          ranges[closeIndex].kind ?? 'self-closing'
        ];
      }

      const { end } = ranges[closeIndex];

      if (depth || !blockStarts.some((blockStart) => blockStart > start && blockStart < end)) {
        closeIndex = index;
      }
    }

    result.push({ start, end: ranges[closeIndex].end });
    index = closeIndex;
  }

  return result;
};

/**
 * Separate the blocks that the editor would read as part of the one before them, which could move
 * a closing tag into a blockquote or a list item, unlike its opening tag: a line of syntax
 * after a blockquote, which needs a blank line in between, and an indented line after an indented
 * list. The editor exports the list without its indentation, and the line would then be indented
 * enough to be part of it, so its indentation is removed as well.
 * @param {string} markdown Markdown processed with {@link maskSyntax}.
 * @returns {string} Markdown.
 */
const separateBlocks = (markdown) => {
  const lines = markdown.split('\n');
  const lineIndents = getLineIndents(lines);
  let isInQuote = false;
  let isAfterIndentedList = false;

  return lines
    .map((line, index) => {
      const { indent, listColumn } = lineIndents[index];

      if (!line.trim()) {
        isInQuote = false;

        return line;
      }

      if (listColumn !== Infinity) {
        isInQuote = false;
        // The list starts at this line unless the previous one is in it
        isAfterIndentedList =
          (lineIndents[index - 1]?.listColumn ?? Infinity) === Infinity
            ? indent > 0
            : isAfterIndentedList;

        return line;
      }

      if (isAfterIndentedList && indent) {
        isAfterIndentedList = false;

        // The editor already removes the indentation of a code block, while an indented blockquote
        // is text, which would become a real one without any indentation
        return /^\s*(?:`{3}|~{3})/.test(line)
          ? line
          : line.replace(/^\s+(>)?/, (_match, marker) => (marker ? ' >' : ''));
      }

      isAfterIndentedList = false;

      if (isInQuote && isSyntaxLine(line)) {
        isInQuote = false;

        return `\n${line}`;
      }

      isInQuote ||= line.startsWith('>');

      return line;
    })
    .join('\n');
};

/**
 * Remove the escapes of the pipes from the syntax in the table rows. A pipe in a table cell is
 * escaped, even in an expression, and the editor adds the escapes back; see
 * {@link unmaskSyntaxInTableCell}. Any other line that starts with a pipe is text, which is
 * exported as it was.
 * @param {string} markdown Markdown processed with {@link maskSyntax}.
 * @returns {string} Markdown.
 */
const unescapeTablePipes = (markdown) =>
  markdown
    .split('\n')
    .map((line) =>
      TABLE_ROW_REGEX.test(line)
        ? line.replace(GLOBAL_MASKED_SYNTAX_REGEX, (_match, letters) => {
            const source = decodeSyntax(letters);

            return encodeSyntax(source.replaceAll('\\|', '|'), source);
          })
        : line,
    )
    .join('\n');

/**
 * Restore the syntax replaced with {@link maskSyntax} in the given text as it was in the Markdown,
 * including the markers of a blockquote at the start of each line and the escaped pipes in a table
 * cell, which {@link unmaskSyntax} leaves out.
 * @param {string} text Text.
 * @returns {string} Text with the original source of the syntax.
 */
export const unmaskOriginalSyntax = (text) =>
  text.replace(GLOBAL_MASKED_SYNTAX_REGEX, (_match, letters, originalLetters) =>
    decodeSyntax(originalLetters ?? letters),
  );

/**
 * Restore the syntax in the code blocks. Once the syntax is hidden, a line within it that looks
 * like a code fence no longer counts, so a code block can start or end at another line, and have
 * encoded syntax in it, which would be exported as is after the fence. A code block in a list item,
 * like `- ~~~`, is left alone, as it’s imported as text.
 * @param {string} markdown Markdown processed with {@link maskSyntax}.
 * @returns {string} Markdown.
 */
const unmaskCodeBlocks = (markdown) => {
  let lines = markdown.split('\n');

  /**
   * Restore the syntax in the lines of the given code block, up to the first line that turns into
   * several with a fence among them.
   * @param {{ start: number, end: number }} block Code block.
   * @returns {boolean} Whether there is such a line, so the code blocks after it can be different.
   */
  const unmaskUntilFence = ({ start, end }) => {
    for (let index = start; index <= end; index += 1) {
      if (lines[index].includes(MASK_START)) {
        lines[index] = unmaskOriginalSyntax(lines[index]);

        if (/\n[ \t]*(?:`{3}|~{3})/.test(lines[index])) {
          return true;
        }
      }
    }

    return false;
  };

  /**
   * Restore the syntax in the code blocks, unless they have to be found again.
   * @returns {boolean} Whether they have to.
   */
  const unmaskBlocks = () =>
    findCodeBlocks(lines)
      .filter(({ start }) => /^[ \t]*[`~]/.test(lines[start]))
      .some(unmaskUntilFence);

  while (unmaskBlocks()) {
    lines = lines.join('\n').split('\n');
  }

  return lines.join('\n');
};

/**
 * Replace the syntax in the given Markdown with inert text holding the source, so it goes
 * through the Markdown import untouched. So is the content of list items the editor can’t handle;
 * see {@link addContainerContent}.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax} syntax Syntax.
 * @returns {string} Markdown without syntax.
 * @throws {Error} The Markdown has syntax that can’t be read, which could be broken if the
 * Markdown was imported anyway.
 */
export const maskSyntax = (markdown, syntax) => {
  const { tokens, errorIndex } = findSyntaxTokens(markdown, syntax);

  if (errorIndex !== undefined) {
    throw new Error(`Unsupported ${syntax.label ?? syntax.name} syntax at index ${errorIndex}`);
  }

  const getLinePrefix = createLinePrefixReader(markdown);
  let result = '';
  let index = 0;

  addContainerContent(markdown, tokens).forEach(({ start, end }) => {
    const prefix = getLinePrefix(start, index);
    const original = markdown.slice(start, end);
    let source = original;

    // The editor adds the marker back to each line of a blockquote, but only to the outermost one,
    // and only if it’s at the start of the line. Any other marker is text
    if (/^>\s/.test(prefix)) {
      source = source.replace(/\n> ?/g, '\n');
    }

    result += markdown.slice(index, start);
    result += encodeSyntax(source, original);
    index = end;
  });

  result += markdown.slice(index);

  return unescapeTablePipes(separateBlocks(unmaskCodeBlocks(result)));
};

/**
 * Restore the syntax replaced with {@link maskSyntax} in the given text.
 * @param {string} text Text.
 * @returns {string} Text with the source of the syntax.
 */
export const unmaskSyntax = (text) =>
  text.includes(SYNTAX_START_PLACEHOLDER)
    ? text.replace(GLOBAL_MASKED_SYNTAX_REGEX, (_match, letters) => decodeSyntax(letters))
    : text;

/**
 * Regular expression to match a backslash escape in a link title, as Lexical decodes them.
 */
const TITLE_ESCAPE_REGEX = /\\([!-/:-@[-`{-~])/g;

/**
 * Restore the syntax replaced with {@link maskSyntax} in the title of a link, decoding the Markdown
 * escapes in it. Lexical has decoded those in the rest of the title but couldn’t see the ones in
 * the syntax, and the export escapes the whole title again. A character reference is part of the
 * syntax, like the `&#10;` in a string, so it’s kept as written.
 * @param {string} title Title as imported by Lexical.
 * @returns {string} Title with the source of the syntax.
 * @see https://spec.commonmark.org/0.31.2/#backslash-escapes
 */
export const unmaskSyntaxInLinkTitle = (title) =>
  title.replace(GLOBAL_MASKED_SYNTAX_REGEX, (_match, letters) =>
    neutralizePlaceholderReferences(decodeSyntax(letters)).replace(TITLE_ESCAPE_REGEX, '$1'),
  );

/**
 * Remove the random key from the given Markdown. All the encoded syntax is restored by the time the
 * content is exported, so this only makes sure the key can’t be saved, where someone could read it
 * to forge encoded syntax; see {@link MASK_KEY}.
 * @param {string} markdown Exported Markdown.
 * @returns {string} Markdown without the key.
 */
export const removeMaskKey = (markdown) => markdown.replaceAll(MASK_KEY, '');

/**
 * Restore the syntax replaced with {@link maskSyntax} in the given text of a table cell, where a
 * pipe has to be escaped and a line break can’t be used.
 * @param {string} text Text.
 * @returns {string} Text with the source of the syntax.
 */
export const unmaskSyntaxInTableCell = (text) =>
  text.replace(GLOBAL_MASKED_SYNTAX_REGEX, (_match, letters) =>
    joinSourceLines(decodeSyntax(letters))
      // A tag with a comment can’t be moved out of the cell; see `$isolateBlock()`
      .replace(/\s*\n\s*/g, ' ')
      .replaceAll('|', '\\|'),
  );
