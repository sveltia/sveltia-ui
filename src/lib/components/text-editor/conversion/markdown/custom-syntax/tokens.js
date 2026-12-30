/**
 * Finding the syntax of a template language, like MDX, in Markdown.
 */

import { getLinkSyntax } from '../../../syntaxes/link-syntax.js';
import { findCodeBlocks, getCodeBlocks, splitLines } from '../code-blocks.js';
import { FOOTNOTE_COLUMN, getColumn, getIndent } from '../columns.js';
import {
  ATX_HEADING_MARKER,
  AUTOLINK_REGEX,
  FOOTNOTE_FENCE_REGEX,
  getBlockquoteLevel,
  LIST_MARKER,
  MARKER_END,
  matchAt,
  matchCodeSpan,
  OPENING_FENCE,
  THEMATIC_BREAK,
} from '../syntax.js';

/**
 * @import { BuiltinSyntax } from '../../../syntaxes/types.js';
 * @import { TextEditorSyntax, TextEditorSyntaxToken } from '#lib/typedefs.js';
 * @import { TextEditorSyntaxTokens } from '#lib/typedefs.js';
 */

/**
 * Regular expression to match the destination of a link, including the bracket before it.
 * @see https://spec.commonmark.org/0.31.2/#link-destination
 */
export const LINK_DESTINATION_REGEX =
  /\]\([ \t]*(?:<(?:[^<>\\\n]|\\.)*>(?=[ \t)])|(?:[^\s()<\\]|\\.|\([^\s()]*\))+)/y;

/**
 * Regular expression to match the start of the destination of a link, including the bracket before
 * it, capturing the `<` that starts a destination in angle brackets.
 */
