import { describe, expect, it } from 'vitest';
import { getTreeKeyAction } from './tree-keys.js';

/**
 * Get what a key does, from the defaults below overridden by the given arguments.
 * @param {Partial<Parameters<typeof getTreeKeyAction>[0]>} args Arguments.
 * @returns {ReturnType<typeof getTreeKeyAction>} Result.
 */
const press = (args) =>
  getTreeKeyAction({
    key: 'a',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    multi: false,
    rtl: false,
    isParent: false,
    expanded: false,
    ...args,
  });

/**
 * Keys that have a meaning in a tree, as opposed to the printable ones left to type-ahead.
 */
const KEYS = ['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', '*'];

describe('getTreeKeyAction', () => {
  it('should select all with Ctrl/Cmd+A on a multi-select tree only', () => {
    [{ ctrlKey: true }, { metaKey: true }].forEach((modifier) => {
      expect(press({ ...modifier, multi: true })).toEqual({
        action: 'select-all',
        preventDefault: true,
      });
      expect(press(modifier)).toEqual({ preventDefault: false });
    });
  });

  it('should ignore the other Ctrl/Cmd combinations', () => {
    [...KEYS, 'b', 'A'].forEach((key) => {
      [{ ctrlKey: true }, { metaKey: true }].forEach((modifier) => {
        expect(press({ key, ...modifier, multi: true })).toEqual({ preventDefault: false });
      });
    });
  });

  it.each([
    ['click', { key: 'Enter' }],
    ['click', { key: 'Enter', multi: true, shiftKey: true }],
    ['select', { key: ' ' }],
    ['select', { key: ' ', shiftKey: true }],
    ['toggle-select', { key: ' ', multi: true }],
    ['select-range', { key: ' ', multi: true, shiftKey: true }],
    ['focus-previous', { key: 'ArrowUp' }],
    ['focus-next', { key: 'ArrowDown' }],
    ['focus-previous', { key: 'ArrowUp', shiftKey: true }],
    ['focus-next', { key: 'ArrowDown', shiftKey: true }],
    ['focus-previous', { key: 'ArrowUp', multi: true }],
    ['focus-next', { key: 'ArrowDown', multi: true }],
    ['extend-previous', { key: 'ArrowUp', multi: true, shiftKey: true }],
    ['extend-next', { key: 'ArrowDown', multi: true, shiftKey: true }],
    ['expand', { key: 'ArrowRight', isParent: true }],
    ['focus-child', { key: 'ArrowRight', isParent: true, expanded: true }],
    ['collapse', { key: 'ArrowLeft', isParent: true, expanded: true }],
    ['focus-parent', { key: 'ArrowLeft', isParent: true }],
    ['focus-parent', { key: 'ArrowLeft' }],
    ['expand', { key: 'ArrowLeft', rtl: true, isParent: true }],
    ['focus-child', { key: 'ArrowLeft', rtl: true, isParent: true, expanded: true }],
    ['collapse', { key: 'ArrowRight', rtl: true, isParent: true, expanded: true }],
    ['focus-parent', { key: 'ArrowRight', rtl: true }],
    ['focus-first', { key: 'Home' }],
    ['focus-last', { key: 'End' }],
    ['expand-siblings', { key: '*', shiftKey: true }],
  ])('should return %s for %o', (action, args) => {
    expect(press(args)).toEqual({ action, preventDefault: true });
  });

  it('should only prevent default with the forward arrow on a leaf node', () => {
    expect(press({ key: 'ArrowRight' })).toEqual({ preventDefault: true });
    expect(press({ key: 'ArrowLeft', rtl: true })).toEqual({ preventDefault: true });
  });

  it('should leave the other keys alone', () => {
    ['a', 'A', 'é', 'Tab', 'Escape', 'PageDown', 'Shift'].forEach((key) => {
      expect(press({ key })).toEqual({ preventDefault: false });
    });
  });
});
