/**
 * Placeholders added to Markdown before it’s imported, so Lexical reads it as CommonMark does,
 * and removed from the imported text.
 */

import {
  CLOSING_SEQUENCE_PLACEHOLDER,
  CODE_BLANK_LINE_PLACEHOLDER,
  CODE_LINE_PLACEHOLDER,
  CODE_SPACE_PLACEHOLDER,
  CODE_TAB_PLACEHOLDER,
  CODE_TAG_PLACEHOLDER,
  ESCAPED_BACKSLASH_PLACEHOLDER,
  ESCAPED_BANG_PLACEHOLDER,
  HTML_BLOCK_PLACEHOLDER,
  BACKTICK_PLACEHOLDER,
  BRACE_PLACEHOLDER,
  LESS_THAN_PLACEHOLDER,
  LINE_BREAK_PLACEHOLDER,
  LIQUID_PIPE_PLACEHOLDER,
  MARKER_PAIR_PLACEHOLDER,
  ATTACHED_AFTER_PLACEHOLDER,
  ATTACHED_BEFORE_PLACEHOLDER,
  PARAGRAPH_LINE_PLACEHOLDER,
  TEXT_ESCAPE_PLACEHOLDER,
  TILDE_PLACEHOLDER,
} from '../placeholder-chars.js';
import { hasOpenDestination, hasUnsafeLink } from '../link-safety.js';
import {
  ABBREVIATION_DEFINITION_REGEX,
  ABBREVIATION_PLACEHOLDER,
  createHtmlBlockReader,
  findHtmlBlockLines,
  endsParagraph,
  findLinkDefinitionLines,
  isParagraphLine,
  TABLE_ROW_REGEX,
} from './block-structure.js';
import { ATTRIBUTE_LIST_LINE_REGEX } from './attribute-lists.js';
import {
  findCodeBlocks,
  getCodeBlocks,
  mapLinesOutsideCodeBlocks,
  mapOutsideCodeBlocks,
  splitLines,
} from './code-blocks.js';
import { findHtmlLines } from './html-lines.js';
import { findCodeSpans, mapCodeSpans } from './code-spans.js';
import { MASKED_SYNTAX_REGEX, unmaskSyntax } from './custom-syntax/mask.js';
import {
  countBackslashesBefore,
  DELIMITER_ROW,
  FOOTNOTE_LABEL,
  INLINE_HTML_REGEX,
  LIST_MARKER,
  UNESCAPED_LOOKBEHIND,
} from './syntax.js';

/**
 * @import { CodeSpan } from './code-spans.js';
 */

/**
 * Global version of `INLINE_HTML_REGEX`.
 */
const GLOBAL_INLINE_HTML_REGEX = new RegExp(INLINE_HTML_REGEX, 'g');

/**
 * Add placeholders around the backslashes at the end of a line, so Lexical reads them as CommonMark
 * does. Lexical looks for a hard line break, a backslash at the end of a line, after it has removed
 * the escapes from the text, so an escaped backslash, like `foo\\`, `` `foo\` `` in a code span or
 * `_foo\\_`, becomes a hard line break, losing the backslash, and `foo\\\` loses its hard line
 * break. A placeholder after the escaped backslashes, or before the closing backticks of a code
 * span, keeps the backslash from ending the text.
 * @param {string} line Line.
 * @returns {string} Processed line.
 * @see https://spec.commonmark.org/0.31.2/#hard-line-breaks
 */
