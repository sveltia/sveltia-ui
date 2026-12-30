/**
 * Joining the lines of images and links that span line breaks, which Lexical can’t read, as it
 * reads Markdown line by line.
 */

import {
  ESCAPED_BACKSLASH_PLACEHOLDER,
  LINE_BREAK_PLACEHOLDER,
  LINE_JOIN_PLACEHOLDER,
} from '../placeholder-chars.js';
import { STICKY_ATTRIBUTE_LIST_REGEX } from './attribute-lists.js';
import { findHtmlBlockLines, TABLE_ROW_REGEX } from './block-structure.js';
import { findCodeBlocks } from './code-blocks.js';
import { findCodeSpans } from './code-spans.js';
import { findParagraphs } from './hidden-tags.js';
import { IMAGE_RESOURCE, LINK_RESOURCE_SOURCE } from './link-image-syntax.js';
import { countBackslashesBefore, LIST_MARKER, matchAt, MULTILINE_HTML_REGEX } from './syntax.js';

/**
 * Edit that removes a line break from a paragraph.
 * @typedef {object} Edit
 * @property {number} start Start index of the text to replace, which has one line break.
 * @property {number} end End index.
 * @property {string} value Replacement.
 */

/**
 * Bracket that may open a link or an image.
 * @typedef {object} Opener
 * @property {number} index Index of the `[`.
 * @property {boolean} isImage Whether it comes after a `!`.
 * @property {boolean} hasImage Whether there’s an image in the brackets.
 */

/**
 * Sticky version of {@link LINK_RESOURCE_SOURCE}, with the indices of the groups.
 */
const LINK_RESOURCE_REGEX = new RegExp(LINK_RESOURCE_SOURCE, 'dy');
/**
 * Sticky version of {@link IMAGE_RESOURCE}, which an editor component can accept where Lexical
 * doesn’t read a link, like a destination with spaces.
 */
const IMAGE_RESOURCE_REGEX = new RegExp(IMAGE_RESOURCE, 'y');
/**
 * Regular expression to match the markers of the list items a line starts.
 */
const LIST_MARKERS_REGEX = new RegExp(`^(?: {0,3}(?:${LIST_MARKER})[ \\t]+)+`);

/**
 * Get the edits to remove the line breaks in the parentheses of a link or an image. Those in the
 * title are kept with a placeholder. The others are only whitespace.
 * @param {string} resource Parentheses with the destination and the title.
 * @param {[number, number]} title Start and end index of the title in the resource.
 * @returns {Edit[]} Edits, with indices in the resource.
 */
const getResourceEdits = (resource, [titleStart, titleEnd]) =>
  [...resource.matchAll(/[ \t\n]+/g)].flatMap(({ 0: space, index }) => {
    if (index >= titleStart && index < titleEnd) {
      return [...space.matchAll(/\n/g)].map((match) => ({
        start: index + match.index,
        end: index + match.index + 1,
        value: LINE_BREAK_PLACEHOLDER,
      }));
    }

    const end = index + space.length;

    // There’s no need for a space next to the parentheses
    return space.includes('\n')
      ? [{ start: index, end, value: index === 1 || end === resource.length - 1 ? '' : ' ' }]
      : [];
  });

/**
 * Replace the line breaks in the brackets that start at the given index, which have an image, with
 * a placeholder, and remove them from the list.
 * @param {Edit[]} edits Edits to add to.
 * @param {string} text Paragraph.
 * @param {number[]} lineBreaks Indices of the line breaks not taken yet, in order.
 * @param {number} openerIndex Index of the `[`.
 */
const addLineBreakEdits = (edits, text, lineBreaks, openerIndex) => {
  // Each line break is only taken once, so this is linear
  while (/** @type {number} */ (lineBreaks.at(-1)) > openerIndex) {
    const start = /** @type {number} */ (lineBreaks.pop());
    const backslashes = countBackslashesBefore(text, start);
    // Escaped backslashes are told apart from that of a hard line break, as Lexical removes their
    // escapes
    const guard = backslashes && backslashes % 2 === 0 ? ESCAPED_BACKSLASH_PLACEHOLDER : '';

    edits.push({ start, end: start + 1, value: `${guard}${LINE_BREAK_PLACEHOLDER}` });
  }
};

/**
 * Check if there’s a hard line break made with a backslash after the given index.
 * @param {string} text Paragraph.
 * @param {number[]} lineBreaks Indices of the line breaks not taken yet, in order.
 * @param {number} openerIndex Index of the `[`.
 * @returns {boolean} Result.
 */
