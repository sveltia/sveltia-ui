/**
 * Transformers for list items, based on Lexical’s, which lose some of what’s in a list on import:
 * the number a nested list starts at, and the lines that go on in an item after a blank line.
 */

import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import {
  ORDERED_LIST as LEXICAL_ORDERED_LIST,
  UNORDERED_LIST as LEXICAL_UNORDERED_LIST,
} from '@lexical/markdown';
import {
  createState,
  $getState as getState,
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $setState as setState,
} from 'lexical';

import { getColumn, getIndent } from '../markdown/columns.js';
import { endsInHtmlBlock } from '../markdown/html-lines.js';
import { ANY_MARK_REGEX } from './export-marks.js';
import { getContentMove, getMarkerColumn, $setItemIndent, $setListIndent } from './list-column.js';

/**
 * @import { ListItemNode, ListNode } from '@lexical/list';
 * @import { ElementTransformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode } from 'lexical';
 */

/**
 * Number of columns Lexical indents each level of a list by.
 */
const LEXICAL_INDENT = 4;
/**
 * Regular expression to match the marks at the start of a line.
 */
const LINE_MARKS_REGEX = new RegExp(`^(?:${ANY_MARK_REGEX.source})*`);

/**
 * Move a line in a list item along with its content. A line with less indentation wasn’t in the
 * item, or goes on in a paragraph.
 * @param {string} line Exported line.
 * @param {{ column: number, offset: number }} move Column the content started at, and number of
 * columns to move the line by.
 * @returns {string} Line.
 */
const moveLine = (line, { column, offset }) => {
  const [marks] = /** @type {RegExpMatchArray} */ (line.match(LINE_MARKS_REGEX));
  const text = line.slice(marks.length);
  const indent = getIndent(text);

  return !offset || !text.trim() || indent < column
    ? line
    : `${marks}${' '.repeat(indent + offset)}${text.replace(/^[ \t]+/, '')}`;
};

/**
 * Move the lines of a list item along with its content; see {@link moveLine}. Syntax over several
 * lines, like a code block in MDX, may have been moved already to fit in the item, as far as its
 * content starts at most; see `fitSyntaxSource()`. Only the rest is added then.
 * @param {string[]} lines Exported lines after the first one.
 * @param {ListItemNode} item List item.
 * @param {{ column: number, offset: number }} move Column the content started at, and number of
 * columns to move the lines by.
 * @returns {string[]} Lines.
 */
const moveLines = (lines, item, { column, offset }) => {
  const hasSyntax = item
    .getChildren()
    .some((child) => !isLineBreakNode(child) && child.getTextContent().includes('\n'));

  if (offset <= 0 || !hasSyntax) {
    return lines.map((line) => moveLine(line, { column, offset }));
  }

  /**
   * Original indentation of the lines by their text, in order.
   * @type {Map<string, number[]>}
   */
  const indents = new Map();

  item
    .getTextContent()
    .split('\n')
    .slice(1)
    .forEach((line) => {
      const text = line.trimStart();
      const list = indents.get(text) ?? [];

      list.push(getIndent(line));
      indents.set(text, list);
    });

  indents.forEach((list) => {
    list.reverse();
  });

  return lines.map((line) => {
    const text = line.replace(LINE_MARKS_REGEX, '');
    const indent = getIndent(text);
    const originalIndent = indents.get(text.trimStart())?.pop();

    // The fence of a code block that was after some text on the same line, or text with an escape
    if (originalIndent === undefined) {
      return indent < column + offset ? moveLine(line, { column, offset }) : line;
    }

    return originalIndent < column
      ? line
      : moveLine(line, { column: 0, offset: Math.max(originalIndent + offset - indent, 0) });
  });
};

/**
 * State of a nested list item that had no blank line above it in the imported Markdown, where an
 * HTML block can take it in.
 */
const tightItemState = createState('suiTightItem', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {boolean} Result.
   */
  parse: (value) => value === true,
});

/**
 * Check if the given node is a paragraph without any text, which Lexical has for a blank line while
 * it imports Markdown.
 * @param {LexicalNode | null} node Node.
 * @returns {boolean} Result.
 */
const isBlankLine = (node) =>
  isParagraphNode(node) && node.getChildrenSize() < 2 && !node.getTextContent().trim();

/**
 * Remove the blank lines between a list and the item just added to it. Lexical would otherwise take
 * the next line for a paragraph of its own, as it comes after a blank line, rather than for a part
 * of the item.
 * @param {LexicalNode[]} blankLines Empty paragraphs above the item, nearest first.
 * @returns {boolean} Whether any blank line has been removed.
 */
const $joinItem = (blankLines) => {
  const last = blankLines.at(0);

  // The item is in a list of its own if there’s anything after the blank lines
  if (!last || last.getNextSibling()) {
    return false;
  }

  blankLines.forEach((node) => {
    node.remove();
  });

  return true;
};