const markLineEndBackslashes = (line) => {
  if (!/[\\`][*_~]*$/.test(line)) {
    return line;
  }

  const codeSpan = findCodeSpans(line).findLast(({ end }) => /^[*_~]*$/.test(line.slice(end)));

  // Backslashes are literal in a code span
  if (codeSpan) {
    const index = codeSpan.end - codeSpan.fenceLength;

    return line[index - 1] === '\\'
      ? `${line.slice(0, index)}${ESCAPED_BACKSLASH_PLACEHOLDER}${line.slice(index)}`
      : line;
  }

  // The escaped backslashes are followed by formatting markers, if any, and the backslash of a hard
  // line break, if any. They’re counted from the end rather than matched with a regular expression,
  // which would take quadratic time on a long run of backslashes or markers
  const index = [true, false]
    .map((hasHardLineBreak) => {
      let end = line.length - (hasHardLineBreak && line.endsWith('\\') ? 1 : 0);

      while (end > 0 && '*_~'.includes(line[end - 1])) {
        end -= 1;
      }

      const backslashes = countBackslashesBefore(line, end);

      return backslashes && backslashes % 2 === 0 ? end : -1;
    })
    .find((end) => end !== -1);

  return index === undefined
    ? line
    : `${line.slice(0, index)}${ESCAPED_BACKSLASH_PLACEHOLDER}${line.slice(index)}`;
};

/**
 * Replace the tabs in the code spans of a line, and the spaces in a code span made only of spaces,
 * with placeholders. Lexical turns a tab into a tab node, which has no format, so a tab in a code
 * span would leave the code span, and a code span with only tabs would be exported as text. Also,
 * Lexical takes a paragraph with up to 3 whitespace characters as empty, and removes it, even if
 * they’re code, like `` ` ` ``. The spaces of other code spans are left alone, as one of them is
 * stripped from both ends of the code span if the code isn’t all spaces.
 * @param {string} line Line.
 * @returns {string} Processed line.
 * @see https://spec.commonmark.org/0.31.2/#code-spans
 */
const markCodeSpanWhitespace = (line) => {
  if (!/`[ \t]|\t/.test(line)) {
    return line;
  }

  return mapCodeSpans(line, {
    /**
     * Replace the whitespace in the code of a code span.
     * @param {string} codeSpan Code span, with its backticks.
     * @param {CodeSpan} span Position of the code span.
     * @returns {string} Processed code span.
     */
    inside: (codeSpan, { fenceLength }) => {
      const fence = codeSpan.slice(0, fenceLength);
      const content = codeSpan.slice(fenceLength, -fenceLength);

      return `${fence}${
        /^ +$/.test(content)
          ? CODE_SPACE_PLACEHOLDER.repeat(content.length)
          : content.replaceAll('\t', CODE_TAB_PLACEHOLDER)
      }${fence}`;
    },
  });
};

/**
 * Regular expression to match an escape, or a run of `*` or `~`.
 */
const MARKER_RUN_REGEX = /\\[^]|\*+|~+/g;

/**
 * Put a placeholder before each pair of markers with punctuation inside and a letter outside, like
 * `**注意：**設定`, in a line with another pair of them. Only kramdown takes it for a pair, and
 * Lexical would pair the first marker with the last one, so the text in between would become a part
 * of the formatted text. A line whose markers aren’t all in pairs is left alone, and so is one with
 * code.
 * @param {string} line Line.
 * @returns {string} Processed line.
 */
const markPunctuationPairs = (line) => {
  if (line.includes('`') || !/(?:\*|~~)[^]*[\p{P}\p{S}](?:\*|~~)/u.test(line)) {
    return line;
  }

  const runs = [...line.matchAll(MARKER_RUN_REGEX)].filter(([run]) => !run.startsWith('\\'));

  /** @type {number[]} */
  const starts = ['*', '~'].flatMap((char) => {
    const markers = runs.filter(([run]) => run.startsWith(char));

    const pairs = markers.flatMap((opening, index) =>
      index % 2 ? [] : [{ opening, closing: markers[index + 1] }],
    );

    const isPaired = pairs.every(
      ({ opening, closing }) =>
        closing?.[0] === opening[0] &&
        (char === '*' ? opening[0].length < 4 : opening[0].length === 2) &&
        /^\S/.test(line.slice(opening.index + opening[0].length)) &&
        /\S/.test(line[closing.index - 1]),
    );

    return pairs.length > 1 && isPaired
      ? pairs
          .filter(
            ({ opening: { 0: marker, index: start }, closing: { index: end } }) =>
              (/[\p{P}\p{S}]$/u.test(line.slice(start, end)) &&
                /^[\p{L}\p{N}]/u.test(line.slice(end + marker.length))) ||
              (/[\p{L}\p{N}]$/u.test(line.slice(0, start)) &&
                /^[\p{P}\p{S}]/u.test(line.slice(start + marker.length))),
          )
          .map(({ opening }) => opening.index)
      : [];
  });

  return starts
    .sort((a, b) => b - a)
    .reduce(
      (text, start) => `${text.slice(0, start)}${MARKER_PAIR_PLACEHOLDER}${text.slice(start)}`,
      line,
    );
};

/**
 * Hidden characters and their placeholders; see `hideTagsInLinks()` and `hideTagsInCodeSpans()`.
 * @type {[string, string][]}
 */
export const HIDDEN_CHARS = [
  ['<', LESS_THAN_PLACEHOLDER],
  ['{', BRACE_PLACEHOLDER],
  ['`', BACKTICK_PLACEHOLDER],
];

/**
 * Regular expression to match any of the {@link HIDDEN_CHARS} placeholders.
 */
export const HIDDEN_CHAR_PLACEHOLDER_REGEX = new RegExp(
  `[${LESS_THAN_PLACEHOLDER}${BRACE_PLACEHOLDER}${BACKTICK_PLACEHOLDER}]`,
);

/**
 * Global version of `HIDDEN_CHAR_PLACEHOLDER_REGEX`.
 */
const GLOBAL_HIDDEN_CHAR_PLACEHOLDER_REGEX = new RegExp(HIDDEN_CHAR_PLACEHOLDER_REGEX, 'g');

/**
 * Hidden characters by their placeholders.
 * @type {Record<string, string>}
 */
const HIDDEN_CHAR_MAP = Object.fromEntries(
  HIDDEN_CHARS.map(([char, placeholder]) => [placeholder, char]),
);

/**
 * Regular expression to match the placeholders that don’t stand for anything.
 */
const REMOVED_PLACEHOLDER_REGEX = new RegExp(
  `[${[
    ESCAPED_BACKSLASH_PLACEHOLDER,
    HTML_BLOCK_PLACEHOLDER,
    TILDE_PLACEHOLDER,
    ATTACHED_BEFORE_PLACEHOLDER,
    ATTACHED_AFTER_PLACEHOLDER,
    PARAGRAPH_LINE_PLACEHOLDER,
    CODE_LINE_PLACEHOLDER,
    CODE_BLANK_LINE_PLACEHOLDER,
    CODE_TAG_PLACEHOLDER,
    MARKER_PAIR_PLACEHOLDER,
    CLOSING_SEQUENCE_PLACEHOLDER,
    TEXT_ESCAPE_PLACEHOLDER,
    ESCAPED_BANG_PLACEHOLDER,
  ].join('')}]`,
  'g',
);

/**
 * Remove the placeholders added by `addImportPlaceholders()` from imported text, and restore the
 * syntax replaced with `maskSyntax()`.
 * @param {string} text Text.
 * @returns {string} Text without the placeholders.
 */
export const removeImportPlaceholders = (text) =>
  unmaskSyntax(text)
    .replace(REMOVED_PLACEHOLDER_REGEX, '')
    .replaceAll(LINE_BREAK_PLACEHOLDER, '\n')
    .replaceAll(LIQUID_PIPE_PLACEHOLDER, '|')
    .replace(GLOBAL_HIDDEN_CHAR_PLACEHOLDER_REGEX, (placeholder) => HIDDEN_CHAR_MAP[placeholder])
    .replaceAll(CODE_TAB_PLACEHOLDER, '\t')
    .replaceAll(CODE_SPACE_PLACEHOLDER, ' ');

/**
 * Regular expression to match the syntax encoded by `maskSyntax()` that has text after it.
 */
const SYNTAX_BEFORE_TEXT_REGEX = new RegExp(
  `${MASKED_SYNTAX_REGEX.source}(?=.)(?!${MASKED_SYNTAX_REGEX.source})`,
  'g',
);

/**
 * Regular expression to match the syntax encoded by `maskSyntax()` at the start of a line that has
 * text after it.
 */
const SYNTAX_AT_START_REGEX = new RegExp(`^(?:${MASKED_SYNTAX_REGEX.source})+(?=.)`);

/**
 * Check if the given line is an abbreviation definition that can be saved as is. One with a link
 * that runs a script, or that goes on in the next line, is read like any other text, so the link is
 * removed or escaped.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
const isSafeAbbreviationDefinition = (line) => {
  if (!ABBREVIATION_DEFINITION_REGEX.test(line)) {
    return false;
  }

  const text = removeImportPlaceholders(line);

  return !hasUnsafeLink(text) && !hasOpenDestination(text);
};

/**
 * Find the lines that no Markdown is read in for kramdown: those of an equation that starts with a
 * `$$` and goes on in the next lines, which other tools read as well, and those of a comment or raw
 * text, like `{::comment}`. An editor with math has already hidden the equations.
 * @param {string[]} lines Lines.
 * @returns {boolean[]} Whether each line is one of them.
 * @see https://kramdown.gettalong.org/syntax.html#math-blocks
 * @see https://kramdown.gettalong.org/syntax.html#extensions
 */
const findRawLines = (lines) => {
  /** @type {boolean[]} */
  const result = lines.map(() => false);
  let start = -1;
  let isExtension = false;

  lines.map(removeImportPlaceholders).forEach((line, index) => {
    if (start === -1) {
      isExtension = /^ {0,3}\{::(?:comment|nomarkdown)\b[^}/]*\}[ \t]*$/.test(line);

      if (isExtension || /^ {0,3}\$\$(?!.*\$\$)/.test(line)) {
        start = index;
      }
    } else if (!isExtension && !line.trim()) {
      start = -1;
    } else if ((isExtension ? /^ {0,3}\{:\/\w*\}[ \t]*$/ : /\$\$[ \t]*$/).test(line)) {
      // A link that runs a script isn’t kept
      if (!hasUnsafeLink(lines.slice(start, index + 1).join('\n'))) {
        result.fill(true, start, index + 1);
      }

      start = -1;
    }
  });

  return result;
};

