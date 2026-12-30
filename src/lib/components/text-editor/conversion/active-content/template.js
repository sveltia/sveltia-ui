/**
 * Finding the code of a template language, like Liquid, which can be active in Markdown as well. It
 * either belongs to a syntax the app has registered, or is Liquid, which Jekyll runs in any
 * Markdown or HTML file.
 */

import { tryReadToken } from '../markdown/custom-syntax/tokens.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { ActiveContent } from './inventory.js';
 */

/**
 * Position of a piece of code.
 * @typedef {{ start: number, end: number }} Range
 */

/**
 * Regular expression to match a Liquid tag that makes everything up to its `end` tag inert,
 * capturing its name.
 */
const INERT_TAG_REGEX = /^\{%-?\s*(raw|comment)\b/;
/**
 * The most tokens that can’t be read to go past in a value with errors. Each can be read up to the
 * end of the value, so many of them would take quadratic time.
 */
const MAX_ERROR_COUNT = 100;

/**
 * Find the Liquid code that runs. Like Liquid itself, this doesn’t care about the Markdown around
 * it: code in a code block or after a backslash runs too.
 * @param {string} markdown Markdown.
 * @returns {Range[]} Positions.
 */
const findLiquid = (markdown) => {
  /** @type {Range[]} */
  const ranges = [];
  const openingRegex = /\{[{%]/g;
  /** Kinds of code with no more ends, which aren’t looked for again. */
  const unclosed = new Set();
  /** @type {RegExpExecArray | null} */
  let match = openingRegex.exec(markdown);

  while (match) {
    const { 0: opening, index: start } = match;

    const closingIndex = unclosed.has(opening)
      ? -1
      : markdown.indexOf(opening === '{{' ? '}}' : '%}', start + 2);

    if (closingIndex === -1) {
      unclosed.add(opening);
      openingRegex.lastIndex = start + 1;
    } else {
      const end = closingIndex + 2;
      const [, name] = markdown.slice(start, end).match(INERT_TAG_REGEX) ?? [];

      ranges.push({ start, end });
      openingRegex.lastIndex = end;

      if (name) {
        const endTagRegex = new RegExp(`\\{%-?\\s*end${name}\\b`, 'g');

        endTagRegex.lastIndex = end;
        openingRegex.lastIndex = endTagRegex.exec(markdown)?.index ?? markdown.length;
      }
    }

    match = openingRegex.exec(markdown);
  }

  return ranges;
};

/**
 * Find the tokens of a registered syntax.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {object} [options] Options.
 * @param {Range[]} [options.codeRanges] Positions of the code, which the syntax isn’t read in, in
 * order.
 * @param {Set<number>} [options.blockStarts] Indexes of the blocks at the top level, where a
 * statement can be. One can also be right below a token that takes a whole line.
 * @param {boolean} [options.readsStatements] Whether to read a statement on any line where there’s
 * no other token that can be read, if the blocks aren’t known.
 * @param {boolean} [options.skipsErrors] Whether to go past a token that can’t be read.
 * @returns {{ tokens: Range[], isReadable: boolean }} Positions, up to a token that can’t be read,
 * if any.
 */
const findTokens = (
  markdown,
  syntax,
  { codeRanges = [], blockStarts = new Set(), readsStatements = false, skipsErrors = false } = {},
) => {
  const { startCharacters, escapeCharacters = '' } = syntax;
  /** @type {Range[]} */
  const tokens = [];
  let codeIndex = 0;
  let index = 0;
  let errorCount = 0;
  /** End index of the last token that starts a line. */
  let blockEnd = 0;

  while (index < markdown.length) {
    while (codeRanges[codeIndex]?.end <= index) {
      codeIndex += 1;
    }

    if (codeRanges[codeIndex]?.start <= index) {
      index = codeRanges[codeIndex].end;
    } else if (
      markdown[index] === '\\' &&
      (markdown[index + 1] === '\\' || escapeCharacters.includes(markdown[index + 1]))
    ) {
      index += 2;
    } else {
      const isLineStart = !index || markdown[index - 1] === '\n';

      const isBlockStart =
        blockStarts.has(index) ||
        (isLineStart && !!blockEnd && /^\r?\n$/.test(markdown.slice(blockEnd, index)));

      let token =
        isBlockStart || startCharacters.includes(markdown[index])
          ? tryReadToken(syntax, markdown, index, isBlockStart)
          : null;

      if (
        token === undefined &&
        readsStatements &&
        !markdown.slice(markdown.lastIndexOf('\n', index) + 1, index).trim()
      ) {
        token = tryReadToken(syntax, markdown, index, true);
      }

      if (token === undefined) {
        errorCount += 1;

        if (!skipsErrors || errorCount > MAX_ERROR_COUNT) {
          return { tokens, isReadable: false };
        }
      }

      if (token) {
        tokens.push({ start: index, end: token.end });
        blockEnd = isLineStart ? token.end : blockEnd;
      }

      index = token?.end ?? index + 1;
    }
  }

  return { tokens, isReadable: true };
};

/**
 * Find the active code of a registered syntax.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {object} context Context.
 * @param {Range[]} context.codeRanges Positions of the code in order.
 * @param {Set<number>} context.blockStarts Indexes of the blocks at the top level.
 * @param {boolean} [context.skipsErrors] Whether to go past a token that can’t be read.
 * @returns {ActiveContent[]} Active content.
 */
export const findActiveTokens = (markdown, syntax, context) => {
  const { tokens, isReadable } = findTokens(markdown, syntax, context);

  const items = tokens.map(({ start, end }) => ({
    kind: 'template code',
    description: markdown
      .slice(start, end)
      // A token can go on in a blockquote, whose lines can be joined, and a pipe is escaped in a
      // table cell
      .replace(/\n(?:[ \t]*>)+|\s>+(?=\s)/g, '\n')
      .replaceAll('\\|', '|'),
  }));

  return isReadable
    ? items
    : [...items, { kind: 'unreadable template code', description: 'unreadable' }];
};

/**
 * Remove the template code from a value. It can render as nothing, so what’s around it can make up
 * something active, like in `java{{ a }}script:`.
 * @param {string} markdown Markdown or HTML value.
 * @param {TextEditorSyntax} [syntax] Registered syntax, if any. Default: Liquid.
 * @returns {string} Value without the code.
 */
export const removeTemplateCode = (markdown, syntax) => {
  const ranges = syntax
    ? findTokens(markdown, syntax, { readsStatements: true }).tokens
    : findLiquid(markdown);

  let position = 0;
  let result = '';

  ranges.forEach(({ start, end }) => {
    result += markdown.slice(position, start);
    position = end;
  });

  return result + markdown.slice(position);
};

/**
 * Get the text of a value the way it’s shown, more or less: without the tags, the character
 * references, the backslashes, the characters that format text and the whitespace, any of which can
 * be what keeps Liquid code from running.
 * @param {string} value Markdown or HTML value.
 * @param {object} [options] Options.
 * @param {boolean} [options.hasTags] Whether to keep what’s in the tags, as there can be code in
 * them as well.
 * @returns {string} Text.
 */
const getPlainText = (value, { hasTags = false } = {}) => {
  const { textContent } = new DOMParser().parseFromString(
    value
      .replace(hasTags ? /[<>]/g : /<[^<>]*>/g, '')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;'),
    'text/html',
  ).body;

  return /** @type {string} */ (textContent).replace(/[\\*_~`\s]/g, '');
};

/**
 * Find the Liquid code that runs in a value but was inert in its source: in a `raw` block, or
 * written with character references, percent-encoding or backslashes. Other new code has been typed
 * by the user, and is nothing special for a site that doesn’t use Liquid.
 * @param {string} source Original Markdown or HTML value.
 * @param {string} value Markdown or HTML value.
 * @returns {ActiveContent[]} Active content.
 */
export const findRevivedLiquid = (source, value) => {
  /**
   * Get the Liquid code that runs.
   * @param {string} text Markdown or HTML value.
   * @returns {string[]} Sources.
   */
  const getCode = (text) => findLiquid(text).map(({ start, end }) => text.slice(start, end));
  const code = new Set(getCode(value));
  const knownCode = new Set(getCode(source));
  const newCode = [...code].filter((item) => !knownCode.has(item));

  if (!newCode.length) {
    return [];
  }

  // The editor can write the same code in another way, like with a `&gt;`
  const knownText = new Set([...knownCode].map((item) => getPlainText(item)));

  // The code can also be encoded in a web address
  const decodedSource = source.replace(/%([2-7][\dA-F])/gi, (_match, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );

  const sourceTexts = [false, true].map((hasTags) => ({
    hasTags,
    texts: [source, decodedSource].map((text) => getPlainText(text, { hasTags })),
  }));

  return newCode
    .filter(
      (item) =>
        !knownText.has(getPlainText(item)) &&
        sourceTexts.some(({ hasTags, texts }) => {
          const text = getPlainText(item, { hasTags });

          return texts.some((sourceText) => sourceText.includes(text));
        }),
    )
    .map((description) => ({ kind: 'Liquid code', description }));
};
