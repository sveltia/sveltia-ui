import { describe, expect, it } from 'vitest';

import { RAW_LIQUID_LINK } from './liquid-link.js';

/**
 * Get the link with Liquid code matched in the given text.
 * @param {string} text Text.
 * @returns {string | undefined} Matched text.
 */
const match = (text) => text.match(/** @type {RegExp} */ (RAW_LIQUID_LINK.importRegExp))?.[0];

describe('RAW_LIQUID_LINK', () => {
  it('is an import-only text match transformer', () => {
    expect(RAW_LIQUID_LINK.type).toBe('text-match');
    expect(RAW_LIQUID_LINK.regExp.test('[a]({% b %})')).toBe(false);
    expect(
      RAW_LIQUID_LINK.export?.(
        /** @type {any} */ ({}),
        () => '',
        () => '',
      ),
    ).toBeNull();
  });

  it.each([
    '[Link to my post]({% link _post/my-post.md %})',
    '[Link]({{ site.baseurl }}{% link _post/my_post.md %})',
    '[Link]({% post_url 2020-01-01-my_post %} "Title")',
    '[L]({{ site.url | append: "/a" }})',
    '![Alt]({% link a_b.png %})',
    '[a]({{ x }}/b_c#d)',
    '[a]({%- link a.md -%})',
    '[a]({% x ")" \'*\' _y_ %})',
    '[a](/(b)/{% c d %})',
    "[a]( {% c %} 'e')",
    '[![i]({% link a.png %})]({% link b %})',
  ])('matches %s', (text) => {
    expect(match(`x ${text} y`)).toBe(text);
  });

  it.each([
    // Lexical reads a destination without whitespace
    '[a]({{x}}/b)',
    '[a]({{x}} "t u")',
    '[a](b) c',
    '[a](b c)',
    // Whitespace outside Liquid code
    '[a]({% b %} c)',
    '[a]( b {% c %})',
    // Unfinished code
    '[a]({% b c)',
    '[a]({{ b }',
    // Escaped
    '\\[a]({% b %})',
    '[a\\]({% b %})',
    '[a](\\{% b %})',
    // An angle bracket destination can have whitespace
    '[a](<{% b %}>)',
  ])('doesn’t match %s', (text) => {
    expect(match(text)).toBeUndefined();
  });

  it('matches one link at a time', () => {
    expect(match('[a](b)[c]({% d %})')).toBe('[c]({% d %})');
    expect(match('\\![a]({% b %})')).toBe('[a]({% b %})');
  });

  it.each([
    '[a]({% ',
    '[a]({{ ',
    '[a]({% x %}',
    '[a]({% x %} "',
    '[a]({% "',
    '[a]({{x}}',
    '[a](',
    '[',
    '![',
    "[a]({% ' ",
  ])('takes linear time on repeated %s', (piece) => {
    const text = piece.repeat(50_000);
    const start = performance.now();

    match(text);

    expect(performance.now() - start).toBeLessThan(2000);
  });
});