/**
 * Regular expression to match the start of HTML that isn’t complete, once any inline HTML is gone.
 */
const HTML_START_REGEX = /<[a-z!?/]/i;

/**
 * Check if a line has HTML that goes on in the next line. HTML that’s never closed is looked for
 * first, as the regular expression would search the rest of the line for the end of each.
 * @param {string} line Line.
 * @returns {boolean} Result.
 */
const hasUnclosedHtml = (line) =>
  [
    ['<!--', '-->'],
    ['<?', '?>'],
    ['<![CDATA[', ']]>'],
    ['<', '>'],
  ].some(([start, end]) => line.lastIndexOf(start) > line.lastIndexOf(end)) ||
  HTML_START_REGEX.test(line.replace(GLOBAL_INLINE_HTML_REGEX, ''));

/**
 * Regular expression to match the label of a footnote or the marker of a definition, and those of
 * the list items in it.
 */
const NOTE_START_REGEX = new RegExp(
  `^ {0,3}(?::[ \\t]|${FOOTNOTE_LABEL})[ \\t]*(?:${LIST_MARKER}[ \\t]+)*(?=<)`,
);

/**
 * Regular expression to match the label of a footnote at the start of a line.
 */
const FOOTNOTE_START_REGEX = new RegExp(`^ {0,3}${FOOTNOTE_LABEL}[ \\t]*`);
/**
 * Regular expression to match the marker of a list item, or those of a blockquote, which aren’t in
 * the text in the editor.
 */
