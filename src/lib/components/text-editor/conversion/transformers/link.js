import { $isAutoLinkNode as isAutoLinkNode, $isLinkNode as isLinkNode } from '@lexical/link';
import { LINK as LEXICAL_LINK } from '@lexical/markdown';
import {
  $getState as getState,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
  $setState as setState,
  createState,
  $isDecoratorNode as isDecoratorNode,
  TEXT_TYPE_TO_FORMAT,
} from 'lexical';

import { getLinkSyntax } from '../../syntaxes/link-syntax.js';
import { isMdxSyntax } from '../../syntaxes/mdx-check.js';
import { interruptsParagraph, TABLE_DELIMITER_ROW_REGEX } from '../markdown/block-structure.js';
import { mapCodeSpans } from '../markdown/code-spans.js';
import { unmaskSyntax } from '../markdown/custom-syntax/mask.js';
import { joinSourceLines } from '../markdown/custom-syntax/source.js';
import { findDestinationTokens, findSyntaxTokens } from '../markdown/custom-syntax/tokens.js';
import { WHITESPACE_OR_PUNCTUATION_REGEX } from '../markdown/syntax.js';
import { neutralizePlaceholderReferences } from '../placeholder-chars.js';
import { getNodeFormat } from './component-format.js';
import { isDefinitionStart } from './line-start.js';
import { removeImportPlaceholders } from '../markdown/placeholders.js';
import { $getEditorSyntax as getEditorSyntax } from './syntax-node.js';
import { isImportingTrustedLinks } from './trusted-links.js';
import { isTrustedRawSyntax, trustRawSyntax } from './trusted-raw-syntax.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { LinkNode } from '@lexical/link';
 * @import { ElementNode, LexicalNode, TextFormatType, TextNode } from 'lexical';
 */

/**
 * Text formats that can be moved out of a link, with the Markdown delimiters Lexical can export
 * for each. Inline code can’t, as it would make the link text code.
 * @type {Partial<Record<TextFormatType, string[]>>}
 */
const FORMAT_DELIMITERS = {
  bold: ['**', '__'],
  italic: ['_', '*'],
  strikethrough: ['~~'],
};

/**
 * How the destination and the title of a link were written in the Markdown it was imported from.
 * @typedef {object} LinkSource
 * @property {string} url URL.
 * @property {string} title Title, or an empty string.
 * @property {string} source Destination and title, with the parentheses around them.
 */

/**
 * State of a link node holding its {@link LinkSource} as JSON, so a link that hasn’t been changed
 * is written the same way. It’s written as is, so like raw syntax, it’s only taken from an editor
 * of the page.
 */
const linkSourceState = createState('suiLinkSource', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {string} JSON, or an empty string.
   */
  parse: (value) => (typeof value === 'string' && isTrustedRawSyntax(value, 'link') ? value : ''),
  /**
   * Remember a value written to JSON.
   * @param {string} value Value.
   * @returns {string} Value.
   */
  unparse: (value) => {
    trustRawSyntax(value, 'link');

    return value;
  },
});

/**
 * Remember how the destination and the title of a link were written.
 * @param {LinkNode} link Link node with its final URL and title.
 * @param {string} source Destination and title as written, with the parentheses around them.
 */
const setLinkSource = (link, source) => {
  const value = { url: link.getURL(), title: link.getTitle() ?? '', source };

  setState(link, linkSourceState, JSON.stringify(value));
};

/**
 * Update how a link was written once the placeholders have been removed from its URL and title.
 * @param {LinkNode} link Link node.
 */
export const updateLinkSource = (link) => {
  const value = getState(link, linkSourceState);

  if (value) {
    setLinkSource(link, removeImportPlaceholders(JSON.parse(value).source));
  }
};

/**
 * Regular expression to match a format delimiter at the start of a string.
 */
const DELIMITER_REGEX = /^(?:\*\*|__|~~|\*|_)/;

/**
 * Get the text of a node as exported: inline code starts and ends with a backtick, even if its text
 * is only whitespace.
 * @param {LexicalNode | null | undefined} node Node.
 * @returns {string} Text.
 */
const getExportedText = (node) =>
  isTextNode(node) && node.hasFormat('code') ? '`' : (node?.getTextContent() ?? '');