/**
 * Check if there has to be a blank line between two items of a list. An HTML block in the first
 * one would go on in one nested in it, unless it did so in the imported Markdown.
 * @param {string[]} lines Exported lines of the first item.
 * @param {ListItemNode} item First item.
 * @param {ListItemNode | undefined} nextItem Second item, if any.
 * @returns {boolean} Result.
 */
const needsBlankLine = (lines, item, nextItem) =>
  !!nextItem &&
  !getState(nextItem, tightItemState) &&
  nextItem.getIndent() > item.getIndent() &&
  lines.some((line) => line.includes('<')) &&
  endsInHtmlBlock(lines.map((line) => line.replace(ANY_MARK_REGEX, '')));

/**
 * Get the first item of a list that has a number, unlike one that only holds a nested list.
 * @param {ListNode} list List.
 * @returns {LexicalNode | null} Item.
 */
const findFirstItem = (list) => {
  let item = list.getFirstChild();

  while (isListItemNode(item) && isListNode(item.getFirstChild())) {
    item = item.getNextSibling();
  }

  return item;
};

/**
 * Create a transformer that imports a list item as CommonMark reads it.
 * @param {ElementTransformer} transformer Lexical’s transformer.
 * @returns {ElementTransformer} Transformer.
 */
export const createListTransformer = (transformer) => ({
  ...transformer,
  /**
   * Export a list. The items are moved to where they’re nested in the item above, and out of the
   * levels that are in no item. A blank line is only kept where it ends an HTML block.
   * @param {LexicalNode} listNode Node.
   * @param {(node: ElementNode) => string} exportChildren Function to export a node.
   * @returns {string | null} Markdown, or `null` if the node isn’t a list.
   */
  export: (listNode, exportChildren) => {
    /** @type {{ item: ListItemNode, lineCount: number }[]} */
    const items = [];

    const markdown = transformer.export(listNode, (item) => {
      const text = exportChildren(item);

      items.push({
        item: /** @type {ListItemNode} */ (item),
        lineCount: text.split('\n').length,
      });

      return text;
    });

    const moves = items.map(({ item, lineCount }) => {
      const indent = item.getIndent() * LEXICAL_INDENT;

      return {
        indent,
        lineCount,
        offset: getMarkerColumn(item) - indent,
        contentMove: getContentMove(item),
      };
    });

    if (!markdown || !items.length) {
      return markdown;
    }

    const lines = markdown.split('\n');
    let index = 0;

    return moves
      .flatMap(({ indent, lineCount, offset, contentMove }, itemIndex) => {
        const { item } = items[itemIndex];
        const [firstLine, ...nextLines] = lines.slice(index, index + lineCount);

        const itemLines = [
          `${' '.repeat(indent + offset)}${firstLine.slice(indent)}`,
          // The indentation of the next lines is a part of the text
          ...(contentMove
            ? moveLines(nextLines, item, contentMove)
            : nextLines.map((line) =>
                offset < 0 && line.startsWith(' '.repeat(-offset)) ? line.slice(-offset) : line,
              )),
        ];

        index += lineCount;

        return needsBlankLine(itemLines, item, items[itemIndex + 1]?.item)
          ? [...itemLines, '']
          : itemLines;
      })
      .join('\n');
  },
  /**
   * Replace the matched line with a list item.
   * @param {Parameters<ElementTransformer['replace']>} args Arguments.
   * @returns {boolean | void} `false` if the line isn’t a list item.
   */
  replace: (...args) => {
    const [paragraph, [child], match, isImport] = args;

    if (!isImport) {
      return transformer.replace(...args);
    }

    /** @type {LexicalNode[]} */
    const blankLines = [];
    let previous = paragraph.getPreviousSibling();

    while (previous && isBlankLine(previous)) {
      blankLines.push(previous);
      previous = previous.getPreviousSibling();
    }

    const result = transformer.replace(...args);
    const hadBlankLine = $joinItem(blankLines);
    const item = child?.getParent();
    const list = item?.getParent();

    if (!hadBlankLine && isListItemNode(item) && item.getIndent()) {
      setState(item, tightItemState, true);
    }

    const indent = getColumn(/** @type {RegExpMatchArray} */ (match[0].match(/^[ \t]*/))[0]);

    // The syntax in a nested item is moved on its own
    if (isListItemNode(item) && !item.getIndent()) {
      $setItemIndent(item, indent);
    }

    if (isListNode(list) && list.getFirstChild() === item && !isListItemNode(list.getParent())) {
      $setListIndent(list, indent);
    }

    // Otherwise, a nested list has the number of the list it’s in, and a list that starts with a
    // nested one has the number of that one
    if (isListNode(list) && list.getListType() === 'number' && findFirstItem(list) === item) {
      list.setStart(Number.parseInt(match[0].trim(), 10));
    }

    return result;
  },
});

/**
 * Transformer for bulleted list items; see {@link createListTransformer}.
 */
export const UNORDERED_LIST = createListTransformer(LEXICAL_UNORDERED_LIST);
/**
 * Transformer for numbered list items; see {@link createListTransformer}.
 */
export const ORDERED_LIST = createListTransformer(LEXICAL_ORDERED_LIST);