const OUTER_MARKER_REGEX = new RegExp(`^(?:(?:[ \\t]*>)+ ?|[ \\t]*${LIST_MARKER}[ \\t]+)?`);

/**
 * Find the lines that are in an HTML block below the first line of a footnote, which are indented
 * by four columns.
 * @param {string[]} lines Lines.
 * @returns {Set<number>} Indexes of the lines.
 */
const findFootnoteHtmlLines = (lines) => {
  /** @type {Set<number>} */
  const result = new Set();

  lines.forEach((line, start) => {
    if (!FOOTNOTE_START_REGEX.test(line)) {
      return;
    }

    const content = [line.replace(FOOTNOTE_START_REGEX, '')];

    for (let index = start + 1; index < lines.length; index += 1) {
      const match = lines[index].match(/^(?: {4}| {0,3}\t|[ \t]*$)/);

      if (!match) {
        break;
      }

      content.push(lines[index].slice(match[0].length));
    }

    findHtmlLines(content).forEach(({ isInBlock, isCertain }, index) => {
      if (index && isInBlock && isCertain) {
        result.add(start + index);
      }
    });
  });

  return result;
};

/**
 * Find the lines of the HTML blocks in a blockquote, a list item or a footnote that have HTML going
 * on in the next line, like an unclosed comment. It would be escaped as text otherwise, so what’s
 * in it, like a script, would be live.
 * @param {string[]} lines Lines of a Markdown string, whose code blocks are looked at as well.
 * @returns {boolean[]} Whether each line is one.
 */
