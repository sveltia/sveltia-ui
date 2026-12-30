/**
 * Arrow key navigation shared by the composite widgets. These functions only map a key and the
 * current position to a new position, reading the members’ layout and state where needed; finding
 * the members and moving focus is up to the caller.
 */

/**
 * CSS selector matching the members that are disabled or hidden, which are left out of navigation.
 */
export const INACTIVE_MEMBER_SELECTOR = '[aria-disabled="true"], [aria-hidden="true"]';

/**
 * CSS selector matching the fields a user types or picks a value in, which keep their keys inside a
 * composite widget.
 */
export const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * CSS selector matching the controls that are operated with Enter or Space.
 */
export const INTERACTIVE_SELECTOR =
  'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], ' +
  '[role="switch"], [role="radio"]';

/**
 * Check whether the given element is marked disabled with the `aria-disabled` attribute.
 * @param {Element} element Element.
 * @returns {boolean} Result.
 */
export const isDisabled = (element) => element.matches('[aria-disabled="true"]');

/**
 * Check whether the given element is marked read-only with the `aria-readonly` attribute.
 * @param {Element} element Element.
 * @returns {boolean} Result.
 */
export const isReadOnly = (element) => element.matches('[aria-readonly="true"]');

/**
 * Check whether any modifier key — Shift, Alt, Control or Meta — is held down with a key press.
 * @param {KeyboardEvent} event `keydown` event.
 * @returns {boolean} Result.
 */
export const hasModifier = ({ shiftKey, altKey, ctrlKey, metaKey }) =>
  shiftKey || altKey || ctrlKey || metaKey;

/**
 * Get the arrow keys that move to the previous and next member along the given orientation. In a
 * right-to-left layout, the inline arrows are mirrored: ArrowLeft moves forward, ArrowRight back.
 * @param {string} orientation `horizontal` or `vertical`.
 * @param {boolean} rtl Whether the layout runs right to left.
 * @returns {{ prevKey: string, nextKey: string }} Keys.
 */
export const getArrowKeys = (orientation, rtl) => {
  if (orientation === 'horizontal') {
    return rtl
      ? { prevKey: 'ArrowRight', nextKey: 'ArrowLeft' }
      : { prevKey: 'ArrowLeft', nextKey: 'ArrowRight' };
  }

  return { prevKey: 'ArrowUp', nextKey: 'ArrowDown' };
};

/**
 * Get the index to move to in a list when an arrow key is pressed. The movement wraps around at
 * either end, and with nothing current yet, the previous key starts from the last member and the
 * next key from the first one.
 * @param {object} args Arguments.
 * @param {string} args.key Pressed key.
 * @param {number} args.index Index of the current member, or `-1` if there’s none.
 * @param {number} args.count Number of members.
 * @param {string} args.prevKey Key that moves to the previous member.
 * @param {string} args.nextKey Key that moves to the next member.
 * @returns {number} Index of the member to move to, or `-1` if the key doesn’t move.
 */
export const getLinearTargetIndex = ({ key, index, count, prevKey, nextKey }) => {
  if (key === prevKey) {
    return index > 0 ? index - 1 : count - 1;
  }

  if (key === nextKey) {
    return index < count - 1 ? index + 1 : 0;
  }

  return -1;
};

/**
 * Get the index to move to in a grid layout when an arrow key is pressed. The vertical arrows move
 * by a visual row and the inline arrows by a single member, and none of them wraps around. With
 * nothing current yet, the arrows start from either end, as in a list.
 * @param {object} args Arguments.
 * @param {string} args.key Pressed key.
 * @param {number} args.index Index of the current member, or `-1` if there’s none.
 * @param {number} args.count Number of members.
 * @param {number} args.columnCount Number of members per visual row.
 * @param {string} args.prevKey Inline key that moves to the previous member.
 * @param {string} args.nextKey Inline key that moves to the next member.
 * @returns {number} Index of the member to move to, or `-1` if the key doesn’t move.
 */
export const getGridTargetIndex = ({ key, index, count, columnCount, prevKey, nextKey }) => {
  const lastIndex = count - 1;
  const backward = key === 'ArrowUp' || key === prevKey;
  const forward = key === 'ArrowDown' || key === nextKey;

  if (index === -1) {
    if (forward) {
      return 0;
    }

    return backward ? lastIndex : -1;
  }

  if (backward && index > 0) {
    // Up by a row, stopping at the first member
    return key === 'ArrowUp' ? Math.max(index - columnCount, 0) : index - 1;
  }

  if (forward && index < lastIndex) {
    // Down by a row; a partial last row still gets reached
    return key === 'ArrowDown' ? Math.min(index + columnCount, lastIndex) : index + 1;
  }

  return -1;
};