/**
 * Get the formats a link can be wrapped with instead of having them in its text, like `**[a](b)**`
 * instead of `[**a**](b)`: the ones every text node in the link has. Lexical puts the delimiters in
 * the link text, so the Markdown would change every time it’s exported. They’re only moved out if
 * the link text is all text and editor components, like images, with no whitespace at either end,
 * other than in inline code, and the
 * character on either side of the link is whitespace or punctuation, which the delimiters need to
 * open and close emphasis there. If the text next to the link has any of the formats, it must be
 * whitespace, or the delimiters of the link and the text would meet.
 * @param {ElementNode} node Link node.
 * @returns {TextFormatType[]} Formats.
 * @see https://spec.commonmark.org/0.31.2/#left-flanking-delimiter-run
 */
const getOuterFormats = (node) => {
  const children = node.getChildren();

  if (
    !children.length ||
    !children.every((child) => isTextNode(child) || isDecoratorNode(child)) ||
    // Whitespace can only be between the ends, like that between two images
    [children[0], children.at(-1)].some(
      (child) => !isDecoratorNode(child) && !/\S/.test(getExportedText(child)),
    ) ||
    /^\s/.test(getExportedText(children[0])) ||
    /\s$/.test(getExportedText(children.at(-1)))
  ) {
    return [];
  }

  const formats = /** @type {TextFormatType[]} */ (Object.keys(FORMAT_DELIMITERS)).filter(
    // eslint-disable-next-line no-bitwise -- a format is a bit field
    (format) => children.every((child) => getNodeFormat(child) & TEXT_TYPE_TO_FORMAT[format]),
  );

  /**
   * Check if the given sibling of the link allows the delimiters next to the link.
   * @param {LexicalNode | null} sibling Previous or next sibling.
   * @param {(text: string) => string | undefined} getChar Function to get the character next to
   * the link from the sibling’s text.
   * @returns {boolean} Result.
   */
  const isSeparated = (sibling, getChar) => {
    if (!sibling || isLineBreakNode(sibling)) {
      return true;
    }

    if (!isTextNode(sibling)) {
      return false;
    }

    const char = getChar(getExportedText(sibling)) ?? '';

    // Lexical puts the delimiters of the text inside its whitespace, which keeps them apart
    return formats.some((format) => sibling.hasFormat(format))
      ? /\s/.test(char)
      : WHITESPACE_OR_PUNCTUATION_REGEX.test(char);
  };

  return formats.length &&
    isSeparated(node.getPreviousSibling(), (text) => text.at(-1)) &&
    isSeparated(node.getNextSibling(), (text) => text[0])
    ? formats
    : [];
};

/**
 * Remove the given formats’ delimiters from either end of the exported link text, where Lexical
 * puts them when every text node in the link has the formats.
 * @param {string} markdown Exported link text.
 * @param {TextFormatType[]} formats Formats.
 * @returns {{ text: string, delimiters: string } | undefined} The text without the delimiters, and
 * the opening delimiters, or `undefined` if the text doesn’t start and end with them.
 */
const stripDelimiters = (markdown, formats) => {
  const remaining = [...formats];
  let delimiters = '';

  while (remaining.length) {
    const [delimiter] = markdown.slice(delimiters.length).match(DELIMITER_REGEX) ?? [];

    const index = remaining.findIndex((format) =>
      FORMAT_DELIMITERS[format]?.includes(delimiter ?? ''),
    );

    if (!delimiter || index === -1) {
      return undefined;
    }

    remaining.splice(index, 1);
    delimiters += delimiter;
  }

  const closing = [...delimiters].reverse().join('');

  if (markdown.length < delimiters.length * 2 || !markdown.endsWith(closing)) {
    return undefined;
  }

  return { text: markdown.slice(delimiters.length, -closing.length), delimiters };
};

/**
 * Remove the delimiters that close the formats of a whole link text and open them again around
 * whitespace, like `** **` in `![a](b)** **![c](d)`. An editor component is exported with the
 * delimiters of its own format, which don’t go on over the whitespace next to it.
 * @param {string} text Link text without the delimiters around it.
 * @param {string} delimiters Opening delimiters.
 * @returns {string} Link text.
 */
const joinFormattedPieces = (text, delimiters) => {
  const closing = [...delimiters].reverse().join('');

  const pattern = new RegExp(
    `${closing.replace(/\*/g, '\\*')}(\\s+)${delimiters.replace(/\*/g, '\\*')}`,
    'g',
  );

  return mapCodeSpans(text, {
    /**
     * Join the formats over the whitespace in a piece of text.
     * @param {string} piece Text outside code spans.
     * @returns {string} Text.
     */
    outside: (piece) => piece.replace(pattern, '$1'),
  });
};

