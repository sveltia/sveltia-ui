/**
 * Transformers for list items, based on Lexical’s, which lose some of what’s in a list on import:
 * the number a nested list starts at, and the lines that go on in an item after a blank line.
 */

import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import {
  ORDERED_LIST as LEXICAL_ORDERED_LIST,
  UNORDERED_LIST as LEXICAL_UNORDERED_LIST,
} from '@lexical/markdown';
import { $isParagraphNode as isParagraphNode } from 'lexical';

import { getMarkerColumn } from './list-column.js';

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
 * @param {LexicalNode[]} blankLines Empty paragraphs before the line of the item, nearest first.
 */
const $joinItem = (blankLines) => {
  const last = blankLines.at(0);

  // The item is in a list of its own if there’s anything after the blank lines
  if (last && !last.getNextSibling()) {
    blankLines.forEach((node) => {
      node.remove();
    });
  }
};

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
   * levels that are in no item.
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

      return { indent, lineCount, offset: getMarkerColumn(item) - indent };
    });

    if (!markdown || moves.every(({ offset }) => !offset)) {
      return markdown;
    }

    const lines = markdown.split('\n');
    let index = 0;

    return moves
      .flatMap(({ indent, lineCount, offset }) => {
        const itemLines = lines.slice(index, index + lineCount);

        index += lineCount;

        return itemLines.map((line, lineIndex) => {
          if (!lineIndex) {
            return `${' '.repeat(indent + offset)}${line.slice(indent)}`;
          }

          // The indentation of the next lines is a part of the text
          return offset < 0 && line.startsWith(' '.repeat(-offset)) ? line.slice(-offset) : line;
        });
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

    $joinItem(blankLines);

    const item = child?.getParent();
    const list = item?.getParent();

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
