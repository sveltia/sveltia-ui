import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { CODE as LEXICAL_CODE } from '@lexical/markdown';
import { $isTextNode as isTextNode } from 'lexical';

import { hasUnsafeLink } from '../link-safety.js';
import { hasActiveAttributeList } from '../markdown/attribute-lists.js';
import { interruptsParagraph } from '../markdown/block-structure.js';
import { getCodeBlocks, parseOpeningFence } from '../markdown/code-blocks.js';
import { CODE_LINE_PLACEHOLDER, INFO_BACKTICK } from '../placeholder-chars.js';
import { isPlainLanguage } from '../../shiki/engine.js';
import { FOOTNOTE_COLUMN, getColumn, getItemColumn } from '../markdown/columns.js';
import { LIST_MARKER, LOOSE_FOOTNOTE_LABEL } from '../markdown/syntax.js';
import { getCodeSource, setCodeSource } from './code-source.js';
import { markCode } from './html-code.js';
import { getCodeIndent } from './list-column.js';

/**
 * @import { MultilineElementTransformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode } from 'lexical';
 * @import { CodeNode } from '@lexical/code-core';
 * @import { OpeningFence } from '../markdown/code-blocks.js';
 * @import { CodeSource } from './code-source.js';
 */

/**
 * Check if the given line is within a code block starting in a list item, after its opening fence,
 * like `- ~~~`.
 * @param {string[]} lines Lines of the Markdown.
 * @param {number} index Index of the line.
 * @returns {boolean} Result.
 */
const isInListItemCodeBlock = (lines, index) =>
  // Lexical passes the same array of lines for every fence line of an import, so the lines are only
  // scanned once per import rather than once per fence line
  getCodeBlocks(lines).some(
    ({ start, end }) => start < index && index <= end && !/^[ \t]*[`~]/.test(lines[start]),
  );

/**
 * Regular expression to match the marker of a list item, capturing the whitespace before it.
 */
const LIST_ITEM_START_REGEX = new RegExp(`^([ \\t]*)${LIST_MARKER}(?:[ \\t]+(?=\\S)|[ \\t]*$)`);
/**
 * Regular expression to match the label of a footnote or the marker of a definition of kramdown,
 * with the whitespace after it.
 */
const NOTE_START_REGEX = new RegExp(`^(?:${LOOSE_FOOTNOTE_LABEL}|:(?=[ \\t]))[ \\t]*`);
/**
 * How many lines to look back for the list items a code block is in.
 */
const MAX_LIST_LINES = 1000;

/**
 * Find what the code block starting at the given line is in: the number of list items, which it’s
 * indented to the content of each of, or a footnote or a definition.
 * @param {string[]} lines Lines of the Markdown.
 * @param {number} startIndex Index of the line with the opening fence.
 * @param {string} indent Whitespace before the fence.
 * @returns {Pick<CodeSource, 'listDepth' | 'isInNote'>} Containers.
 */
const findContainers = (lines, startIndex, indent) => {
  // Column the content of the next item can start at
  let limit = getColumn(indent);
  let depth = 0;

  for (
    let index = startIndex - 1;
    limit > 0 && index >= Math.max(0, startIndex - MAX_LIST_LINES);
    index -= 1
  ) {
    const line = lines[index];
    const [note] = line.match(NOTE_START_REGEX) ?? [];
    const noteColumn = note?.startsWith('[') ? FOOTNOTE_COLUMN : getColumn(note ?? '');

    if (note && noteColumn <= limit) {
      return { listDepth: depth, isInNote: !depth };
    }

    const [marker, space] = line.match(LIST_ITEM_START_REGEX) ?? [];

    if (marker !== undefined) {
      const markerEnd = getColumn(marker.trimEnd());
      const textColumn = getColumn(marker);

      if (getItemColumn(markerEnd, textColumn, marker === line) <= limit) {
        depth += 1;
        limit = getColumn(space);
      }
    } else if (
      // The line of an indented code block starts with a placeholder
      !line.startsWith(CODE_LINE_PLACEHOLDER) &&
      /^\S/.test(line) &&
      (!lines[index - 1]?.trim() || interruptsParagraph(line))
    ) {
      // A block outside a list, unlike a line that goes on in the paragraph of an item
      return { listDepth: 0, isInNote: false };
    }
  }

  return { listDepth: limit > 3 ? 0 : depth, isInNote: false };
};

/**
 * Check if the given code has a link or an attribute list that would run a script if it were read
 * as Markdown.
 * @param {string} code Code.
 * @returns {boolean} Result.
 */
const isActiveInMarkdown = (code) =>
  hasUnsafeLink(code) || hasActiveAttributeList(code) || /\]:\s*\S/.test(code);

/**
 * Check if the given code would be read as Markdown with something that can run a script in it by
 * the default parser of kramdown, if it’s in a code block with a backtick fence. The parser takes
 * the backticks for a code span, which can’t have a blank line.
 * @param {string} code Code.
 * @returns {boolean} Result.
 */
const needsTildeFence = (code) =>
  /\n[ \t]*\n/.test(code) && (/<[^\s\d<=]/.test(code) || isActiveInMarkdown(code));

/**
 * Give a pasted code block a fence of tildes if it needs one; see {@link needsTildeFence}. The
 * fence isn’t known to work on the site, unlike that of a code block in its content.
 * @param {CodeNode} node Code block.
 */
export const $fixPastedFence = (node) => {
  const source = getCodeSource(node);

  if (source?.fence.startsWith('`') && needsTildeFence(node.getTextContent())) {
    setCodeSource(node, { ...source, fence: '~'.repeat(source.fence.length) });
  }
};

