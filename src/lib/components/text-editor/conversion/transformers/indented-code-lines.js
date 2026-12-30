/**
 * Keeping the lines of the code blocks the editor has as text as they are; see
 * `findIndentedCode()`. No renderer reads what’s in them as long as they’re code, but an edit can
 * change that, like removing the block above, so they’re looked at once the whole Markdown is
 * there, and escaped like any other text if they’re no longer code.
 */

import {
  $isElementNode as isElementNode,
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $isTextNode as isTextNode,
} from 'lexical';

import { findIndentedCode } from '../markdown/indented-code.js';
import {
  CODE_BLANK_LINE_PLACEHOLDER,
  CODE_LINE_PLACEHOLDER,
  CODE_TAG_PLACEHOLDER,
} from '../placeholder-chars.js';
import { attachAttributeLists } from './attribute-list-marks.js';
import { getCacheKey, getOrCacheResult, withExportCache } from './export-cache.js';
import { ANY_MARK_REGEX, createMarkKey, writeMark } from './export-marks.js';
import { getImportedRawSyntax } from './raw-syntax-nodes.js';

/**
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * Key of the marks put before the code.
 */
const LINE_KEY = createMarkKey('\uFDD1');
/**
 * Regular expression to match a mark, capturing the `!` of code that may not be code for every
 * renderer, the `>` of such code in a nested blockquote, the `:` of such code in a definition, or
 * the `<` of a tag in such code, and the key of the node.
 */
const MARK_REGEX = new RegExp(writeMark(LINE_KEY, '([!<>:]?)-([^\uFDD1]*)'), 'g');
/**
 * Regular expression to match the mark of a tag.
 */
const TAG_MARK_REGEX = new RegExp(writeMark(LINE_KEY, '<-[^\uFDD1]*'), 'g');
/**
 * Regular expression to match the placeholders before a line of code.
 */
const CODE_LINE_PLACEHOLDERS_REGEX = new RegExp(`^${CODE_LINE_PLACEHOLDER}*`);
/**
 * Regular expression to match a line with nothing but a fence.
 */