const hasHardLineBreak = (text, lineBreaks, openerIndex) => {
  // Only the line breaks after the `[` are looked at, and links don’t nest, so this is linear
  for (let i = lineBreaks.length - 1; i >= 0 && lineBreaks[i] > openerIndex; i -= 1) {
    if (countBackslashesBefore(text, lineBreaks[i]) % 2) {
      return true;
    }
  }

  return false;
};

/**
 * Get the edits to remove the line breaks in the parentheses of a matched link or image.
 * @param {RegExpExecArray} match Match of {@link LINK_RESOURCE_REGEX}.
 * @param {number} offset Index of the parentheses in the paragraph.
 * @returns {Edit[]} Edits, with indices in the paragraph.
 */
const getMatchEdits = (match, offset) => {
  const { indices } = /** @type {{ indices: RegExpIndicesArray }} */ (/** @type {any} */ (match));
  const [start, end] = indices.slice(3).find((range) => !!range) ?? [offset, offset];

  return getResourceEdits(match[0], [start - offset, end - offset]).map((edit) => ({
    ...edit,
    start: edit.start + offset,
    end: edit.end + offset,
  }));
};

/**
 * Find the line breaks to remove from a paragraph: those in the alt text of an image, in the text
 * of a link that has an image, and in the parentheses of a link or an image. The other line breaks
 * in a link text are left to `splitMultilineFormatting()`.
 * @param {string} text Paragraph.
 * @returns {Edit[]} Edits, in order.
 */
const findEdits = (text) => {
  const codeSpans = new Map(findCodeSpans(text).map(({ start, end }) => [start, end]));
  /** @type {Edit[]} */
  const edits = [];
  /** @type {Opener[]} */
  const openers = [];
  /** @type {number[]} Line breaks that could be in the text of a link or an image */
  const lineBreaks = [];
  let index = 0;
  // Index of the last `[` that has opened a link
  let linkIndex = -1;

  /**
   * Handle the closing bracket at the current index, and move on to the end of the link or image it
   * closes, if it does.
   */
  const closeBracket = () => {
    const opener = openers.pop();

    if (!opener) {
      return;
    }

    LINK_RESOURCE_REGEX.lastIndex = index + 1;

    // Links don’t nest, so a `[` before that of a link can only open an image
    const match =
      opener.isImage || opener.index > linkIndex ? LINK_RESOURCE_REGEX.exec(text) : null;

    IMAGE_RESOURCE_REGEX.lastIndex = index + 1;

    // A reference image, like `![a][b]`, is an image as well
    const isImage =
      opener.isImage && (!!match || text[index + 1] === '[' || IMAGE_RESOURCE_REGEX.test(text));

    const hasImage = isImage || opener.hasImage;

    // A link can’t be split at a hard line break, as each half would be a link
    if (hasImage || (match && hasHardLineBreak(text, lineBreaks, opener.index))) {
      addLineBreakEdits(edits, text, lineBreaks, opener.index);

      const parent = openers.at(-1);

      if (parent) {
        parent.hasImage = true;
      }
    }

    if (!match) {
      return;
    }

    edits.push(...getMatchEdits(match, index + 1));

    if (!opener.isImage) {
      linkIndex = opener.index;
    }

    index += match[0].length;
  };

  for (; index < text.length; index += 1) {
    const char = text[index];
    const codeSpanEnd = codeSpans.get(index);

    if (codeSpanEnd !== undefined) {
      const start = index;

      lineBreaks.push(
        ...[...text.slice(start, codeSpanEnd).matchAll(/\n/g)].map((match) => start + match.index),
      );

      index = codeSpanEnd - 1;
    } else if (char === '\\' && text[index + 1] !== '\n') {
      index += 1;
    } else if (char === '<' || char === '{') {
      const [match] =
        matchAt(char === '<' ? MULTILINE_HTML_REGEX : STICKY_ATTRIBUTE_LIST_REGEX, text, index) ??
        [];

      if (match) {
        const start = index;

        edits.push(
          ...[...match.matchAll(/\n/g)].map((lineBreak) => ({
            start: start + lineBreak.index,
            end: start + lineBreak.index + 1,
            value: LINE_BREAK_PLACEHOLDER,
          })),
        );

        index += match.length - 1;
      }
    } else if (char === '\n') {
      lineBreaks.push(index);
    } else if (char === '[') {
      openers.push({
        index,
        isImage: text[index - 1] === '!' && countBackslashesBefore(text, index - 1) % 2 === 0,
        hasImage: false,
      });
    } else if (char === ']') {
      closeBracket();
    }
  }

  return edits.sort((a, b) => a.start - b.start);
};

