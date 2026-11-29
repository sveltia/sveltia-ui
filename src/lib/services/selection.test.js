import { afterEach, describe, expect, it } from 'vitest';
import { getUserSelect } from './selection.js';

describe('getUserSelect', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should resolve `auto` to the value of the nearest ancestor setting something else', () => {
    document.body.innerHTML =
      '<div style="user-select: none"><p style="user-select: text"><span>Text</span></p>' +
      '<button>Button</button></div>';

    expect(getUserSelect(/** @type {Element} */ (document.querySelector('span')))).toBe('text');
    expect(getUserSelect(/** @type {Element} */ (document.querySelector('button')))).toBe('none');
  });

  it('should take an element no ancestor makes unselectable as selectable', () => {
    document.body.innerHTML = '<p>Text</p>';

    expect(getUserSelect(/** @type {Element} */ (document.querySelector('p')))).toBe('text');
  });
});