/**
 * Percent-encode a character for a URL.
 * @param {string} char Character.
 * @returns {string} Encoded character.
 */
const encodeCharacter = (char) =>
  `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`;

/**
 * Regular expression to match what has to be escaped in a link title: a reference to a character,
 * a backslash, a quote, a backtick, a line break, and what starts HTML or a link.
 */
const TITLE_SPECIAL_REGEX = /&(?=#\d+;|#[Xx][\dA-Fa-f]+;)|[\\"`<[]|\r\n?|\n/g;

/**
 * Find the backticks in a title that don’t pair with others in it, which would start a code span
 * ending somewhere after the link, and the link would no longer be one. Those in syntax don’t
 * count, as the syntax is hidden when the Markdown is read.
 * @param {string} title Title.
 * @param {(index: number) => boolean} isInSyntax Function to check if an index is in syntax.
 * @returns {Set<number>} Their indexes.
 */
const findUnpairedBackticks = (title, isInSyntax) => {
  const runs = [...title.matchAll(/`+/g)].filter(({ index }) => !isInSyntax(index));
  const lengths = runs.map(([run]) => run.length);
  /** @type {Set<number>} */
  const indexes = new Set();
  let position = 0;

  while (position < runs.length) {
    const { 0: run, index } = runs[position];
    const end = lengths.indexOf(run.length, position + 1);

    if (end === -1) {
      [...run].forEach((_char, offset) => indexes.add(index + offset));
      position += 1;
    } else {
      position = end + 1;
    }
  }

  return indexes;
};

/**
 * Escape a link title to be written in double quotes. A title can end up outside its link, e.g.
 * Where a table or a code span splits it, so outside syntax nothing in it can start HTML or a link,
 * and no line break, which could end the paragraph, is written as one.
 * @param {string} title Title.
 * @param {TextEditorSyntax} syntax Syntax.
 * @param {boolean} [isWritten] Whether the whole link is written here rather than by Lexical, whose
 * import keeps the escape of a backtick, which would be escaped again.
 * @returns {string} Escaped title.
 */
const escapeTitle = (title, syntax, isWritten = false) => {
  const { tokens } = findSyntaxTokens(title, syntax);
  const isMdx = isMdxSyntax(syntax);
  /**
   * Check if the given index is in syntax.
   * @param {number} index Index.
   * @returns {boolean} Result.
   */
  const isInSyntax = (index) => tokens.some(({ start, end }) => start <= index && index < end);
  const unpaired = isWritten ? findUnpairedBackticks(title, isInSyntax) : new Set();

  return title.replace(TITLE_SPECIAL_REGEX, (match, offset) => {
    if (match === '"' || match === '\\') {
      return `\\${match}`;
    }

    // A reference in place of a line break would change the syntax, unlike a space
    if (isInSyntax(offset)) {
      return /[\r\n]/.test(match) ? ' ' : match;
    }

    if (match === '&') {
      return '&#38;';
    }

    if (match === '<' || match === '[') {
      return `\\${match}`;
    }

    if (match === '`') {
      return isMdx || unpaired.has(offset) ? `\\${match}` : match;
    }

    return [...match].map((char) => `&#${char.charCodeAt(0)};`).join('');
  });
};

/**
 * Regular expression to match the title at the end of an exported link.
 */
const EXPORTED_TITLE_REGEX = / "(?:[^"\\]|\\[^])*"\)$/;

/**
 * Finish the title of a link exported by Lexical: write it again if it has syntax, which Lexical
 * would escape as any other text, and change, or else escape what starts HTML or a link, like
 * {@link escapeTitle} does.
 * @param {string} markdown Exported link.
 * @param {LinkNode} node Link node.
 * @returns {string} Link.
 */