/**
 * Join the lines of the images and links that span line breaks in a paragraph.
 * @param {string[]} lines Lines.
 * @param {string[]} prefixes Blockquote markers of each line.
 * @param {string[]} contents Each line without its blockquote markers.
 * @param {number[]} indexes Indexes of the lines of the paragraph.
 * @returns {{ line: string, sources: string[] }[]} Lines of the paragraph, each with the lines it’s
 * made of.
 */
const joinParagraph = (lines, prefixes, contents, indexes) => {
  // The space after a blockquote marker isn’t part of the line
  const spaces = indexes.map((index, i) =>
    i && prefixes[index] && contents[index].startsWith(' ') ? ' ' : '',
  );

  const text = indexes.map((index, i) => contents[index].slice(spaces[i].length)).join('\n');
  const edits = findEdits(text);

  if (!edits.length) {
    return indexes.map((index) => ({ line: lines[index], sources: [lines[index]] }));
  }

  let joined = '';
  let end = 0;

  edits.forEach((edit) => {
    joined += `${text.slice(end, edit.start)}${edit.value}${LINE_JOIN_PLACEHOLDER}`;
    ({ end } = edit);
  });

  let position = 0;

  return `${joined}${text.slice(end)}`.split('\n').map((segment) => {
    const parts = segment.split(LINE_JOIN_PLACEHOLDER);
    const { [position]: index } = indexes;
    const line = `${prefixes[index]}${spaces[position]}${parts.join('')}`;
    const sources = indexes.slice(position, position + parts.length).map((i) => lines[i]);

    position += parts.length;

    return { line, sources };
  });
};

/**
 * Join the lines of each image and link that span line breaks, like `![a\nb](c.png)` or
 * `[a](b\n"c")`, which Lexical would import as text, and the syntax would be escaped. The line
 * breaks in the alt text, the title and the text of a link with an image are replaced with a
 * placeholder, which `removeImportPlaceholders()` and the import turn back into line breaks. The
 * others in the parentheses are whitespace, so they’re replaced with a space, if one is needed.
 * A link text without an image is left to `splitMultilineFormatting()`. Code and HTML blocks, and
 * table rows, are left untouched.
 * @param {string} value Markdown string to process.
 * @returns {{ markdown: string, joinedLines: string[] }} Processed Markdown string, and the lines
 * that have been joined, as they were, at the index of each joined line.
 * @see https://spec.commonmark.org/0.31.2/#links
 * @see https://spec.commonmark.org/0.31.2/#images
 */
export const joinMultilineLinks = (value) => {
  /** @type {string[]} */
  const joinedLines = [];

  if (!value.includes('\n') || !/\]\(|!\[|<|\{:/.test(value)) {
    return { markdown: value, joinedLines };
  }

  const lines = value.split('\n');
  /** @type {string[]} */
  const output = [];
  let index = 0;

  /**
   * Process the lines from the current index to the given one, exclusive.
   * @param {number} end Index of the line to stop at.
   */
  const flush = (end) => {
    const part = lines.slice(index, end);
    const { prefixes, contents, paragraphs } = findParagraphs(part);

    // An HTML block can be in a blockquote or a list item as well
    const htmlBlockLines = findHtmlBlockLines(
      contents.map((content) => content.replace(LIST_MARKERS_REGEX, '')),
    );

    paragraphs.forEach(({ indexes, isCode }) => {
      if (
        indexes.length < 2 ||
        isCode ||
        indexes.some((i) => htmlBlockLines[i] || TABLE_ROW_REGEX.test(contents[i]))
      ) {
        output.push(...indexes.map((i) => part[i]));

        return;
      }

      joinParagraph(part, prefixes, contents, indexes).forEach(({ line, sources }) => {
        if (sources.length > 1) {
          joinedLines[output.length] = sources.join('\n');
        }

        output.push(line);
      });
    });
  };

  findCodeBlocks(lines).forEach(({ start, end }) => {
    flush(start);
    output.push(...lines.slice(start, end + 1));
    index = end + 1;
  });

  flush(lines.length);

  return { markdown: output.join('\n'), joinedLines };
};