const LINK_DESTINATION_START_REGEX = /\]\([ \t]*(<)?/y;
/**
 * Regular expression to match a link reference definition, which runs to the end of the line.
 * @see https://spec.commonmark.org/0.31.2/#link-reference-definitions
 */
const LINK_DEFINITION_REGEX = / {0,3}\[(?!\^)(?:[^\\[\]\n]|\\.)+\]:.*/y;

/**
 * Regular expression to match a line after which a new block starts: a blank line, an ATX heading
 * or a thematic break.
 */
const BLOCK_LINE_REGEX = new RegExp(
  `^(?:[ \\t]*$| {0,3}(?:${ATX_HEADING_MARKER}${MARKER_END}|${THEMATIC_BREAK}))`,
);

/**
 * Regular expression to match the opening fence of a code block in a blockquote, capturing the
 * blockquote markers and the fence.
 */
const QUOTED_FENCE_REGEX = new RegExp(
  `^((?:[ \\t]*>)+)[ \\t]*(?:${LIST_MARKER}[ \\t]+)*(${OPENING_FENCE})`,
);

/**
 * Get the blockquote nesting level of the text after the given start of a line.
 * @param {string} lineStart Start of a line.
 * @returns {number} Number of the markers at the start.
 */
const getQuoteDepth = (lineStart) =>
  getBlockquoteLevel(/** @type {RegExpMatchArray} */ (lineStart.match(/^(?:[ \t]*>)*/))[0]);

/**
 * Get a regular expression to match the markers of as many nested quotes at the start of a line.
 * @param {number} depth Nesting level.
 * @returns {RegExp} Regular expression.
 */
const getQuoteMarkersRegex = (depth) => new RegExp(`^(?:[ \\t]*>){${depth}}`);
/**
 * Sticky version of `AUTOLINK_REGEX`.
 */
const STICKY_AUTOLINK_REGEX = new RegExp(AUTOLINK_REGEX, 'y');

/**
 * Read the token of the given syntax at the given index, unless its brackets are nested too deeply,
 * which fills up the call stack. Such a token can’t be read either.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {string} text Text.
 * @param {number} start Index.
 * @param {boolean} isBlockStart Whether the index is the start of a block at the top level, where
 * a statement is read.
 * @returns {TextEditorSyntaxToken | null | undefined} Token, `null` if there is none, or
 * `undefined` if there is one that can’t be read.
 */
export const tryReadToken = (syntax, text, start, isBlockStart) => {
  try {
    const token = syntax.readToken(text, start, { isBlockStart });

    // A token that isn’t at the index or doesn’t go past it would hang or garble the editor
    return !token || (token.start === start && token.end > start && token.end <= text.length)
      ? token
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Create a function to read the token at the given index in a blockquote, where the marker of
 * each line isn’t part of the token. The markers are replaced with spaces, or a `>` would end a
 * tag. That’s done once for all the tokens in the blockquote, which can be long.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {string[]} lines Lines of the Markdown.
 * @param {number[]} lineStarts Index of the start of each line.
 * @returns {(index: number, lineIndex: number, depth: number) => ReturnType<typeof tryReadToken>}
 * Function that takes the index of the token, the index of the line it starts on and the nesting
 * level of the blockquote.
 */
const createQuotedTokenReader = (syntax, lines, lineStarts) => {
  let currentDepth = 0;
  let firstLineIndex = 0;
  /** Index of the line after the blockquote. */
  let endLineIndex = 0;
  let text = '';

  return (index, lineIndex, depth) => {
    if (depth !== currentDepth || lineIndex >= endLineIndex) {
      const markersRegex = getQuoteMarkersRegex(depth);
      const quotedLines = [];

      currentDepth = depth;
      firstLineIndex = lineIndex;
      endLineIndex = lineIndex;

      // The line the token starts on can be the end of another one, without any marker
      while (endLineIndex === lineIndex || markersRegex.test(lines[endLineIndex] ?? '')) {
        quotedLines.push(
          lines[endLineIndex].replace(markersRegex, (markers) => ' '.repeat(markers.length)),
        );
        endLineIndex += 1;
      }

      text = quotedLines.join('\n');
    }

    const offset = lineStarts[firstLineIndex];
    const token = tryReadToken(syntax, text, index - offset, false);

    return token && { ...token, start: index, end: token.end + offset };
  };
};

/**
 * Find the fenced code blocks in quotes, which `getCodeBlocks()` leaves out, as the editor
 * imports them as text. Each runs to the closing fence or the end of the blockquote.
 * @param {string[]} lines Lines of the Markdown.
 * @returns {{ start: number, end: number }[]} Indexes of the first and the last line of each block.
 */
export const findQuotedCodeBlocks = (lines) => {
  /** @type {{ start: number, end: number }[]} */
  const blocks = [];
  /** @type {{ markersRegex: RegExp, closingFenceRegex: RegExp } | undefined} */
  let openBlock;

  lines.forEach((line, index) => {
    if (openBlock?.markersRegex.test(line)) {
      const { markersRegex, closingFenceRegex } = openBlock;

      /** @type {{ end: number }} */ (blocks.at(-1)).end = index;

      if (closingFenceRegex.test(line.replace(markersRegex, ''))) {
        openBlock = undefined;
      }

      return;
    }

    const [, markers, fence] = line.match(QUOTED_FENCE_REGEX) ?? [];

    openBlock = fence
      ? {
          markersRegex: getQuoteMarkersRegex(getQuoteDepth(markers)),
          closingFenceRegex: new RegExp(`^[ \\t]*${fence[0]}{${fence.length},}[ \\t]*$`),
        }
      : undefined;

    if (openBlock) {
      blocks.push({ start: index, end: index });
    }
  });

  return blocks;
};

/**
 * Create a function to get the start of the line each piece of syntax is on, up to the first piece
 * on it, like `> - `. If a piece over lines ends on the line, it’s the start of the line that piece
 * starts on instead, as the start of the line itself is part of the piece, like a `>` that ends a
 * tag.
 * @param {string} markdown Markdown.
 * @returns {(index: number, previousEnd: number) => string} Function to be called for each piece in
 * the order they appear, with its index and the end of the piece before it, or `0`.
 */
export const createLinePrefixReader = (markdown) => {
  let prefix = '';
  let lineEnd = -1;

  return (index, previousEnd) => {
    if (index > lineEnd) {
      const lineStart = markdown.lastIndexOf('\n', index - 1) + 1;

      if (previousEnd <= lineStart) {
        prefix = markdown.slice(lineStart, index);
      }

      lineEnd = markdown.indexOf('\n', index);

      if (lineEnd === -1) {
        lineEnd = markdown.length;
      }
    }

    return prefix;
  };
};

/**
 * Find the end of the Markdown syntax at the given index whose content isn’t read as syntax: an
 * escaped character, a code span, an autolink, the destination of a link or a link reference
 * definition.
 * @param {string} text Text.
 * @param {number} index Index.
 * @param {boolean} isLineStart Whether the index is the start of a line.
 * @param {boolean} skipsDestinations Whether to skip the destination of a link, which the syntax
 * doesn’t read tokens in.
 * @param {boolean} keepsLines Whether to read the tokens in the destination of a link over lines,
 * which is imported as text, so they would be escaped.
 * @returns {number} End index, or the same index if there is no such syntax.
 */
const skipMarkdownSyntax = (text, index, isLineStart, skipsDestinations, keepsLines) => {
  const char = text[index];

  if (char === '\\') {
    return index + 2;
  }

  if (char === '`') {
    const { runLength, span } = matchCodeSpan(text, index);

    return index + (span?.length ?? runLength);
  }

  const destination =
    char === ']' && skipsDestinations ? matchAt(LINK_DESTINATION_REGEX, text, index) : null;

  if (destination && keepsLines && /^[ \t]*\n/.test(text.slice(index + destination[0].length))) {
    return index;
  }

  const syntax =
    (char === '<' && matchAt(STICKY_AUTOLINK_REGEX, text, index)) ||
    destination ||
    (isLineStart && matchAt(LINK_DEFINITION_REGEX, text, index));

  return index + (syntax ? syntax[0].length : 0);
};

/**
 * How many parentheses can be nested in the destination of a link, like in the reference parser of
 * CommonMark. Without a limit, a run of `](` that is never closed would take quadratic time.
 */
const MAX_DESTINATION_DEPTH = 32;

/**
 * Find the end of the destination of a link that starts at the given index, and read the tokens in
 * it, like `{{< ref "a.md" >}}` in `[a]({{< ref "a.md" >}})`. A token can have whitespace or
 * brackets that a destination can’t, which don’t end it. The title and the closing bracket after
 * the destination are not part of the result.
 * @param {string} text Text.
 * @param {number} index Index of the bracket before the destination.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {(index: number) => ReturnType<typeof tryReadToken>} readTokenAt Function to read the
 * token at the given index, which is one of the syntax’s start characters.
 * @returns {{ end: number, tokens: TextEditorSyntaxToken[] } | null | undefined} Result, `null` if
 * there is no destination, or `undefined` if there is a token that can’t be read.
 * @see https://spec.commonmark.org/0.31.2/#link-destination
 */
const readLinkDestination = (text, index, syntax, readTokenAt) => {
  const [opening, angle] = matchAt(LINK_DESTINATION_START_REGEX, text, index) ?? [];

  if (!opening) {
    return null;
  }

  /** @type {TextEditorSyntaxToken[]} */
  const tokens = [];
  const start = index + opening.length;
  const linkCharacters = getLinkSyntax(syntax)?.startCharacters ?? '';
  let position = start;
  // Depth of the parentheses in a destination without angle brackets
  let depth = 0;

  while (position < text.length) {
    const char = text[position];

    if (char === '\\') {
      position += 2;
    } else {
      const token = linkCharacters.includes(char) ? readTokenAt(position) : null;

      if (token === undefined) {
        return undefined;
      }

      if (token) {
        tokens.push(token);
        position = token.end;
      } else if (angle ? char === '>' : /\s/.test(char) || (char === ')' && !depth)) {
        break;
      } else if ((char === '<' && (angle || position === start)) || (angle && char === '\n')) {
        return null;
      } else {
        depth += { '(': 1, ')': -1 }[char] ?? 0;
        position += 1;

        if (depth > MAX_DESTINATION_DEPTH) {
          return null;
        }
      }
    }
  }

  // A destination in angle brackets is followed by whitespace or the end of the link
  if (angle ? !/^>[ \t)]/.test(text.slice(position, position + 2)) : depth) {
    return null;
  }

  return { end: Math.min(position + (angle ? 1 : 0), text.length), tokens };
};

/**
 * Find the tokens in the given URL of a link, which are kept as written; see
 * `TextEditorSyntax.readsLinkDestinations`.
 * @param {string} url URL, which is the destination of a link as written in the Markdown, between
 * angle brackets if it has them.
 * @param {TextEditorSyntax} syntax Syntax.
 * @returns {TextEditorSyntaxToken[]} Tokens, which are none if the syntax doesn’t read the
 * destination of a link, or the URL isn’t one that can be written as it is.
 */
export const findDestinationTokens = (url, syntax) => {
  if (!syntax.readsLinkDestinations) {
    return [];
  }

  const text = `](${url})`;

  const result = readLinkDestination(text, 0, syntax, (position) =>
    tryReadToken(syntax, text, position, false),
  );

  return result?.end === text.length - 1 ? result.tokens : [];
};

/**
 * Replace the tokens in the given URL of a link, which are kept as written, with a letter, so what
 * is left can be checked as a URL, like its scheme.
 * @param {string} url URL.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {string} [replacement] What to put in place of each token.
 * @returns {string} URL without the tokens, or the same URL if it has none.
 */
export const replaceDestinationTokens = (url, syntax, replacement = 'x') =>
  findDestinationTokens(url, syntax).reduceRight(
    // The tokens are found in the text with the bracket and the parenthesis before the URL
    (result, { start, end }) =>
      `${result.slice(0, start - 2)}${replacement}${result.slice(end - 2)}`,
    url,
  );

/**
 * Get the index of the first character of each line.
 * @param {string[]} lines Lines.
 * @returns {number[]} Indexes.
 */
export const getLineStarts = (lines) => {
  let offset = 0;

  return lines.map((line) => {
    const start = offset;

    offset += line.length + 1;

    return start;
  });
};

/**
 * Find the last line of the code block that starts on the line of the label of a footnote. It runs
 * to the closing fence or the end of the footnote, the list item or the blockquote it’s in, whose
 * other lines are indented, and have the markers of the blockquote.
 * @param {string[]} lines Lines of the Markdown.
 * @param {number} start Index of the line with the label.
 * @returns {number | undefined} Index, or `undefined` if there’s no such block at the line.
 */
const findFootnoteCodeEnd = (lines, start) => {
  const [source = '', markers = '', fence] = lines[start].match(FOOTNOTE_FENCE_REGEX) ?? [];

  if (!fence) {
    return undefined;
  }

  const quoteDepth = getBlockquoteLevel(markers);
  const label = source.slice(0, -(markers.length + fence.length));

  // Column the content of the footnote or the list item starts at. A tab depends on where it is in
  // the line. The indentation within a blockquote doesn’t matter
  const column =
    FOOTNOTE_COLUMN + getColumn(`${label}${markers.replace(/>.*/, '')}`) - getColumn(label);

  const closingFenceRegex = new RegExp(
    `^(?:[ \\t]*>){${quoteDepth}}[ \\t]*${fence[0]}{${fence.length},}[ \\t]*$`,
  );

  let end = start;

  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];

    if (line.trim()) {
      if (getIndent(line) < column || getQuoteDepth(line) < quoteDepth) {
        break;
      }

      // Blank lines at the end aren’t part of the block
      end = index;

      if (closingFenceRegex.test(line)) {
        break;
      }
    } else if (quoteDepth) {
      break;
    }
  }

  return end;
};