const findUnclosedHtmlLines = (lines) => {
  if (!lines.some((line) => HTML_START_REGEX.test(line))) {
    return [];
  }

  const footnoteHtmlLines = findFootnoteHtmlLines(lines);

  return findHtmlLines(lines).map(({ isInBlock, isCertain }, index) => {
    const line = lines[index];
    const [label] = line.match(NOTE_START_REGEX) ?? [];

    return (
      ((isInBlock && isCertain) ||
        footnoteHtmlLines.has(index) ||
        (!!label && createHtmlBlockReader().isInBlock(line.slice(label.length)))) &&
      hasUnclosedHtml(line)
    );
  });
};

/**
 * Mark the lines of the HTML blocks in a part of a Markdown string with a placeholder at the start,
 * so they’re imported as raw HTML, without the Markdown syntax being read; see `RAW_HTML`. So are
 * the link reference definitions, which an escape or a decoded character would change, the lines
 * found with {@link findRawLines}, and the abbreviation definitions, whose `*` would otherwise be
 * escaped, or taken for italics. Their tabs, and those in the inline HTML of the other lines, are
 * replaced with a placeholder, as Lexical would otherwise split the raw HTML into separate nodes
 * around a tab node.
 * @param {string} part Part of a Markdown string outside fenced code blocks.
 * @returns {string} Processed part.
 * @see https://spec.commonmark.org/0.31.2/#html-blocks
 * @see https://github.com/sveltia/sveltia-cms/issues/1106
 */
const markHtml = (part) => {
  const lines = part.split('\n');

  const htmlBlockLines = findHtmlBlockLines(
    lines.map((line) => line.replaceAll(CODE_TAG_PLACEHOLDER, '')),
  );

  const definitionLines = findLinkDefinitionLines(lines);
  const rawLines = findRawLines(lines);

  return lines
    .map((line, index) => {
      const isRawLine = htmlBlockLines[index] || definitionLines[index] || rawLines[index];

      if (isRawLine || isSafeAbbreviationDefinition(line)) {
        const rawLine = line.replaceAll('\t', CODE_TAB_PLACEHOLDER);

        return isRawLine
          ? // Syntax at the start of the line is imported on its own
            `${HTML_BLOCK_PLACEHOLDER}${rawLine.replace(
              SYNTAX_AT_START_REGEX,
              `$&${HTML_BLOCK_PLACEHOLDER}`,
            )}`
          : // The syntax in it is imported as such, so it’s still syntax once the text is edited
            `${ABBREVIATION_PLACEHOLDER}${rawLine.replace(
              SYNTAX_BEFORE_TEXT_REGEX,
              `$&${ABBREVIATION_PLACEHOLDER}`,
            )}`;
      }

      return line.includes('\t')
        ? line.replace(GLOBAL_INLINE_HTML_REGEX, (tag) =>
            tag.replaceAll('\t', CODE_TAB_PLACEHOLDER),
          )
        : line;
    })
    .join('\n');
};

/**
 * Mark the lines of all HTML blocks; see {@link markHtml} and {@link findUnclosedHtmlLines}.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 */
const markHtmlLines = (value) => {
  const markedValue = mapOutsideCodeBlocks(value, markHtml);
  const lines = splitLines(value);
  const unclosedHtmlLines = findUnclosedHtmlLines(lines);

  if (!unclosedHtmlLines.includes(true)) {
    return markedValue;
  }

  getCodeBlocks(lines).forEach(({ start, end }) => {
    unclosedHtmlLines.fill(false, start, end + 1);
  });

  return markedValue
    .split('\n')
    .map((line, index) => {
      if (!unclosedHtmlLines[index] || line.includes(HTML_BLOCK_PLACEHOLDER)) {
        return line;
      }

      const [marker] = /** @type {RegExpMatchArray} */ (line.match(OUTER_MARKER_REGEX));
      const html = line.slice(marker.length).replaceAll('\t', CODE_TAB_PLACEHOLDER);

      return `${marker}${HTML_BLOCK_PLACEHOLDER}${html}`;
    })
    .join('\n');
};

/**
 * Mark the lines made of an attribute list of kramdown, like `{: .class}`, that have a line right
 * before or after them. The list applies to the block there, so the editor, where it’s a paragraph
 * of its own, must not put a blank line in between.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 * @see https://kramdown.gettalong.org/syntax.html#block-ials
 */
