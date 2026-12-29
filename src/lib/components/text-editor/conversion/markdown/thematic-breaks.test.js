import { describe, expect, it } from 'vitest';

import { createBreakCheck } from './thematic-breaks.js';

describe('createBreakCheck', () => {
  it.each([
    ['***', [0]],
    ['- * * *', [2]],
    ['- - - -', [0, 2]],
    ['- - - a', []],
    ['* *', []],
    ['', []],
  ])('finds where a thematic break starts in %j', (text, result) => {
    const isBreak = createBreakCheck(text);

    expect([...text].map((_char, index) => index).filter(isBreak)).toEqual(result);
  });
});
