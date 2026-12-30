/**
 * Working around two bugs of the Markdown parser (micromark). A tag on its own line can’t start
 * an HTML block right after a paragraph, but the parser takes it for one if the line goes on with
 * the paragraph of a blockquote or a list item without its marker or indentation. For example, all
 * of `> a`, `<b>` and `    <i>` is in the paragraph, but the parser takes the last line for code.
 * Also, what can’t interrupt a paragraph, like a list that starts with 2, can’t be right below
 * indented code for the parser either, though it can.
 */

import { fromMarkdown } from 'mdast-util-from-markdown';

import { getBlockquoteLevel } from '../markdown/syntax.js';

/**
 * @import { TreeNode } from './inventory.js';
 */

/**
 * Character put before a misread tag, so the line no longer starts with it. It’s never in text, and
 * the parser takes it for a letter.
 */
const TEXT_MARK = '\uFFFE';
/**
 * The most times to read the same Markdown. Fixing one paragraph can reveal another, but hardly
 * ever more than once.
 */
const MAX_COUNT = 10;
/**
 * Number of lines of a paragraph to read at first. Hardly any is longer.
 */
const LINE_COUNT = 20;
/**
 * Regular expression to match a line that ends the paragraph before it: a blank one, or one that
 * starts a blockquote, a list item or a footnote.
 */
const PARAGRAPH_END_REGEX = /^(?:$|>|[*+-](?:\s|$)|\d+[.)]|\[\^)/;

/**
 * Find the tags at the start of a line in the rest of a paragraph.
 * @param {string} markdown Markdown.
 * @param {number} lineStart Offset of the first line, which starts with a misread tag.
 * @param {number} depth How many quotes the line is in, going by its markers.
 * @returns {{ offsets: number[], end: number }} Offsets of the tags, and of the end of the
 * paragraph. There are none if the first tag can start an HTML block after a paragraph, which the
 * parser reads right on its own.
 */
const findParagraphTags = (markdown, lineStart, depth) => {
  // The indentation can be that of a list item, so none of it counts. If a line then seems to end
  // the paragraph, but doesn’t, the tags after it are found the next time
  const markerRegex = new RegExp(`^(?:[ \\t]*>){0,${depth}}[ \\t]*`);
  /** @type {{ start: number, text: string }[]} */
  const lines = [];
  let lineCount = 0;
  let maxCount = LINE_COUNT;
  let nextStart = lineStart;

  // Anything else, like a heading, ends the paragraph too, so only read more if it goes on
  do {
    while (nextStart < markdown.length && lines.length < maxCount) {
      const lineEnd = markdown.indexOf('\n', nextStart);
      const end = lineEnd === -1 ? markdown.length : lineEnd;
      const line = markdown.slice(nextStart, end);
      const text = line.replace(markerRegex, '');

      if (PARAGRAPH_END_REGEX.test(text)) {
        break;
      }

      lines.push({ start: nextStart + line.length - text.length, text });
      nextStart = end + 1;
    }

    // Without a blockquote or a list item, the parser reads it right, other than a line of `=`,
    // which makes no heading there
    const [{ position }] = fromMarkdown(
      ['a', ...lines.map(({ text }) => text.replace(/^=(?==*[ \t]*$)/, 'a'))].join('\n'),
    ).children;

    lineCount = (position?.end.line ?? 1) - 1;
    maxCount *= 4;
  } while (lineCount === lines.length && lines.length === maxCount / 4);

  const paragraphLines = lines.slice(0, lineCount);
  const { start: lastStart = 0, text: lastText = '' } = paragraphLines.at(-1) ?? {};

  return {
    offsets: paragraphLines.filter(({ text }) => text.startsWith('<')).map(({ start }) => start),
    end: lastStart + lastText.length,
  };
};

/**
 * Find the HTML blocks right after a paragraph that can’t be there.
 * @param {TreeNode} tree Syntax tree.
 * @param {string} markdown Markdown.
 * @returns {number[]} Offsets in order.
 */