export const markAttributeListLines = (value) => {
  if (!/^ {0,3}\{:/m.test(value)) {
    return value;
  }

  const lines = value.split('\n');

  const codeLines = new Set(
    findCodeBlocks(lines).flatMap(({ start, end }) =>
      Array.from({ length: end - start + 1 }, (_, offset) => start + offset),
    ),
  );

  return lines
    .map((line, index) =>
      codeLines.has(index) || !ATTRIBUTE_LIST_LINE_REGEX.test(line)
        ? line
        : [
            lines[index - 1]?.trim() ? ATTACHED_BEFORE_PLACEHOLDER : '',
            line,
            lines[index + 1]?.trim() ? ATTACHED_AFTER_PLACEHOLDER : '',
          ].join(''),
    )
    .join('\n');
};

/**
 * Regular expression to match a line that Lexical takes for an ordered list item, but can’t
 * interrupt a paragraph in CommonMark, as the number isn’t 1.
 */
const NUMBERED_LINE_REGEX = /^ {0,3}(?!0*1[.)])\d{1,9}[.)][ \t]/;
/**
 * Regular expression to match a line that Lexical takes for a list item, but has too much
 * indentation to interrupt a paragraph.
 */
const INDENTED_ITEM_REGEX = new RegExp(`^(?: {4}|\\t)[ \\t]*${LIST_MARKER}[ \\t]`);
/**
 * Regular expression to match a line of nothing but whitespace that Markdown reads as text, like a
 * full-width space.
 */
const SPACE_LINE_REGEX = /^(?=.*[^ \t])\s+$/;

/**
 * Mark the lines of paragraphs that Lexical would take for a list item, like one that starts with a
 * year at the end of a sentence: `1945. `. A paragraph in a list is left alone, as the line can be
 * the next item there. So is a line of other whitespace, which Lexical would take for a blank one.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 * @see https://spec.commonmark.org/0.31.2/#list-items
 */
export const markParagraphLines = (value) => {
  if (!/^[ \t]*(?:\d{1,9}[.)]|[-*+])[ \t]|^(?=.*[^ \t\n])[^\S\n]+$/m.test(value)) {
    return value;
  }

  return mapOutsideCodeBlocks(value, (part) => {
    const lines = part.split('\n');
    let isInParagraph = false;

    return lines
      .map((line, index) => {
        if (
          SPACE_LINE_REGEX.test(line) ||
          (isInParagraph && (NUMBERED_LINE_REGEX.test(line) || INDENTED_ITEM_REGEX.test(line)))
        ) {
          return `${PARAGRAPH_LINE_PLACEHOLDER}${line}`;
        }

        // A line with that much indentation goes on in the paragraph, whatever it starts with
        isInParagraph =
          (isInParagraph && /^(?: {4}| *\t)[ \t]*\S/.test(line)) ||
          (isParagraphLine(line) &&
            (isInParagraph ||
              (/^\S/.test(line) &&
                (!index || endsParagraph(lines[index - 1])) &&
                !line.startsWith('|'))));

        return line;
      })
      .join('\n');
  });
};

/**
 * Regular expression to match what comes before the content of a line in a blockquote or a list:
 * the blockquote markers, the list marker and the whitespace around them.
 */
const CONTAINER_PREFIX_REGEX = new RegExp(`^(?:[ \\t]*>)*[ \\t]*(?:${LIST_MARKER}[ \\t]+)?`);
/**
 * Regular expression to match the delimiter row of a table, without what comes before it.
 */
const DELIMITER_ROW_LINE_REGEX = new RegExp(`^${DELIMITER_ROW}`);
/**
 * Regular expression to match an escaped pipe.
 */
const ESCAPED_PIPE_REGEX = new RegExp(String.raw`(?=\\\|)${UNESCAPED_LOOKBEHIND}\\\|`, 'g');

/**
 * Put a placeholder before each escaped pipe of the tables that are imported as text, like those in
 * a blockquote or a list item, or without a pipe at both ends. Lexical would otherwise remove the
 * backslash, and the pipe would split the cell the next time the Markdown is read. A row the editor
 * imports as a table is left alone, as the table has its own escapes.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 * @see https://github.github.com/gfm/#tables-extension-
 */