/**
 * Get the fence and the info string of a code block to be exported.
 * @param {CodeNode} node Code block.
 * @returns {{ fence: string, info: string }} Opening fence and info string.
 */
const getOpening = (node) => {
  const source = getCodeSource(node);
  // Pasted content can have anything as the language, like a line break that ends the fence, or
  // whitespace, after which kramdown no longer reads it as one
  const [language] = (node.getLanguage() ?? '').replaceAll('`', '').trim().split(/\s+/);

  if (!source) {
    return {
      fence: needsTildeFence(node.getTextContent()) ? '~~~' : '```',
      info: language.replace(/^~+/, ''),
    };
  }

  const { fence, info, meta } = source;

  // A code block without a language gets the default one in the editor
  const isUnchanged = source.language
    ? source.language === node.getLanguage()
    : isPlainLanguage(language);

  return {
    fence,
    info: isUnchanged ? info : [language, meta].filter(Boolean).join(' '),
  };
};

/**
 * Make a fence longer than any that would close the code block in the given code.
 * @param {string} fence Fence.
 * @param {string} code Code.
 * @returns {string} Fence.
 */
const extendFence = (fence, code) => {
  // Not `Math.max(...lengths)`, which would exceed the maximum number of arguments with many runs
  const longestRun = (
    code.match(fence.startsWith('~') ? /(?<=^ {0,3})~{3,}/gm : /`{3,}/g) ?? []
  ).reduce((max, run) => Math.max(max, run.length), 0);

  return longestRun < fence.length ? fence : fence[0].repeat(longestRun + 1);
};

/**
 * Code block transformer that, unlike Lexical’s, doesn’t take a line with a backtick after the
 * opening backtick fence for a code block. In CommonMark, the info string of a backtick fence
 * can’t contain a backtick, so such a line is a paragraph starting with inline code, like a code
 * span of three backticks, which the editor exports with a fence of four backticks. Lexical would
 * turn it into a code block the next time the Markdown is read. It also reads the info string as
 * CommonMark does when Lexical doesn’t: the language after spaces, and anything else, like the
 * metadata of a code block without a closing fence, or a class in braces, which Lexical would add
 * to the code. It keeps the blank lines at the end of the code as well, which Lexical removes.
 * Last, it exports the fence and the info string as they were written, in the list item they were
 * in; see {@link CodeSource}. The rest is Lexical’s.
 * @type {MultilineElementTransformer}
 * @see https://spec.commonmark.org/0.31.2/#fenced-code-blocks.
 */
export const CODE = {
  ...LEXICAL_CODE,
  /**
   * Export a code block.
   * @param {LexicalNode} node Node.
   * @returns {string | null} Markdown, or `null` if the node isn’t a code block.
   */
  export: (node) => {
    if (!isCodeNode(node)) {
      return null;
    }

    const code = node.getTextContent();
    const { fence: openingFence, info } = getOpening(node);
    const fence = extendFence(openingFence, code);
    const markdown = [`${fence}${info}`, ...(code ? [code] : []), fence].join('\n');
    const indent = getCodeIndent(node);

    return markCode(node, indent ? markdown.replace(/^(?=.)/gm, indent) : markdown);
  },
  /**
   * Import a code block, starting with the given opening fence.
   * @param {object} args Arguments.
   * @param {string[]} args.lines Lines of the Markdown.
   * @param {ElementNode} args.rootNode Node to append the code block to.
   * @param {number} args.startLineIndex Index of the line with the opening fence.
   * @param {RegExpMatchArray} args.startMatch Match of the opening fence.
   * @param {MultilineElementTransformer} args.transformer This transformer.
   * @returns {[boolean, number] | null | undefined} Whether the code block has been imported, and
   * the index of its last line.
   */
  handleImportAfterStartMatch: ({ lines, startLineIndex, ...args }) => {
    // The editor doesn’t support a code block in a list item, like `- ~~~`, whose lines are
    // imported as the text of the item. Its closing fence, indented to the content of the item,
    // or a fence within it is part of that text, not the opening fence of another code block
    if (isInListItemCodeBlock(lines, startLineIndex)) {
      return null;
    }

    const line = lines[startLineIndex];

    // The language runs to the next whitespace, unlike Lexical’s; see `parseOpeningFence()`
    const { indent, fence, info, language, meta, tildeCount, match } = /** @type {OpeningFence} */ (
      parseOpeningFence(line)
    );

    // Lexical takes what’s after the match as metadata only if there’s a language and a closing
    // fence, or as code otherwise, so give it the whole line as the match
    const startMatch = /** @type {RegExpMatchArray} */ (
      Object.assign([line, match[1], language], { index: 0, input: line })
    );

    const { end, closed: isClosed } = getCodeBlocks(lines).find(
      ({ start }) => start === startLineIndex,
    ) ?? { end: lines.length - 1, closed: false };

    const codeLines = lines.slice(startLineIndex + 1, isClosed ? end : end + 1);

    // Lexical looks for the closing fence by itself, and takes one that is indented too much, so
    // only give it the code block, with any fence in the code hidden
    const result = LEXICAL_CODE.handleImportAfterStartMatch?.({
      ...args,
      lines: [
        line,
        ...codeLines.map((codeLine) => codeLine.replace(/^[ \t]*`{3,}$/, `$&${INFO_BACKTICK}`)),
        ...(isClosed ? [fence] : []),
      ],
      startLineIndex: 0,
      startMatch,
    });

    const codeNode = args.rootNode.getLastChild();
    const textNodes = isCodeNode(codeNode) ? codeNode.getChildren().filter(isTextNode) : [];

    textNodes.forEach((textNode) => {
      const text = textNode.getTextContent();

      if (text.includes(INFO_BACKTICK)) {
        textNode.setTextContent(text.replaceAll(INFO_BACKTICK, ''));
      }
    });

    if (result?.[0] && isCodeNode(codeNode)) {
      setCodeSource(codeNode, {
        fence: tildeCount ? '~'.repeat(tildeCount) : fence,
        info: info.trimEnd().replaceAll(INFO_BACKTICK, '`'),
        language: language ?? '',
        meta: meta.replaceAll(INFO_BACKTICK, '`'),
        indent,
        ...findContainers(lines, startLineIndex, indent),
      });
    }

    // Lexical removes the blank lines at the end of the code, which are part of it in CommonMark,
    // so add them back, unless the code is blank. Those of a code block without a closing fence
    // are left out, as they’re rather the end of the document
    if (isClosed) {
      const blankLineCount =
        codeLines.length - codeLines.findLastIndex((codeLine) => !!codeLine) - 1;

      const textNode = textNodes.at(-1);

      if (blankLineCount && textNode && textNode.getTextContent()) {
        textNode.setTextContent(`${textNode.getTextContent()}${'\n'.repeat(blankLineCount)}`);
      }
    }

    return result && [result[0], end];
  },
  regExpStart: new RegExp(`${LEXICAL_CODE.regExpStart.source}(?=[^\`]*$)`),
};
