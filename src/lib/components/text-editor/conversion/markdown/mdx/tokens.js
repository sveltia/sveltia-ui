/**
 * Finding the MDX syntax in Markdown.
 */

import { getCodeBlocks, splitLines } from '../code-blocks.js';
import {
  ATX_HEADING_MARKER,
  AUTOLINK_REGEX,
  LIST_MARKER,
  MARKER_END,
  THEMATIC_BREAK,
} from '../syntax.js';
import { matchAt, readTag, skipEsm, skipGroup } from './javascript.js';

/**
 * A piece of MDX syntax.
 * @typedef {object} MdxToken
 * @property {'esm' | 'expression' | 'comment' | 'tag'} type Type: a block of `import` and `export`
 * statements, an expression like `{a * b}`, a comment like `{/* Note *\/}` or `<!-- Note -->`, or a
 * JSX tag like `<Callout type="info">`.
 * @property {number} start Start index.
 * @property {number} end End index, which is exclusive.
 * @property {string} [name] Name of a tag, which is empty for a fragment.
 * @property {'open' | 'close' | 'self-closing'} [kind] Kind of a tag.
 */

/**
 * Result of {@link findMdxTokens}.
 * @typedef {object} MdxTokens
 * @property {MdxToken[]} tokens Tokens in the order they appear, which don’t overlap.
 * @property {number} [errorIndex] Index of the syntax that can’t be read, like an expression that
 * isn’t closed, where the search has stopped. `undefined` if the whole string has been read.
 */

/**
 * Regular expression to match the start of an `import` or `export` statement. MDX takes any block
 * that starts with either word for one, but text like `import duties rise` is an error there, so
 * it’s read as text, which is then escaped; see `escapeEsmKeyword()`.
 */
const ESM_START_REGEX = new RegExp(
  [
    String.raw`import\s*(?:["'{*]|/[/*])`,
    String.raw`import\s*[\p{ID_Start}$_][\p{ID_Continue}$]*\s*(?:,|/[/*]|(?<=\s)from\s*["'])`,
    String.raw`export\s*(?:[{*]|/[/*]|(?:default|const|let|var|function|class|async)\b)`,
  ].join('|'),
  'uy',
);

/**
 * Regular expression to match the destination of a link, including the bracket before it.
 * @see https://spec.commonmark.org/0.31.2/#link-destination
 */
const LINK_DESTINATION_REGEX =
  /\]\([ \t]*(?:<(?:[^<>\\\n]|\\.)*>(?=[ \t)])|(?:[^\s()<\\]|\\.|\([^\s()]*\))+)/y;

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
  `^((?:[ \\t]*>)+)[ \\t]*(?:${LIST_MARKER}[ \\t]+)*(\`{3,}(?=[^\`]*$)|~{3,})`,
);

/**
 * Get the blockquote nesting level of the text after the given start of a line.
 * @param {string} lineStart Start of a line.
 * @returns {number} Number of the markers at the start.
 */
const getQuoteDepth = (lineStart) =>
  /** @type {RegExpMatchArray} */ (lineStart.match(/^(?:[ \t]*>)*/))[0].replace(/[^>]/g, '').length;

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
 * Read the MDX token at the given index.
 * @param {string} text Text.
 * @param {number} start Index.
 * @param {boolean} isBlockStart Whether the index is the start of a block at the top level, where
 * an `import` or `export` statement is read.
 * @returns {MdxToken | null | undefined} Token, `null` if there is none, or `undefined` if there is
 * one that can’t be read.
 */
const readToken = (text, start, isBlockStart) => {
  if (isBlockStart && matchAt(ESM_START_REGEX, text, start)) {
    const end = skipEsm(text, start);

    return end === -1 ? undefined : { type: 'esm', start, end };
  }

  if (text[start] === '{') {
    const end = skipGroup(text, start);

    if (end === -1) {
      return undefined;
    }

    const isComment = /^\{\s*\/\*(?:(?!\*\/)[^])*\*\/\s*\}$/.test(text.slice(start, end));

    return { type: isComment ? 'comment' : 'expression', start, end };
  }

  if (text.startsWith('<!--', start)) {
    const end = text.indexOf('-->', start + 4);

    return end === -1 ? undefined : { type: 'comment', start, end: end + 3 };
  }

  if (/^<(?:[\p{ID_Start}$_>]|\/\s*[\p{ID_Start}$_>])/u.test(text.slice(start, start + 20))) {
    const tag = readTag(text, start);

    return tag ? { type: 'tag', start, ...tag } : undefined;
  }

  return null;
};