const markTextTablePipes = (value) => {
  if (!value.includes('\\|')) {
    return value;
  }

  return mapOutsideCodeBlocks(value, (part) => {
    const lines = part.split('\n');
    const contents = lines.map((line) => line.replace(CONTAINER_PREFIX_REGEX, ''));
    /** @type {boolean[]} */
    const tableLines = [];

    contents.forEach((content, index) => {
      if (index && contents[index - 1].trim() && DELIMITER_ROW_LINE_REGEX.test(content)) {
        tableLines[index - 1] = true;
        tableLines[index] = true;
      } else if (tableLines[index - 1] && content.trim()) {
        tableLines[index] = true;
      }
    });

    return lines
      .map((line, index) =>
        !tableLines[index] || TABLE_ROW_REGEX.test(line)
          ? line
          : mapCodeSpans(line, {
              /**
               * Mark the escaped pipes, which are literal in a code span.
               * @param {string} text Text outside code spans.
               * @returns {string} Processed text.
               */
              outside: (text) => text.replace(ESCAPED_PIPE_REGEX, `${TEXT_ESCAPE_PLACEHOLDER}$&`),
            }),
      )
      .join('\n');
  });
};

/**
 * Regular expression to match an escaped `!` with the start of a link after it.
 */
const ESCAPED_BANG_REGEX = new RegExp(String.raw`(?=\\!\[)${UNESCAPED_LOOKBEHIND}\\!(?=\[)`, 'g');

/**
 * Put a placeholder before each escaped `!` that has a link after it, so the `!` is escaped again
 * when it’s exported; see `isEscapedBang()`.
 * @param {string} line Line.
 * @returns {string} Processed line.
 */
const markEscapedBangs = (line) =>
  !line.includes('\\![')
    ? line
    : mapCodeSpans(line, {
        /**
         * Mark the escaped `!`, which is literal in a code span.
         * @param {string} text Text outside code spans.
         * @returns {string} Processed text.
         */
        outside: (text) => text.replace(ESCAPED_BANG_REGEX, `${ESCAPED_BANG_PLACEHOLDER}$&`),
      });

/**
 * Regular expression to match the start of an ATX heading, which can be in a blockquote or a list
 * item.
 */
const HEADING_START_REGEX = new RegExp(
  `^(?:[ \\t]*>)*[ \\t]*(?:${LIST_MARKER}[ \\t]+)?#{1,6}[ \\t]`,
);

/**
 * Regular expression to match an escaped `#` at the end of a line.
 */
const TRAILING_ESCAPED_HASH_REGEX = new RegExp(
  String.raw`(?=\\#)${UNESCAPED_LOOKBEHIND}\\#(?=[ \t]*$)`,
);

/**
 * Put a placeholder before the closing sequence of an ATX heading. The sequence is found from the
 * end of the line rather than matched with a regular expression, which would take quadratic time on
 * a long run of whitespace. A heading in a blockquote or a list item is imported as text, so the
 * escape of a `#` at its end is marked as well, without which it would become a closing sequence.
 * @param {string} line Line.
 * @returns {string} Processed line.
 * @see https://spec.commonmark.org/0.31.2/#atx-headings
 */
const markClosingSequence = (line) => {
  const [prefix] = HEADING_START_REGEX.exec(line) ?? [];

  if (!prefix) {
    return line;
  }

  if (!/^ {0,3}#/.test(prefix) && TRAILING_ESCAPED_HASH_REGEX.test(line)) {
    return line.replace(TRAILING_ESCAPED_HASH_REGEX, `${TEXT_ESCAPE_PLACEHOLDER}$&`);
  }

  let start = line.trimEnd().length;

  while (line[start - 1] === '#') {
    start -= 1;
  }

  return start < line.trimEnd().length && /[ \t]/.test(line[start - 1])
    ? `${line.slice(0, start)}${CLOSING_SEQUENCE_PLACEHOLDER}${line.slice(start)}`
    : line;
};

/**
 * Add placeholders to a Markdown string, so Lexical reads it as CommonMark does; see
 * `markLineEndBackslashes()` and `markCodeSpanWhitespace()`.
 * Lines in fenced code blocks are left untouched. The placeholders are removed from the imported
 * text with `removeImportPlaceholders()`.
 * @param {string} source Markdown string to process.
 * @returns {string} Processed Markdown string.
 */
export const addImportPlaceholders = (source) => {
  const value = markAttributeListLines(markParagraphLines(markTextTablePipes(source)));

  return mapLinesOutsideCodeBlocks(
    /<|\]:|^ {0,3}(?:\$\$|\{::)/m.test(value) ? markHtmlLines(value) : value,
    (line) =>
      [
        markLineEndBackslashes,
        markCodeSpanWhitespace,
        markPunctuationPairs,
        markClosingSequence,
        markEscapedBangs,
      ].reduce((result, mark) => mark(result), line),
  );
};
