/**
 * Keyboard shortcuts to move blocks: Alt+Up and Alt+Down move the blocks in the selection. Within a
 * code block, they move lines instead.
 */

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import {
  $addUpdateTag as addUpdateTag,
  COMMAND_PRIORITY_CRITICAL,
  $getSelection as getSelection,
  $isRangeSelection as isRangeSelection,
  HISTORY_PUSH_TAG,
  KEY_DOWN_COMMAND,
} from 'lexical';
import { $moveSelectedBlocks as moveSelectedBlocks } from './block-move.js';

/**
 * @import { LexicalEditor, LexicalNode } from 'lexical';
 */

/**
 * Get the code block holding the given node.
 * @param {LexicalNode | null} node Node.
 * @returns {LexicalNode | null} Code block, if the node is in one.
 */
const getCodeBlock = (node) => (!node || isCodeNode(node) ? node : getCodeBlock(node.getParent()));

/**
 * Check whether the selection is within one code block.
 * @returns {boolean} Result.
 */
const isSelectionInCodeBlock = () => {
  const selection = getSelection();

  if (!isRangeSelection(selection)) {
    return false;
  }

  const block = getCodeBlock(selection.anchor.getNode());

  return !!block && block.is(getCodeBlock(selection.focus.getNode()));
};

/**
 * Move the blocks in the selection with Alt+Up or Alt+Down.
 * @param {LexicalEditor} editor Editor.
 * @returns {() => void} Function to remove the shortcuts.
 */
export const registerBlockShortcuts = (editor) =>
  editor.registerCommand(
    KEY_DOWN_COMMAND,
    (event) => {
      const { key, altKey, ctrlKey, metaKey, shiftKey, target } = event;

      // Leave the keys pressed in a field of an editor component alone
      if (
        !['ArrowUp', 'ArrowDown'].includes(key) ||
        !altKey ||
        ctrlKey ||
        metaKey ||
        shiftKey ||
        target !== editor.getRootElement() ||
        // Lexical moves the lines of a code block with these keys
        isSelectionInCodeBlock()
      ) {
        return false;
      }

      // A command listener is called within an update, which this adds to
      addUpdateTag(HISTORY_PUSH_TAG);

      const movedKey = moveSelectedBlocks(key === 'ArrowUp' ? -1 : 1);

      if (!movedKey) {
        return false;
      }

      event.preventDefault();
      // Keep the moved block in view
      window.requestAnimationFrame(() => {
        editor.getElementByKey(movedKey)?.scrollIntoView({ block: 'nearest' });
      });

      return true;
    },
    COMMAND_PRIORITY_CRITICAL,
  );
