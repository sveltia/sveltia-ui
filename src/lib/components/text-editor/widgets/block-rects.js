/**
 * Measuring the blocks of an editor, and placing the block handle, for it and for dragging.
 */

/**
 * @import { LexicalEditor } from 'lexical';
 */

/**
 * Get the rectangles of the given top-level blocks, relative to the viewport.
 * @param {LexicalEditor | undefined} editor Editor.
 * @param {string[]} keys Node keys.
 * @returns {DOMRect[]} Rectangles, in the order of the keys.
 */
export const getBlockRects = (editor, keys) =>
  keys.map(
    (key) =>
      /** @type {HTMLElement} */ (editor?.getElementByKey(key))?.getBoundingClientRect() ??
      new DOMRect(),
  );

/**
 * Get the rectangle of an element relative to another one.
 * @param {Element} origin Element whose top left corner is the origin.
 * @param {Element} element Element to measure.
 * @returns {DOMRect} Rectangle.
 */
export const getRectIn = (origin, element) => {
  const { left, top } = origin.getBoundingClientRect();
  const rect = element.getBoundingClientRect();

  return new DOMRect(rect.left - left, rect.top - top, rect.width, rect.height);
};

/**
 * Get where to put the handle beside the first line of a block.
 * @param {object} args Arguments.
 * @param {{ top: number, height: number }} args.blockRect Rectangle of the block.
 * @param {{ top: number, bottom: number, left: number, right: number }} args.rootRect Rectangle of
 * the editor root, in the same coordinates.
 * @param {number} args.lineHeight Line height of the block.
 * @param {number} args.height Height of the handle.
 * @param {number} args.padding Padding of the root on the side of the handle.
 * @param {boolean} args.rtl Whether the text runs from right to left.
 * @returns {{ top: number, left: number, rtl: boolean } | undefined} Position, or nothing if the
 * first line is out of view.
 */
export const getHandlePosition = ({ blockRect, rootRect, lineHeight, height, padding, rtl }) => {
  const top = blockRect.top + Math.max(Math.min(lineHeight, blockRect.height) - height, 0) / 2;

  // The editor scrolls the content itself in fullscreen mode, and the block may be out of view. A
  // line of text can be shorter than the handle, and still be in view at the very bottom. The extra
  // pixel allows for scroll positions that aren’t whole numbers
  if (top < rootRect.top - 1 || top + Math.min(height, blockRect.height) > rootRect.bottom + 1) {
    return undefined;
  }

  // Stay beside the text, which is centred with a wide padding in fullscreen mode
  const gap = Math.max(padding - 28, 4);

  return { top, left: rtl ? rootRect.right - gap : rootRect.left + gap, rtl };
};
