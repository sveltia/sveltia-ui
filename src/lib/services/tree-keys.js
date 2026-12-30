/**
 * Keyboard logic behind the `tree` composite widget, kept apart from the `Tree` class so it can be
 * tested without rendering anything. It follows the APG’s Tree View pattern.
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/treeview/#keyboardinteraction
 */

import { getArrowKeys } from './navigation.js';

/**
 * What a key pressed on a tree item does.
 * - `select-all`: Ctrl/Cmd+A selects all the displayed items of a multi-select tree.
 * - `click`: Enter clicks the item.
 * - `select`: Space selects the item of a single-select tree.
 * - `toggle-select`: Space toggles the item of a multi-select tree.
 * - `select-range`: Shift+Space selects from the anchor to the item of a multi-select tree.
 * - `focus-previous`, `focus-next`: an Up or Down arrow key moves the focus.
 * - `extend-previous`, `extend-next`: with Shift on a multi-select tree, it also toggles the
 * selection of the newly focused item.
 * - `expand`: the forward arrow key expands a collapsed parent.
 * - `focus-child`: it moves into an expanded one.
 * - `collapse`: the backward arrow key collapses an expanded parent.
 * - `focus-parent`: it moves out of anything else.
 * - `focus-first`, `focus-last`: Home and End.
 * - `expand-siblings`: `*` expands all the parents at the level of the item.
 * @typedef {'select-all' | 'click' | 'select' | 'toggle-select' | 'select-range' |
 * 'focus-previous' | 'focus-next' | 'extend-previous' | 'extend-next' | 'expand' | 'focus-child' |
 * 'collapse' | 'focus-parent' | 'focus-first' | 'focus-last' | 'expand-siblings'} TreeKeyAction
 */

/**
 * @typedef {object} TreeKeyResult
 * @property {TreeKeyAction} [action] What to do, if anything. Without one, a printable key is left
 * to the type-ahead search.
 * @property {boolean} preventDefault Whether to prevent the default browser behavior.
 */

/**
 * Get what a key pressed on a tree item does. Keys with Alt are left to the caller to rule out.
 * @param {object} args Arguments.
 * @param {string} args.key Key.
 * @param {boolean} args.ctrlKey Whether Control is pressed.
 * @param {boolean} args.metaKey Whether Meta is pressed.
 * @param {boolean} args.shiftKey Whether Shift is pressed.
 * @param {boolean} args.multi Whether more than one item can be selected.
 * @param {boolean} args.rtl Whether the layout is right-to-left, which swaps the Left and Right
 * arrow keys.
 * @param {boolean} args.isParent Whether the current item is a parent node.
 * @param {boolean} args.expanded Whether the current item is expanded.
 * @returns {TreeKeyResult} Result.
 */
export const getTreeKeyAction = ({
  key,
  ctrlKey,
  metaKey,
  shiftKey,
  multi,
  rtl,
  isParent,
  expanded,
}) => {
  // Other shortcuts belong to the browser or the app, as does Ctrl/Cmd+A on a single-select tree
  if (ctrlKey || metaKey) {
    return key === 'a' && multi
      ? { action: 'select-all', preventDefault: true }
      : { preventDefault: false };
  }

  const { prevKey: backwardKey, nextKey: forwardKey } = getArrowKeys('horizontal', rtl);

  switch (key) {
    case 'Enter':
      return { action: 'click', preventDefault: true };
    case ' ':
      if (!multi) {
        return { action: 'select', preventDefault: true };
      }

      return { action: shiftKey ? 'select-range' : 'toggle-select', preventDefault: true };
    case 'ArrowUp':
      return {
        action: multi && shiftKey ? 'extend-previous' : 'focus-previous',
        preventDefault: true,
      };
    case 'ArrowDown':
      return { action: multi && shiftKey ? 'extend-next' : 'focus-next', preventDefault: true };
    case forwardKey:
      // There is nothing to do on a leaf node, but the key still must not scroll the page
      if (!isParent) {
        return { preventDefault: true };
      }

      return { action: expanded ? 'focus-child' : 'expand', preventDefault: true };
    case backwardKey:
      return { action: isParent && expanded ? 'collapse' : 'focus-parent', preventDefault: true };
    case 'Home':
      return { action: 'focus-first', preventDefault: true };
    case 'End':
      return { action: 'focus-last', preventDefault: true };
    case '*':
      return { action: 'expand-siblings', preventDefault: true };
    default:
      return { preventDefault: false };
  }
};