/**
 * Find the footnotes that start with a fenced code block on the line of the label, which
 * `getCodeBlocks()` leaves out, as the editor imports them as text. What looks like one in another
 * code block is only code.
 * @param {string[]} lines Lines of the Markdown.
 * @returns {{ start: number, end: number }[]} Indexes of the first and the last line of each block.
 */
export const findFootnoteCodeBlocks = (lines) => {
  /** @type {{ start: number, end: number }[]} */
  const blocks = [];

  if (lines.some((line) => FOOTNOTE_FENCE_REGEX.test(line))) {
    findCodeBlocks(lines, (start) => {
      const end = findFootnoteCodeEnd(lines, start);

      if (end !== undefined) {
        blocks.push({ start, end });
      }

      return end;
    });
  }

  return blocks;
};

/**
 * Replace the lines of the code blocks found with {@link findFootnoteCodeBlocks} with text that has
 * the same indentation, so a fence in the code, or the closing one, isn’t taken for another block.
 * @param {string[]} lines Lines of the Markdown.
 * @param {{ start: number, end: number }[]} blocks Code blocks.
 * @returns {string[]} Lines, which are the same array if there are no blocks.
 */
export const hideFootnoteCode = (lines, blocks) => {
  if (!blocks.length) {
    return lines;
  }

  const result = [...lines];

  blocks.forEach(({ start, end }) => {
    for (let index = start; index <= end; index += 1) {
      result[index] = lines[index].replace(/[^ \t].*/, 'a');
    }
  });

  return result;
};