/**
 * Read the MDX token at the given index, like {@link readToken}, unless its brackets are nested too
 * deeply, which fills up the call stack. Such a token can’t be read either.
 * @param {Parameters<typeof readToken>} args Arguments.
 * @returns {ReturnType<typeof readToken>} Token.
 */
const tryReadToken = (...args) => {
  try {
    return readToken(...args);
  } catch {
    return undefined;
  }
};

/**
 * Create a function to read the MDX token at the given index in a blockquote, where the marker of
 * each line isn’t part of the token. The markers are replaced with spaces, or a `>` would end a
 * tag. That’s done once for all the tokens in the blockquote, which can be long.
 * @param {string[]} lines Lines of the Markdown.
 * @param {number[]} lineStarts Index of the start of each line.
 * @returns {(index: number, lineIndex: number, depth: number) => ReturnType<typeof readToken>}
 * Function that takes the index of the token, the index of the line it starts on and the nesting
 * level of the blockquote.
 */
const createQuotedTokenReader = (lines, lineStarts) => {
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
    const token = tryReadToken(text, index - offset, false);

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
 * Find the end of the Markdown syntax at the given index whose content isn’t read as MDX: an
 * escaped character, a code span, an autolink, the destination of a link or a link reference
 * definition.
 * @param {string} text Text.
 * @param {number} index Index.
 * @param {boolean} isLineStart Whether the index is the start of a line.
 * @returns {number} End index, or the same index if there is no such syntax.
 */
const skipMarkdownSyntax = (text, index, isLineStart) => {
  const char = text[index];

  if (char === '\\') {
    return index + 2;
  }

  if (char === '`') {
    const [{ length }] = /** @type {RegExpExecArray} */ (matchAt(/`+/y, text, index));

    // A code span ends within the same paragraph
    const [codeSpan] =
      matchAt(
        new RegExp(`\`{${length}}(?:(?!\\n[ \\t]*\\n)[^])*?(?<!\`)\`{${length}}(?!\`)`, 'y'),
        text,
        index,
      ) ?? [];

    return index + (codeSpan?.length ?? length);
  }

  const syntax =
    (char === '<' && matchAt(STICKY_AUTOLINK_REGEX, text, index)) ||
    (char === ']' && matchAt(LINK_DESTINATION_REGEX, text, index)) ||
    (isLineStart && matchAt(LINK_DEFINITION_REGEX, text, index));

  return index + (syntax ? syntax[0].length : 0);
};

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
 * Find the MDX syntax in the given Markdown: ESM, expressions, comments and JSX tags, but not the
 * Markdown between an opening and a closing tag. HTML comments are included as well, because some
 * frameworks, like Docusaurus, support them although MDX itself doesn’t. Code is left out.
 * @param {string} markdown Markdown.
 * @returns {MdxTokens} Tokens. The search stops at the first syntax that can’t be read.
 * @see https://mdxjs.com/docs/what-is-mdx/
 */
export const findMdxTokens = (markdown) => {
  const lines = splitLines(markdown);
  const lineStarts = getLineStarts(lines);

  // Indexes of the start of the first line and the end of the last line of each code block
  const codeBlocks = [...getCodeBlocks(lines), ...findQuotedCodeBlocks(lines)]
    .sort((a, b) => a.start - b.start)
    .map(({ start, end }) => ({
      start: lineStarts[start],
      end: lineStarts[end] + lines[end].length,
    }));

  /** @type {MdxToken[]} */
  const tokens = [];
  let index = 0;
  let codeBlockIndex = 0;
  const getLinePrefix = createLinePrefixReader(markdown);
  const readQuotedToken = createQuotedTokenReader(lines, lineStarts);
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
    } else if (isLineStart || '\\`<{]'.includes(markdown[index])) {
      const end = skipMarkdownSyntax(markdown, index, isLineStart);

      if (end > index) {
        index = end;
      } else {
        // The line the index is on
        const currentLineIndex = isLineStart ? lineIndex : lineIndex - 1;

        // Anything else at the start of a line is in no blockquote, or is its marker
        const quoteDepth = '<{'.includes(markdown[index])
          ? getQuoteDepth(getLinePrefix(index, tokens.at(-1)?.end ?? 0))
          : 0;

        const token = quoteDepth
          ? readQuotedToken(index, currentLineIndex, quoteDepth)
          : tryReadToken(markdown, index, isLineStart && isAtBlockStart(lines[lineIndex - 1]));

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
