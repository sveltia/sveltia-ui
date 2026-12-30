import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { joinLines } from './line-breaks.js';

describe('joinLines', () => {
  it('joins the lines with spaces, keeping the caret where it was in the text', () => {
    expect(joinLines({ value: 'One\n\nTwo  \r\n\tThree', caret: 5 })).toEqual({
      value: 'One Two Three',
      caret: 4,
    });
    expect(joinLines({ value: 'One\nTwo', caret: 2 })).toEqual({ value: 'One Two', caret: 2 });
    expect(joinLines({ value: 'One', caret: 3 })).toEqual({ value: 'One', caret: 3 });
  });

  it('leaves spaces without a line break as they are', () => {
    const value = '  One \t Two  ';

    expect(joinLines({ value, caret: value.length })).toEqual({ value, caret: value.length });
  });

  it('takes linear time on a long run of spaces', () => {
    expectLinearTime(
      (size) => `a${' '.repeat(size)}b`,
      (value) => joinLines({ value, caret: value.length }),
      2000,
    );
  });
});