/**
 * Find the syntax of a template language in the given Markdown: statements, expressions, comments
 * and tags as the syntax reads them, but not the Markdown between an opening and a closing tag.
 * Code is left out. For MDX, that’s `import` and `export` statements, expressions, comments, HTML
 * comments, which some frameworks, like Docusaurus, support although MDX itself doesn’t, and JSX
 * tags.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax} syntax Syntax.
 * @returns {TextEditorSyntaxTokens} Tokens. The search stops at the first syntax that can’t be
 * read.
 * @see https://mdxjs.com/docs/what-is-mdx/
 */
export const findSyntaxTokens = (markdown, syntax) => {
  const lines = splitLines(markdown);
  const lineStarts = getLineStarts(lines);
  const footnoteCodeBlocks = findFootnoteCodeBlocks(lines);
  const otherLines = hideFootnoteCode(lines, footnoteCodeBlocks);

  // Indexes of the start of the first line and the end of the last line of each code block
  const codeBlocks = [
    ...getCodeBlocks(otherLines),
    ...findQuotedCodeBlocks(otherLines),
    ...footnoteCodeBlocks,
  ]
    .sort((a, b) => a.start - b.start)
    .map(({ start, end }) => ({
      start: lineStarts[start],
      end: lineStarts[end] + lines[end].length,
    }));

  /** @type {TextEditorSyntaxToken[]} */
  const tokens = [];
  let index = 0;
  let codeBlockIndex = 0;
  const getLinePrefix = createLinePrefixReader(markdown);
  const readQuotedToken = createQuotedTokenReader(syntax, lines, lineStarts);
  /** End index of the last piece of syntax that takes whole lines. */
  let blockEnd = -1;

  /**
   * Check if a block can start at the current index, which is the start of a line: the previous
   * line is blank or takes the whole block. An `import` elsewhere is part of a paragraph.
   * @param {string | undefined} previousLine Previous line.
   * @returns {boolean} Result.
   */
  const isAtBlockStart = (previousLine) =>
    previousLine === undefined || blockEnd === index - 1 || BLOCK_LINE_REGEX.test(previousLine);

  let lineIndex = 0;

  /**
   * Read the token at the given index on the line the loop is at, in a blockquote if it’s in one.
   * @param {number} position Index.
   * @param {boolean} isLineStart Whether the index is the start of a line.
   * @returns {ReturnType<typeof tryReadToken>} Token, `null` if there is none, or `undefined` if
   * there is one that can’t be read.
   */
  const readTokenAt = (position, isLineStart) => {
    // The line the index is on
    const currentLineIndex = isLineStart ? lineIndex : lineIndex - 1;

    // Anything else at the start of a line is in no blockquote, or is its marker
    const quoteDepth = syntax.startCharacters.includes(markdown[position])
      ? getQuoteDepth(getLinePrefix(position, tokens.at(-1)?.end ?? 0))
      : 0;

    return quoteDepth
      ? readQuotedToken(position, currentLineIndex, quoteDepth)
      : tryReadToken(
          syntax,
          markdown,
          position,
          isLineStart && isAtBlockStart(lines[lineIndex - 1]),
        );
  };

  // The characters that can start something to skip or read, built once for the whole text
  const scanCharacters = `\\\`<]${syntax.startCharacters}`;

  while (index < markdown.length) {
    // A code block the last token runs over isn’t one
    while (codeBlocks[codeBlockIndex]?.start < index) {
      codeBlockIndex += 1;
    }

    while (lineStarts[lineIndex] < index) {
      lineIndex += 1;
    }

    const isLineStart = lineStarts[lineIndex] === index;

    if (codeBlocks[codeBlockIndex]?.start === index) {
      index = codeBlocks[codeBlockIndex].end;
      blockEnd = index;
      codeBlockIndex += 1;
    } else if (
      markdown[index] === '\\' &&
      /** @type {BuiltinSyntax} */ (syntax).keptEscapes?.includes(markdown[index + 1] || ' ')
    ) {
      // An escape to be kept as written; see `EscapedCharNode`
      tokens.push({ type: 'expression', start: index, end: index + 2 });
      index += 2;
    } else if (isLineStart || scanCharacters.includes(markdown[index])) {
      const destination =
        syntax.readsLinkDestinations && markdown[index] === ']'
          ? readLinkDestination(markdown, index, syntax, (position) => readTokenAt(position, false))
          : null;

      if (destination === undefined) {
        return { tokens, errorIndex: index };
      }

      const end =
        destination?.end ??
        skipMarkdownSyntax(
          markdown,
          index,
          isLineStart,
          !syntax.readsLinkDestinations,
          !(/** @type {BuiltinSyntax} */ (syntax).hasInertLinks),
        );

      if (end > index) {
        tokens.push(...(destination?.tokens ?? []));
        index = end;
      } else {
        const token = readTokenAt(index, isLineStart);

        if (token === undefined) {
          return { tokens, errorIndex: index };
        }

        if (token) {
          tokens.push(token);
          blockEnd = isLineStart ? token.end : blockEnd;
        }

        index = token?.end ?? index + 1;
      }
    } else {
      index += 1;
    }
  }

  return { tokens };
};