const findMisreadTags = (tree, markdown) => {
  /** @type {number[]} */
  const offsets = [];
  /**
   * End of each paragraph.
   * @type {number[]}
   */
  const paragraphEnds = [];
  /** @type {{ offset: number, isAfterParagraph: boolean }[]} */
  const blocks = [];
  const nodes = [tree];

  // The nodes added are visited as well
  for (let index = 0; index < nodes.length; index += 1) {
    nodes[index].children?.forEach((node, childIndex, siblings) => {
      if (node.type === 'paragraph' && node.position) {
        paragraphEnds.push(node.position.end.offset);
      } else if (node.type === 'html' && node.position && nodes[index].type !== 'paragraph') {
        blocks.push({
          offset: node.position.start.offset,
          isAfterParagraph: siblings[childIndex - 1]?.type === 'paragraph',
        });
      }

      nodes.push(node);
    });
  }

  const paragraphEndLines = new Set(
    paragraphEnds.map((offset) => {
      const end = markdown.indexOf('\n', offset);

      return end === -1 ? markdown.length : end;
    }),
  );

  let paragraphEnd = 0;

  blocks
    .sort((a, b) => a.offset - b.offset)
    .forEach(({ offset, isAfterParagraph }) => {
      const lineStart = markdown.lastIndexOf('\n', offset - 1) + 1;
      const prefix = markdown.slice(lineStart, offset);

      if (
        offset >= paragraphEnd &&
        paragraphEndLines.has(lineStart - 1) &&
        // Otherwise, the block is the first one in a blockquote or a list item
        (isAfterParagraph || !prefix.trim())
      ) {
        const tags = findParagraphTags(markdown, lineStart, getBlockquoteLevel(prefix));

        // The tags on the lines after it would be misread next
        offsets.push(...tags.offsets);
        paragraphEnd = tags.end;
      }
    });

  return offsets;
};

/**
 * Regular expression to match the start of a list item.
 */
const ITEM_REGEX = /(?:[*+-]|\d{1,9}[.)])(?:[ \t\n]|$)/y;

/**
 * Find the lists below indented code that are misread as a paragraph.
 * @param {TreeNode} tree Syntax tree.
 * @param {string} markdown Markdown.
 * @returns {{ offset: number, text: string }[]} Offsets, and the lines to insert there: a thematic
 * break, below which the parser reads the list right.
 */
const findMisreadLists = (tree, markdown) => {
  const nodes = [tree];
  /** @type {{ offset: number, text: string }[]} */
  const lines = [];

  // The nodes added are visited as well
  for (let index = 0; index < nodes.length; index += 1) {
    nodes[index].children?.forEach((node, childIndex, siblings) => {
      nodes.push(node);

      if (node.type === 'paragraph' && node.position && siblings[childIndex - 1]?.type === 'code') {
        const { offset } = node.position.start;

        ITEM_REGEX.lastIndex = offset;

        if (ITEM_REGEX.test(markdown)) {
          const lineStart = markdown.lastIndexOf('\n', offset - 1) + 1;

          lines.push({ offset: lineStart, text: `${markdown.slice(lineStart, offset)}***\n` });
        }
      }
    });
  }

  return lines;
};

/**
 * Parse Markdown with the misread tags read as a part of the paragraph they’re in, and the lists
 * below indented code as such.
 * @param {string} markdown Markdown.
 * @param {(markdown: string) => any} parse Function to parse Markdown.
 * @returns {{ tree: any, markdown: string }} Syntax tree, and the Markdown its positions are for,
 * which has a mark before each misread tag and a line before each misread list. Use
 * {@link removeTextMarks} on any text taken from it.
 */
export const parseWithTagFix = (markdown, parse) => {
  /**
   * Read the Markdown again as long as there are misread tags.
   * @param {string} source Markdown.
   * @param {number} count How many times it has been read.
   * @returns {{ tree: any, markdown: string }} Result.
   */
  const read = (source, count) => {
    const tree = parse(source);

    const changes =
      count < MAX_COUNT
        ? [
            ...findMisreadTags(tree, source).map((offset) => ({ offset, text: TEXT_MARK })),
            ...findMisreadLists(tree, source),
          ].sort((a, b) => a.offset - b.offset)
        : [];

    if (!changes.length) {
      return { tree, markdown: source };
    }

    let position = 0;
    let result = '';

    changes.forEach(({ offset, text }) => {
      result += source.slice(position, offset) + text;
      position = offset;
    });

    return read(result + source.slice(position), count + 1);
  };

  return read(markdown.replaceAll(TEXT_MARK, '\uFFFD').replace(/\r\n?/g, '\n'), 1);
};

/**
 * Remove the marks added with {@link parseWithTagFix}.
 * @param {string} text Text.
 * @returns {string} Text without the marks.
 */
export const removeTextMarks = (text) => text.replaceAll(TEXT_MARK, '');
