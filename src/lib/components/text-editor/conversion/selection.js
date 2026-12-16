/**
 * Exporting the selected part of the editor content.
 */

import {
  $generateJSONFromSelectedNodes as generateJSONFromSelectedNodes,
  $generateNodesFromSerializedNodes as generateNodesFromSerializedNodes,
} from '@lexical/clipboard';
import {
  $isTableCellNode as isTableCellNode,
  $isTableSelection as isTableSelection,
} from '@lexical/table';
import {
  $descendantsMatching as descendantsMatching,
  $findMatchingParent as findMatchingParent,
} from '@lexical/utils';
import {
  $createParagraphNode as createParagraphNode,
  $getSelection as getSelection,
  $isElementNode as isElementNode,
  $isRangeSelection as isRangeSelection,
} from 'lexical';
import { $appendBlocks } from './blocks.js';
import { exportMarkdown } from './update.js';

/**
 * @import { Transformer } from '@lexical/markdown';
 * @import { BaseSelection, LexicalEditor, LexicalNode } from 'lexical';
 */

/**
 * Check if the selection is within a single block, such as a heading or a list item.
 * @param {BaseSelection} selection Selection.
 * @returns {boolean} Result. `false` if the selection starts or ends between the top-level blocks,
 * at the root, like when it covers a horizontal rule.
 */
const $isWithinBlock = (selection) => {
  if (!isRangeSelection(selection)) {
    return false;
  }

  const [anchorBlock, focusBlock] = [selection.anchor, selection.focus].map((point) =>
    findMatchingParent(point.getNode(), (node) => isElementNode(node) && !node.isInline()),
  );

  return !!anchorBlock && anchorBlock.is(focusBlock);
};

/**
 * Copy the selected nodes. Text selected within a single block, such as a heading or a list item,
 * comes without the block, even if it’s the whole text. Likewise, table cells selected together
 * come as their content, as part of a table may have no header, which Markdown requires. Call this
 * within an editor update.
 * @param {LexicalEditor} editor Editor instance.
 * @param {BaseSelection} selection Selection.
 * @returns {LexicalNode[]} New nodes.
 */
const $copySelectedNodes = (editor, selection) => {
  let nodes = generateNodesFromSerializedNodes(
    generateJSONFromSelectedNodes(editor, selection).nodes,
  );

  if (isTableSelection(selection)) {
    return descendantsMatching(nodes, isTableCellNode).flatMap((cell) => cell.getChildren());
  }

  if ($isWithinBlock(selection)) {
    // A heading always comes with its text, and so does a list item if the whole text is selected
    while (nodes.length === 1 && isElementNode(nodes[0]) && !nodes[0].isInline()) {
      nodes = nodes[0].getChildren();
    }
  }

  return nodes;
};

/**
 * Convert the selected content to Markdown, with the formatting. Call this within an editor update.
 * Text selected within a single block, such as a heading or a list item, is converted without the
 * syntax of the block.
 *
 * The selected nodes are copied and exported like the whole content is, instead of using Lexical’s
 * `$convertSelectionToMarkdownString()`, as a transformer isn’t told what part of a node is
 * selected: ours would export a partly selected text node as a whole.
 * @param {LexicalEditor} editor Editor instance.
 * @param {Transformer[]} enabledTransformers Enabled Markdown transformers.
 * @returns {string} Markdown. An empty string if nothing is selected.
 */
export const $exportSelectedMarkdown = (editor, enabledTransformers) => {
  const selection = getSelection();

  if (!selection || selection.isCollapsed()) {
    return '';
  }

  // Never attached to the root, so it’s discarded at the end of the update
  const container = createParagraphNode();

  $appendBlocks(container, $copySelectedNodes(editor, selection));

  return exportMarkdown(enabledTransformers, container);
};
