/**
 * Scrolling the pane an element is in while something is dragged near its top or bottom edge.
 */

/** Distance from the edge of the scrolling pane where a drag starts scrolling it. */
const SCROLL_ZONE = 48;
/** Maximum number of pixels scrolled per frame. */
const SCROLL_SPEED = 16;

/**
 * Get the element that scrolls the content of the given one: itself, like the rich text editor in
 * fullscreen mode, or an ancestor. It’s the page itself if none does.
 * @param {Element | null | undefined} start Element.
 * @returns {Element} Scrolling element.
 */
export const getScrollParent = (start) => {
  let element = start;

  while (element) {
    const { overflowY } = getComputedStyle(element);

    if (/auto|scroll/.test(overflowY) && element.scrollHeight > element.clientHeight) {
      return element;
    }

    element = element.parentElement;
  }

  return /** @type {Element} */ (document.scrollingElement);
};

/**
 * Get how far to scroll for the pointer position: faster the closer it is to an edge.
 * @param {number} y Vertical position of the pointer.
 * @param {{ top: number, bottom: number }} rect Visible area of the pane.
 * @returns {number} Pixels, negative to scroll up, `0` away from the edges.
 */
export const getScrollSpeed = (y, { top, bottom }) => {
  const overTop = top + SCROLL_ZONE - y;
  const overBottom = y - (bottom - SCROLL_ZONE);

  if (overTop > 0) {
    return -Math.min(overTop / SCROLL_ZONE, 1) * SCROLL_SPEED;
  }

  return overBottom > 0 ? Math.min(overBottom / SCROLL_ZONE, 1) * SCROLL_SPEED : 0;
};

/**
 * Scroll the pane by one frame for the pointer position.
 * @param {Element} scroller Scrolling element.
 * @param {number} y Vertical position of the pointer.
 * @returns {boolean} Whether it has been scrolled.
 */
export const scrollNearEdge = (scroller, y) => {
  const rect =
    scroller === document.scrollingElement
      ? { top: 0, bottom: window.innerHeight }
      : scroller.getBoundingClientRect();

  const speed = getScrollSpeed(y, rect);

  if (speed) {
    scroller.scrollBy({ top: speed, behavior: 'instant' });
  }

  return !!speed;
};
