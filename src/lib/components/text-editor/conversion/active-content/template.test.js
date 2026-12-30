// @vitest-environment happy-dom

// cspell:ignore endcomment endraw

import { describe, expect, it } from 'vitest';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { findActiveContent } from './parsers.js';
import { findRevivedLiquid, removeTemplateCode } from './template.js';

describe('findActiveContent', () => {
  /**
   * Get the source of what’s found with a registered syntax.
   * @param {string} value Value.
   * @returns {string[] | undefined} Sources.
   */
  const find = (value) =>
    findActiveContent(value, 'markdown', liquidSyntax).GFM?.map(({ description }) => description);

  it('finds the code of a registered syntax', () => {
    expect(find('a {{ b }} {% c %}\n\n[d]({{ e }})')).toEqual(['{{ b }}', '{% c %}', '{{ e }}']);
    // Only at the start of a block
    expect(find('{% extends "a" %}\n\nb')).toEqual(['{% extends "a" %}']);
    // The same wherever it is
    expect(find('> a {{ b\n> c }}\n\n| {{ d \\| e }} |\n| --- |')).toEqual([
      '{{ b c }}',
      '{{ d | e }}',
    ]);
  });

  it('leaves out inert code', () => {
    expect(find('`{{ a }}` \\{{ b }}\n\n```\n{{ c }}\n```\n\n    {{ d }}')).toEqual([]);
    expect(find('\\\\{{ a }}')).toEqual(['{{ a }}']);
  });

  it('finds code that can’t be read', () => {
    expect(find('{{ a }} {{ b')).toEqual(['{{ a }}', 'unreadable']);
  });

  it.each([
    '[a](java{{ b }}script:c)',
    '[a]({% b c %}javascript:d)',
    '<{{ a }}img src=x onerror=b>',
    '<img src=x on{% a %}error=b>',
  ])('finds what’s active once the code has rendered as nothing: %j', (value) => {
    expect(findActiveContent(value, 'markdown').template).toHaveLength(2);
    expect(findActiveContent(value, 'markdown', liquidSyntax).template).toHaveLength(2);
  });
});

describe('findActiveContent in HTML', () => {
  it('finds what’s active once the code has rendered as nothing', () => {
    expect(findActiveContent('<a href="java{{ b }}script:c">d</a>', 'html')).toEqual({
      HTML: [],
      template: [{ kind: 'script or data URL', description: '<a href="javascript:c">' }],
    });
  });
});

describe('removeTemplateCode', () => {
  it('removes Liquid code', () => {
    expect(removeTemplateCode('a{{ b }}c{% d %}e `{{ f }}`')).toBe('ace ``');
    expect(removeTemplateCode('a {{ b {% c %} d')).toBe('a {{ b  d');
    expect(removeTemplateCode('a {% b {{ c }} d {{ e')).toBe('a {% b  d {{ e');
    expect(removeTemplateCode('{% raw %}{{ a }}{% endraw %}{{ b }}')).toBe('{{ a }}');
    expect(removeTemplateCode('{% raw %}{{ a }}')).toBe('{{ a }}');
  });

  it('removes the code of a registered syntax after a statement', () => {
    expect(removeTemplateCode('{% extends "a" %}\n\nb{{ c }}d', liquidSyntax)).toBe('\n\nbd');
  });

  it.each(['{{ ', '{% ', '{{ {% ', '{% raw %}', '{{ a }} {% b '])(
    'takes linear time: %j',
    (piece) => {
      expectLinearTime((length) => piece.repeat(length), removeTemplateCode, 20000);
    },
  );
});

describe('findRevivedLiquid', () => {
  it.each([
    ['&#123;{ a }}', '{{ a }}'],
    ['\\{\\{ a }}', '{{ a }}'],
    ['b > &#123;{ a }}', '{{ a }}'],
    ['{<b></b>{ a }}', '{{ a }}'],
    ['<a href="b">{</a>% if c > d %}', '{% if c &gt; d %}'],
    ['{% raw %}{{ a }}{% endraw %}', '{{ a }}'],
    ['{% comment %}{{ a }}{% endcomment %} {{ b }}', '{{ a }}'],
  ])('finds the code that was inert: %j', (source, code) => {
    expect(findRevivedLiquid(source, `b ${code}`)).toEqual([
      { kind: 'Liquid code', description: code },
    ]);
  });

  it.each([
    // It runs in code as well
    ['`{{ a }}`', '{{ a }}'],
    ['a', '{{ b }}'],
    // The same code in another way
    ['{% if a > b %}', '{% if a &gt; b %}'],
    ['{{ a\\_b }}', '{{ a_b }}'],
    ['{% raw %}{{ a }}{% endraw %}', 'b {% raw %}{{ a }}{% endraw %}'],
  ])('leaves out any other code: %j', (source, markdown) => {
    expect(findRevivedLiquid(source, markdown)).toEqual([]);
  });
});
