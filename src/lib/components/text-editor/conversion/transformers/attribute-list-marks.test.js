import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { escapeAttributeLists, markAttributeLists } from './attribute-list-marks.js';

describe('escapeAttributeLists', () => {
  it.each([
    ['a', 'a'],
    ['{: .a} {b} \\{: onclick="c"}', '{: .a} {b} \\{: onclick="c"}'],
    ['{: .a} {: onclick="c"}', '{: .a} \\{: onclick="c"}'],
    ['{:\n\n> onclick="c"}', '\\{:\n\n> onclick="c"}'],
  ])('escapes the lists that can run a script: %j', (markdown, expected) => {
    expect(escapeAttributeLists(markAttributeLists(markdown))).toBe(expected);
  });

  it('leaves what isn’t marked', () => {
    expect(escapeAttributeLists(`{: onclick="a"}${markAttributeLists('{: onclick="b"}')}`)).toBe(
      '{: onclick="a"}\\{: onclick="b"}',
    );
  });

  it('takes linear time', () => {
    ['{:', '{: onclick="a"}', '{: a}'].forEach((text) => {
      expectLinearTime(
        (count) => markAttributeLists(text.repeat(count)),
        escapeAttributeLists,
        2000,
      );
    });
  });
});
