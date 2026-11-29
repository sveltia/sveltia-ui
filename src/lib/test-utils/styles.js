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