/**
 * Count the columns of a grid layout from where the members sit, rather than from their widths:
 * a row of a data grid spans the full width, a tile in a grid listbox doesn’t, and a header row
 * may have no box at all.
 * @param {HTMLElement[]} members All the members, in order.
 * @returns {number} Number of members per visual row, at least 1.
 */
export const getColumnCount = (members) => {
  // Members without a layout box don’t occupy a column
  const laidOut = members.filter((member) => member.getClientRects().length);
  const firstTop = laidOut[0]?.getBoundingClientRect().top;

  const count = laidOut.findIndex(
    (member) => Math.abs(member.getBoundingClientRect().top - firstTop) > 1,
  );

  // Everything on one visual row when nothing wraps
  return Math.max(1, count === -1 ? laidOut.length : count);
};

/**
 * Get the member an arrow key moves to in a list, wrapping around at either end.
 * @param {object} args Arguments.
 * @param {string} args.key Pressed key.
 * @param {HTMLElement | undefined} args.currentMember Current member, if any.
 * @param {HTMLElement[]} args.members Enabled and visible members, in order.
 * @param {string} args.orientation `horizontal` or `vertical`.
 * @param {boolean} args.bothAxes Whether all four arrows move, whatever the orientation.
 * @param {boolean} args.rtl Whether the layout runs right to left.
 * @returns {HTMLElement | undefined} Member to move to, if any.
 */
export const getListArrowTarget = ({ key, currentMember, members, orientation, bothAxes, rtl }) => {
  const index = currentMember ? members.indexOf(currentMember) : -1;
  const count = members.length;

  // A radio group moves with all four arrows whatever its orientation, as native radio buttons
  // do and as the Radio Group pattern expects: Down and Right go to the next radio, Up and Left
  // to the previous one, with the inline arrows mirrored for RTL.
  if (bothAxes) {
    const inlineIndex = getLinearTargetIndex({
      key,
      index,
      count,
      ...getArrowKeys('horizontal', rtl),
    });

    return members[
      inlineIndex === -1
        ? getLinearTargetIndex({ key, index, count, ...getArrowKeys('vertical', rtl) })
        : inlineIndex
    ];
  }

  const keys = getArrowKeys(orientation, rtl);

  return members[getLinearTargetIndex({ key, index, count, ...keys })];
};

/**
 * Get the member an arrow key moves to in a grid layout, stepping over the disabled ones.
 * @param {object} args Arguments.
 * @param {string} args.key Pressed key.
 * @param {HTMLElement | undefined} args.currentMember Current member, if any.
 * @param {HTMLElement[]} args.allMembers All the members, in order.
 * @param {HTMLElement[]} args.activeMembers Enabled and visible members, in order.
 * @param {number} args.columnCount Number of members per visual row.
 * @param {boolean} args.rtl Whether the layout runs right to left.
 * @returns {HTMLElement | undefined} Member to move to, if any.
 */
export const getGridArrowTarget = ({
  key,
  currentMember,
  allMembers,
  activeMembers,
  columnCount,
  rtl,
}) => {
  // Members filtered out by a search take no cell in the layout, so they’re left out of the index
  // the same way they’re left out of the column count. A disabled member still takes its cell,
  // and stays in.
  const members = allMembers.filter((member) => member.getAttribute('aria-hidden') !== 'true');
  const index = currentMember ? members.indexOf(currentMember) : -1;
  // With nothing focused yet, the arrows start from either end of the active members
  const list = index === -1 ? activeMembers : members;
  const keys = getArrowKeys('horizontal', rtl);
  let targetIndex = index;
  /** @type {HTMLElement | undefined} */
  let newTarget;

  // Step over a disabled member in the same direction: the inline arrows on to the next member,
  // the vertical arrows on to the next row in the same column. Each step moves further along or
  // returns `-1`, so this ends at the edge of the grid at the latest.
  do {
    targetIndex = getGridTargetIndex({
      key,
      index: targetIndex,
      count: list.length,
      columnCount,
      ...keys,
    });
    newTarget = list[targetIndex];
  } while (newTarget && isDisabled(newTarget));

  return newTarget;
};
