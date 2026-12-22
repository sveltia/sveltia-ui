import { describe, expect, it, vi } from 'vitest';
import {
  getArrowKeys,
  getColumnCount,
  getGridArrowTarget,
  getGridTargetIndex,
  getLinearTargetIndex,
  getListArrowTarget,
  hasModifier,
  isDisabled,
  isReadOnly,
} from './navigation.js';

describe('getArrowKeys', () => {
  it('uses the inline arrows for a horizontal layout, mirrored for RTL', () => {
    expect(getArrowKeys('horizontal', false)).toEqual({
      prevKey: 'ArrowLeft',
      nextKey: 'ArrowRight',
    });
    expect(getArrowKeys('horizontal', true)).toEqual({
      prevKey: 'ArrowRight',
      nextKey: 'ArrowLeft',
    });
  });

  it('uses the block arrows for a vertical layout, regardless of the direction', () => {
    expect(getArrowKeys('vertical', false)).toEqual({ prevKey: 'ArrowUp', nextKey: 'ArrowDown' });
    expect(getArrowKeys('vertical', true)).toEqual({ prevKey: 'ArrowUp', nextKey: 'ArrowDown' });
  });
});

describe('getLinearTargetIndex', () => {
  const keys = { prevKey: 'ArrowUp', nextKey: 'ArrowDown' };
  /**
   * Shorthand for the function under test.
   * @param {string} key Pressed key.
   * @param {number} index Current index.
   * @param {number} [count] Number of members.
   * @returns {number} Result.
   */
  const move = (key, index, count = 3) => getLinearTargetIndex({ key, index, count, ...keys });

  it('moves to the adjacent member', () => {
    expect(move('ArrowDown', 0)).toBe(1);
    expect(move('ArrowUp', 2)).toBe(1);
  });

  it('wraps around at either end', () => {
    expect(move('ArrowDown', 2)).toBe(0);
    expect(move('ArrowUp', 0)).toBe(2);
  });

  it('starts from either end with nothing current', () => {
    expect(move('ArrowDown', -1)).toBe(0);
    expect(move('ArrowUp', -1)).toBe(2);
  });

  it('finds nothing to move to without members', () => {
    expect(move('ArrowUp', -1, 0)).toBe(-1);
  });

  it('ignores the other keys', () => {
    expect(move('ArrowLeft', 1)).toBe(-1);
    expect(move('a', 1)).toBe(-1);
  });
});

describe('getGridTargetIndex', () => {
  /**
   * Shorthand for the function under test, with 3 columns over 8 members in an LTR layout.
   * @param {string} key Pressed key.
   * @param {number} index Current index.
   * @param {object} [options] Options.
   * @param {number} [options.count] Number of members.
   * @param {boolean} [options.rtl] Whether the layout runs right to left.
   * @returns {number} Result.
   */
  const move = (key, index, { count = 8, rtl = false } = {}) =>
    getGridTargetIndex({
      key,
      index,
      count,
      columnCount: 3,
      ...getArrowKeys('horizontal', rtl),
    });

  it('moves by a row with the vertical arrows', () => {
    expect(move('ArrowDown', 1)).toBe(4);
    expect(move('ArrowUp', 4)).toBe(1);
  });

  it('stops at the first member and reaches a partial last row', () => {
    expect(move('ArrowUp', 1)).toBe(0);
    expect(move('ArrowDown', 5)).toBe(7);
  });

  it('moves by a member with the inline arrows, mirrored for RTL', () => {
    expect(move('ArrowRight', 1)).toBe(2);
    expect(move('ArrowLeft', 1)).toBe(0);
    expect(move('ArrowRight', 1, { rtl: true })).toBe(0);
    expect(move('ArrowLeft', 1, { rtl: true })).toBe(2);
  });

  it('doesn’t wrap around at either end', () => {
    expect(move('ArrowUp', 0)).toBe(-1);
    expect(move('ArrowLeft', 0)).toBe(-1);
    expect(move('ArrowDown', 7)).toBe(-1);
    expect(move('ArrowRight', 7)).toBe(-1);
  });

  it('starts from either end with nothing current', () => {
    expect(move('ArrowDown', -1)).toBe(0);
    expect(move('ArrowRight', -1)).toBe(0);
    expect(move('ArrowLeft', -1, { rtl: true })).toBe(0);
    expect(move('ArrowUp', -1)).toBe(7);
    expect(move('ArrowLeft', -1)).toBe(7);
    expect(move('ArrowRight', -1, { rtl: true })).toBe(7);
    expect(move('ArrowUp', -1, { count: 0 })).toBe(-1);
  });

  it('ignores the other keys', () => {
    expect(move('Enter', -1)).toBe(-1);
    expect(move('Enter', 3)).toBe(-1);
  });
});

