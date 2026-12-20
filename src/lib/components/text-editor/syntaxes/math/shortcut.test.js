import { describe, expect, it } from 'vitest';

import { TYPED_MATH_REGEX } from './shortcut.js';
import { readMathToken } from './token.js';

/**
 * Characters that make a difference to what is math.
 */
const CHARACTERS = ['$', 'a', '5', ' ', '\\'];

/**
 * Get every text of up to the given length.
 * @param {number} length Length.
 * @returns {string[]} Texts.
 */
const getTexts = (length) =>
  length
    ? ['', ...getTexts(length - 1).flatMap((text) => CHARACTERS.map((char) => `${char}${text}`))]
    : [''];

describe('the pattern of typed math', () => {
  it('only matches what is read as math', () => {
    const mismatches = [...new Set(getTexts(7))].filter((text) => {
      const match = TYPED_MATH_REGEX.exec(text);

      return !!match && readMathToken(text, match.index)?.end !== text.length;
    });

    expect(mismatches.slice(0, 10)).toEqual([]);
  });
});