const FENCE_LINE_REGEX = /^[ \t]*(?:`{3,}|~{3,})[ \t]*$/;
/**
 * How many times to look for the lines that are no longer code. Escaping a line rarely changes how
 * the others are read, so more than two are hardly ever needed.
 */
const MAX_PASSES = 10;
/**
 * Keys of the nodes that are no longer code in the content being exported.
 * @type {Set<string>}
 */
let formerCodeKeys = new Set();

/**
 * Check if the given node has a line imported from an indented code block.
 * @param {LexicalNode | null | undefined} node Node.
 * @returns {boolean} Result.
 */
const isImportedLine = (node) =>
  isTextNode(node) && !!getImportedRawSyntax(node)?.startsWith(CODE_LINE_PLACEHOLDER);

/**
 * Check if the given node has a line that may not be code for every renderer.
 * @param {TextNode} node Node with an imported line.
 * @returns {boolean} Result.
 */
const isUncertain = (node) =>
  !!getImportedRawSyntax(node)?.startsWith(CODE_LINE_PLACEHOLDER.repeat(2));

/**
 * Check if the only reason a line may not be code for every renderer is that it’s in a nested
 * blockquote.
 * @param {TextNode} node Node with an imported line.
 * @returns {boolean} Result.
 */
const isNested = (node) =>
  /** @type {RegExpMatchArray} */ (
    (getImportedRawSyntax(node) ?? '').match(CODE_LINE_PLACEHOLDERS_REGEX)
  )[0].length === 3;

/**
 * Check if a line is only code for a renderer that reads the definitions of kramdown.
 * @param {TextNode} node Node with an imported line.
 * @returns {boolean} Result.
 */
const isInDefinition = (node) =>
  !!getImportedRawSyntax(node)?.startsWith(CODE_LINE_PLACEHOLDER.repeat(4));

/**
 * Check if the given node has a tag imported from code that couldn’t be kept as a whole.
 * @param {TextNode} node Node.
 * @returns {boolean} Result.
 */
const isImportedTag = (node) => !!getImportedRawSyntax(node)?.includes(CODE_TAG_PLACEHOLDER);

/**
 * Get the keys of the text added to the lines of code in the given paragraph.
 * @param {ElementNode} paragraph Paragraph.
 * @returns {Set<string>} Keys.
 */
const getAddedTextKeys = (paragraph) => {
  /** @type {Set<string>} */
  const keys = new Set();
  let isLineStart = true;
  let isInCode = false;

  paragraph.getChildren().forEach((node) => {
    if (isLineBreakNode(node)) {
      isLineStart = true;

      return;
    }

    if (isLineStart) {
      isLineStart = false;
      isInCode = isImportedLine(node) && !isUncertain(/** @type {TextNode} */ (node));
    } else if (isInCode && isTextNode(node) && !node.getFormat() && !getImportedRawSyntax(node)) {
      keys.add(node.getKey());
    }
  });

  return keys;
};

/**
 * Check if the given text node is in an indented code block, where nothing is escaped. While the
 * content is exported, it’s one that is still code.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isInIndentedCode = (node) => {
  // A line break within the text, which only pasted content has, would end the line
  if (formerCodeKeys.has(node.getKey()) || /[\n\r]/.test(node.getTextContent())) {
    return false;
  }

  if (isImportedLine(node)) {
    return true;
  }

  const parent = node.getParent();

  return (
    isParagraphNode(parent) &&
    isImportedLine(parent.getFirstChild()) &&
    getOrCacheResult(getCacheKey('indented', parent.getKey()), () => getAddedTextKeys(parent)).has(
      node.getKey(),
    )
  );
};

/**
 * Check if the given text node is code for every renderer, so even what the user has typed into it
 * is inert.
 * @param {TextNode} node Text node in an indented code block.
 * @returns {boolean} Result.
 */
export const isCertainlyCode = (node) => !isUncertain(node);

/**
 * Check if the given text node was imported from an indented code block, but is no longer code.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isFormerCode = (node) => isImportedLine(node) && !isInIndentedCode(node);

/**
 * Check if the given text node has a tag that was imported from code, but is no longer in it.
 * @param {TextNode} node Text node.
 * @returns {boolean} Result.
 */
export const isFormerCodeTag = (node) => isImportedTag(node) && formerCodeKeys.has(node.getKey());

/**
 * Get the number of blank lines to add above the given code, as Lexical writes only one.
 * @param {TextNode} node Text node in an indented code block.
 * @returns {number} Number of blank lines.
 */
const getExtraBlankLines = (node) => {
  const paragraph = node.getParent();
  const previous = paragraph?.getPreviousSibling();
  const lastNode = isElementNode(previous) ? previous.getLastDescendant() : null;

  return !node.getPreviousSibling() && isParagraphNode(paragraph) && isImportedLine(lastNode)
    ? [.../** @type {string} */ (getImportedRawSyntax(node))].filter(
        (char) => char === CODE_BLANK_LINE_PLACEHOLDER,
      ).length
    : 0;
};

/**
 * Mark the code in the given node, to be looked at by {@link withIndentedCode}.
 * @param {TextNode} node Text node.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Marked Markdown.
 */
export const markCodeLine = (node, markdown) => {
  if (isInIndentedCode(node)) {
    const uncertainMark = (isInDefinition(node) && ':') || (isNested(node) ? '>' : '!');

    return [
      '\n'.repeat(getExtraBlankLines(node)),
      `${writeMark(LINE_KEY, `${isUncertain(node) ? uncertainMark : ''}-${node.getKey()}`)}${markdown}`,
    ].join('');
  }

  return isImportedTag(node) && !isFormerCodeTag(node)
    ? `${writeMark(LINE_KEY, `<-${node.getKey()}`)}${markdown}`
    : markdown;
};

/**
 * Find the marked code that wouldn’t be code.
 * @param {string} markdown Markdown with the marks.
 * @returns {string[]} Keys of the nodes.
 */
const findFormerCode = (markdown) => {
  const lines = attachAttributeLists(markdown).split('\n');
  const marks = lines.map((line) => [...line.matchAll(MARK_REGEX)]);

  const codeLines = findIndentedCode(
    // A tag would be escaped, so it’s text
    lines.map((line) => line.replace(TAG_MARK_REGEX, 'a').replace(ANY_MARK_REGEX, '')),
    {
      /**
       * Check if a line has a mark for the whole of it.
       * @param {number} index Index of the line.
       * @returns {boolean} Result.
       */
      isExpected: (index) => marks[index].some(([, mark]) => mark !== '<'),
      // The lines in one that the editor has as such aren’t marked
      hasCodeBlocks: false,
    },
  );

  return marks.flatMap((lineMarks, index) => {
    const {
      isCode,
      isCertain,
      isNested: isNestedCode,
      isInDefinition: isDefinitionCode,
    } = codeLines[index];

    // The block would go on without its closing fence, as the opening one isn’t escaped
    if (
      isCode &&
      !isDefinitionCode &&
      FENCE_LINE_REGEX.test(lines[index].replace(ANY_MARK_REGEX, ''))
    ) {
      return [];
    }

    // An edit can make fewer renderers read it as code
    return lineMarks
      .filter(
        ([, mark]) =>
          !(
            isCertain ||
            (mark === '>' ? isNestedCode : mark && isCode && (mark === ':' || !isDefinitionCode))
          ),
      )
      .map(([, , key]) => key);
  });
};

/**
 * Export the content with the lines of indented code blocks as they are, unless they’re no longer
 * code.
 * @param {() => string} callback Function to export the content with the marks.
 * @returns {string} Markdown without the marks.
 */
export const withIndentedCode = (callback) => {
  const previousKeys = formerCodeKeys;

  formerCodeKeys = new Set();

  try {
    let markdown = withExportCache(callback);

    for (let pass = 1; markdown.includes(LINE_KEY); pass += 1) {
      const keys =
        pass < MAX_PASSES
          ? findFormerCode(markdown)
          : [...markdown.matchAll(MARK_REGEX)].map(([, , key]) => key);

      if (!keys.length) {
        return markdown.replace(MARK_REGEX, '');
      }

      formerCodeKeys = new Set([...formerCodeKeys, ...keys]);
      markdown = withExportCache(callback);
    }

    return markdown;
  } finally {
    formerCodeKeys = previousKeys;
  }
};
