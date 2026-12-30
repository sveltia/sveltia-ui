/**
 * Plumbing shared by the small floating buttons positioned against the editor.
 */

import { on } from 'svelte/events';
import { mergeUnregisters } from '../utils.js';

/**
 * @import { LexicalEditor } from 'lexical';
 */

/**
 * Follow the editor root, to move a button positioned against its content when the content is
 * scrolled, as it is in fullscreen mode or within a wide table, or the editor is resized.
 * @param {LexicalEditor} editor Editor.
 * @param {() => void} onResize Called when the root is resized.
 * @param {() => void} onScroll Called when the root, or anything in it, is scrolled.
 * @returns {() => void} Cleanup handler.
 */
export const followRoot = (editor, onResize, onScroll) =>
  editor.registerRootListener((root) => {
    if (!root) {
      return undefined;
    }

    const resizeObserver = new ResizeObserver(onResize);

    resizeObserver.observe(root);

    return mergeUnregisters(on(root, 'scroll', onScroll, { capture: true }), () => {
      resizeObserver.disconnect();
    });
  });

/**
 * Follow the window size and the focus, to move and show or hide a floating button. The focus is
 * checked once it has settled, because while it moves, it’s on `<body>` for a moment.
 * @param {() => void} onResize Called when the window is resized.
 * @param {() => void} checkFocus Called after the focus has moved and settled.
 * @returns {() => void} Cleanup handler, which also cancels a pending focus check.
 */
export const followWindow = (onResize, checkFocus) => {
  /**
   * Timer to check the focus once it has settled.
   * @type {number | undefined}
   */
  let focusTimer;

  /**
   * Check the focus later, dropping a check that is still pending.
   */
  const updateFocus = () => {
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(checkFocus);
  };

  return mergeUnregisters(
    () => {
      window.clearTimeout(focusTimer);
    },
    on(window, 'resize', onResize),
    on(document, 'focusin', updateFocus),
    on(document, 'focusout', updateFocus),
  );
};