describe('hasModifier', () => {
  it('detects any of the modifier keys', () => {
    expect(hasModifier(new KeyboardEvent('keydown', { key: 'a' }))).toBe(false);

    ['shiftKey', 'altKey', 'ctrlKey', 'metaKey'].forEach((modifier) => {
      expect(hasModifier(new KeyboardEvent('keydown', { key: 'a', [modifier]: true }))).toBe(true);
    });
  });
});

describe('isDisabled and isReadOnly', () => {
  it('check the `aria-disabled` and `aria-readonly` attributes', () => {
    const element = document.createElement('div');

    expect(isDisabled(element)).toBe(false);
    expect(isReadOnly(element)).toBe(false);
    element.setAttribute('aria-disabled', 'true');
    element.setAttribute('aria-readonly', 'false');
    expect(isDisabled(element)).toBe(true);
    expect(isReadOnly(element)).toBe(false);
  });
});

/**
 * Create members with a layout box at the given vertical positions.
 * @param {(number | null)[]} tops Top of each member, or `null` for a member with no box.
 * @returns {HTMLElement[]} Elements.
 */
const makeMembers = (tops) =>
  tops.map((top) => {
    const element = document.createElement('div');

    vi.spyOn(element, 'getClientRects').mockReturnValue(
      /** @type {any} */ (top === null ? [] : [{}]),
    );
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
      /** @type {DOMRect} */ ({ top: top ?? 0 }),
    );

    return element;
  });

describe('getColumnCount', () => {
  it('counts the members on the first visual row, skipping those without a box', () => {
    expect(getColumnCount(makeMembers([null, 0, 0, 10, 10]))).toBe(2);
    expect(getColumnCount(makeMembers([0, 0, 0]))).toBe(3);
    expect(getColumnCount([])).toBe(1);
  });
});

describe('getListArrowTarget', () => {
  const members = makeMembers([0, 0, 0]);

  const base = {
    currentMember: members[0],
    members,
    orientation: 'horizontal',
    bothAxes: false,
    rtl: false,
  };

  it('moves along the orientation only, unless both axes move', () => {
    expect(getListArrowTarget({ ...base, key: 'ArrowRight' })).toBe(members[1]);
    expect(getListArrowTarget({ ...base, key: 'ArrowDown' })).toBeUndefined();
    expect(getListArrowTarget({ ...base, key: 'ArrowDown', bothAxes: true })).toBe(members[1]);
    expect(getListArrowTarget({ ...base, key: 'ArrowRight', rtl: true })).toBe(members[2]);
  });
});

describe('getGridArrowTarget', () => {
  it('steps over disabled members and leaves hidden ones out', () => {
    const allMembers = makeMembers([0, 0, 0, 0]);

    allMembers[1].setAttribute('aria-hidden', 'true');
    allMembers[2].setAttribute('aria-disabled', 'true');

    const args = {
      currentMember: allMembers[0],
      allMembers,
      activeMembers: [allMembers[0], allMembers[3]],
      columnCount: 3,
      rtl: false,
    };

    expect(getGridArrowTarget({ ...args, key: 'ArrowRight' })).toBe(allMembers[3]);
    expect(getGridArrowTarget({ ...args, key: 'ArrowLeft' })).toBeUndefined();
    expect(getGridArrowTarget({ ...args, key: 'ArrowUp', currentMember: undefined })).toBe(
      allMembers[3],
    );
  });
});
