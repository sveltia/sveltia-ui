/**
 * Measuring the blocks of an editor, for the block handle and dragging.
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