const restoreTitle = (markdown, node) => {
  const syntax = getLinkSyntax(getEditorSyntax());
  const title = node.getTitle();

  if (!title) {
    return markdown;
  }

  return markdown.replace(EXPORTED_TITLE_REGEX, (exported) =>
    syntax && findSyntaxTokens(title, syntax).tokens.length
      ? ` "${escapeTitle(title, syntax)}")`
      : exported.replace(/\\[^]|[<[]/g, (match) => (match.length > 1 ? match : `\\${match}`)),
  );
};

/**
 * Check if a node is in a table cell.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const isInTableCell = (node) =>
  node.getParents().some((parent) => parent.getType() === 'tablecell');

/**
 * Regular expression to match the destination of a link as it was written, after the parenthesis.
 */
const SOURCE_DESTINATION_REGEX = /^\(\s*(?:<[^>\n]*>|\S*)/;

/**
 * Escape what starts HTML, a link or a code span in the destination and the title of a link as they
 * were written, like {@link escapeTitle} does. A bracket is left alone unless it could start a link
 * there. Kramdown doesn’t read a backslash in either, so other escapes are used.
 * @param {string} source Destination and title, with the parentheses around them.
 * @returns {string} Escaped destination and title.
 */
const escapeSource = (source) => {
  const [destination] = /** @type {RegExpMatchArray} */ (source.match(SOURCE_DESTINATION_REGEX));
  const chars = source.includes('](') ? '<`[' : '<`';

  return [
    destination.replace(/^\(\s*<|\\[^]|[<[`]/g, (match) =>
      match.length > 1 || !chars.includes(match) ? match : encodeCharacter(match),
    ),
    source
      .slice(destination.length)
      .replace(/\\[^]|<(?=\S)|[[`]/g, (match) =>
        match.length > 1 || !chars.includes(match) ? match : `&#${match.charCodeAt(0)};`,
      ),
  ].join('');
};

/**
 * Get how the destination and the title of a link were written, if neither has been changed since.
 * One with line breaks can’t be used in a table cell or a heading, which are a single line, or if
 * one of the lines would end the paragraph. One with syntax is left to the functions below.
 * @param {LinkNode} node Link node.
 * @returns {string | undefined} Destination and title, with the parentheses around them.
 */
const getUnchangedSource = (node) => {
  const value = getState(node, linkSourceState);

  if (!value) {
    return undefined;
  }

  const { url, title, source } = /** @type {LinkSource} */ (JSON.parse(value));
  const syntax = getLinkSyntax(getEditorSyntax());

  if (
    url !== node.getURL() ||
    title !== (node.getTitle() ?? '') ||
    (syntax &&
      (findDestinationTokens(url, syntax).length ||
        findSyntaxTokens(title, syntax).tokens.length)) ||
    (source.includes('\n') &&
      (isInTableCell(node) ||
        node.getParents().some((parent) => parent.getType() === 'heading') ||
        source
          .split('\n')
          .slice(1)
          .some((line) => interruptsParagraph(line) || TABLE_DELIMITER_ROW_REGEX.test(line))))
  ) {
    return undefined;
  }

  return escapeSource(source);
};

/**
 * Export the link with the given URL, which has syntax, as it is: the URL is the destination as
 * written, which Lexical would escape, and wrap in angle brackets if it has whitespace.
 * @param {LinkNode} node Link node.
 * @param {(node: ElementNode) => string} exportChildren Function to export the children of an
 * element.
 * @returns {string | undefined} Markdown, or `undefined` if the URL has no syntax.
 */
const exportLinkWithSyntax = (node, exportChildren) => {
  const syntax = getLinkSyntax(getEditorSyntax());
  const url = node.getURL();

  if (!syntax || isAutoLinkNode(node) || !syntax.readsLinkDestinations) {
    return undefined;
  }

  const hasTokens = !!findDestinationTokens(url, syntax).length;

  // A URL with syntax that isn’t finished, like one still being typed, would be read as syntax
  // that can’t be read, so the characters that start it are encoded
  if (!hasTokens && findSyntaxTokens(`[a](${url})`, syntax).errorIndex === undefined) {
    return undefined;
  }

  let destination = hasTokens
    ? url
    : [...`${syntax.startCharacters} `].reduce(
        (result, char) => result.replaceAll(char, encodeCharacter(char)),
        url,
      );

  // A table row is a single line, so the syntax in it has to be as well
  if (isInTableCell(node)) {
    destination = joinSourceLines(destination).replace(/\s*\n\s*/g, ' ');
  }

  const title = node.getTitle();
  const suffix = title ? ` "${escapeTitle(title, syntax, true)}"` : '';

  return `[${exportChildren(node)}](${destination}${suffix})`;
};

/**
 * Restore the syntax in the destination of a link, which a syntax that reads it hides like any
 * other. It’s given to Lexical in a form that it reads back as it is, though it decodes the escapes
 * and the references to characters in it, which are part of the syntax.
 * @param {string[]} destination Parts of the destination from the match: the URL in angle
 * brackets, the URL without them, and the titles.
 * @returns {string[]} Parts with the URL as it was written, which is never in angle brackets.
 */
const restoreDestination = ([pointyUrl, rawUrl, ...titles]) => {
  const url = pointyUrl === undefined ? rawUrl : `<${pointyUrl}>`;
  const source = url && unmaskSyntax(url);

  return source === url
    ? [pointyUrl, rawUrl, ...titles]
    : [/** @type {any} */ (undefined), source.replace(/[\\&]/g, '\\$&'), ...titles];
};

/**
 * Check if an exported link would be a link reference definition in kramdown, which hides it: it
 * starts a line, and its text has a `]` before a colon, even with a backslash. It doesn’t read MDX.
 * @param {string} markdown Exported link.
 * @param {LexicalNode} node Link node.
 * @returns {boolean} Result.
 */
const isDefinitionLike = (markdown, node) =>
  /^\[[^\n\]]+\]:/.test(markdown) && isDefinitionStart(node) && !isMdxSyntax(getEditorSyntax());

/**
 * Link transformer that exports the formats of the whole link text outside the link, where they’re
 * imported from; see `getOuterFormats()`. The rest is Lexical’s.
 * @type {TextMatchTransformer}
 */
export const LINK = {
  ...LEXICAL_LINK,
  /**
   * Export a link node.
   * @param {LexicalNode} node Node.
   * @param {(node: ElementNode) => string} exportChildren Function to export the children of an
   * element.
   * @param {(node: TextNode, textContent: string) => string} exportFormat Function to export a text
   * node with its format.
   * @returns {string | null} Markdown, or `null` to leave the node to the other transformers.
   */
  export: (node, exportChildren, exportFormat) => {
    const formats = isLinkNode(node) ? getOuterFormats(node) : [];
    /** @type {string | undefined} */
    let delimiters;

    /**
     * Export the children of the link without the delimiters of the formats exported outside it.
     * @param {ElementNode} linkNode Link node.
     * @returns {string} Markdown.
     */
    const exportLinkChildren = (linkNode) => {
      const text = exportChildren(linkNode);
      const stripped = formats.length ? stripDelimiters(text, formats) : undefined;

      delimiters = stripped?.delimiters;

      return stripped ? joinFormattedPieces(stripped.text, stripped.delimiters) : text;
    };

    const source = isLinkNode(node) && !isAutoLinkNode(node) ? getUnchangedSource(node) : undefined;

    let markdown =
      source === undefined
        ? isLinkNode(node)
          ? exportLinkWithSyntax(node, exportLinkChildren)
          : undefined
        : `[${exportLinkChildren(/** @type {LinkNode} */ (node))}]${source}`;

    if (markdown === undefined) {
      const exported = LEXICAL_LINK.export?.(node, exportLinkChildren, exportFormat);

      markdown =
        exported && isLinkNode(node) ? restoreTitle(exported, node) : (exported ?? undefined);
    }

    if (markdown && !delimiters && isDefinitionLike(markdown, node)) {
      // Another `]` with a colon can come next. One after an even number of backslashes isn’t
      // escaped
      markdown = markdown.replace(/^\[[^\n\]]+\]:(?:[^\n\]]*\]:)*/, (match) =>
        match.replace(/\\[^]|\]/g, (char) => (char.endsWith(']') ? '&#93;' : char)),
      );
    }

    return markdown && delimiters
      ? `${delimiters}${markdown}${[...delimiters].reverse().join('')}`
      : (markdown ?? null);
  },
  /**
   * Import a link. The syntax in the destination, which a syntax that reads it hides like any
   * other, is restored: it’s the URL as written, like `{{< ref "a.md" >}}`.
   * @param {TextNode} node Text node with the matched text.
   * @param {RegExpMatchArray} match Match, with the URL and the title.
   * @returns {void | TextNode} Text node Lexical goes on with, if any.
   */
  replace: (node, match) => {
    const [text, linkText, ...destination] = match;

    const parts = restoreDestination(
      destination.map((part) => part && neutralizePlaceholderReferences(part)),
    );

    const linkTextNode = LEXICAL_LINK.replace?.(
      node,
      /** @type {RegExpMatchArray} */ (
        Object.assign([text, linkText, ...parts], { index: match.index, input: match.input })
      ),
    );

    const link = linkTextNode?.getParent();

    if (isImportingTrustedLinks() && isLinkNode(link)) {
      setLinkSource(link, neutralizePlaceholderReferences(text.slice(linkText.length + 2)));
    }

    return linkTextNode;
  },
};
