/**
 * Helpers for testing the computed styles of the components.
 */

import { getUserSelect as resolveUserSelect } from '../services/selection.js';

/**
 * Get whether the text of an element can be selected; see `getUserSelect()` in the selection
 * service. Unlike that, a missing element throws rather than resolving as selectable, so a broken
 * fixture can’t pass.
 * @param {Element | null} element Element.
 * @returns {string} Used value, like `none` or `text`.
 * @throws {Error} If the element is missing.
 */
export const getUserSelect = (element) => {
  if (!element) {
    throw new Error('The element to resolve `user-select` for is missing');
  }

  return resolveUserSelect(element);
};

/**
 * Get the opacity an element is drawn with, by multiplying the `opacity()` filters on it and its
 * ancestors. A filter on an element with `display: contents`, which has no box of its own, is
 * ignored, as the browser doesn’t apply it although it’s in the computed style.
 * @param {Element} element Element.
 * @param {Element} root Ancestor to stop at, which is included.
 * @returns {number} Opacity.
 */
export const getEffectiveOpacity = (element, root) => {
  const { display, filter } = getComputedStyle(element);

  const opacity =
    display === 'contents'
      ? 1
      : Number(filter.match(/opacity\((?<value>[\d.]+)\)/)?.groups?.value ?? 1);

  return element === root || !element.parentElement
    ? opacity
    : opacity * getEffectiveOpacity(element.parentElement, root);
};
