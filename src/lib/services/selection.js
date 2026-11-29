/**
 * Text selection helpers.
 */

/**
 * Get whether the text of an element can be selected, as resolved from its `user-select` style.
 * The property isn’t inherited, so the computed value of an element that doesn’t set it is `auto`,
 * which is used as the value of the nearest ancestor setting something else; see
 * https://drafts.csswg.org/css-ui/#valdef-user-select-auto. WebKit only has the prefixed property,
 * so the unprefixed one is empty there.
 * @internal
 * @param {Element} element Element.
 * @returns {string} Used value, like `none` or `text`.
 */
export const getUserSelect = (element) => {
  /** @type {Element | null} */
  let current = element;

  while (current) {
    const style = getComputedStyle(current);

    const value =
      style.getPropertyValue('user-select') || style.getPropertyValue('-webkit-user-select');

    if (value && value !== 'auto') {
      return value;
    }

    current = current.parentElement;
  }

  return 'text';
};
