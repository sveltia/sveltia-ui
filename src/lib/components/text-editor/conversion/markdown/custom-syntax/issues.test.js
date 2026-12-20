import { describe, expect, it } from 'vitest';

import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { mdxSyntax } from '#lib/components/text-editor/syntaxes/mdx/index.js';
import { findSyntaxIssue } from './issues.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 */

describe('findSyntaxIssue() with MDX', () => {
  it.each([
    ['text', 'a < b'],
    ['nested tags', '<A>\n<B.c d={e}><f/></B.c>\n<></>\n</A>'],
    ['tags on lines of their own', '> - <A> {b}\n>\n>   c\n>\n>   </A>\n\n<D><e/>\n\nf\n\n</D>'],
    ['a tag whose end looks like a blockquote', '<B\n  c="d"\n><E\n  f\n>\n</E></B>'],
    ['tags in the same list item', '1. a\n\n   <B>\n   - c\n\n   </B>\n2. <D>e</D>'],
    ['tags in the same paragraph', 'a <B>c\nd</B>'],
    ['tags on the same line as text', 'a <B>c</B> d\n\ne'],
    ['a quote in a list item', '- > <B>\n  >\n  > c\n  >\n  > </B>'],
    ['an expression over lines between tags', 'a <B>{c\nd}</B>'],
    ['a tag in code', '`<a>`\n\n```\n<b>\n```'],
  ])('accepts %s', (_label, value) => {
    expect(findSyntaxIssue(value, mdxSyntax)).toBeUndefined();
  });

  it.each([
    ['a\n<A b="c">', { type: 'unclosed_tag', line: 2, tag: '<A>' }],
    ['<A>\n<br>\n</A>', { type: 'unclosed_tag', line: 2, tag: '<br>' }],
    ['<A>\n</A>\n</A>', { type: 'unopened_tag', line: 3, tag: '</A>' }],
    ['<A></b></A>', { type: 'unopened_tag', line: 1, tag: '</b>' }],
    ['<>', { type: 'unclosed_tag', line: 1, tag: '<>' }],
    ['a\n\n<B>c\n\nd</B>', { type: 'split_tag', line: 3, tag: '<B>' }],
    ['<B>\n\nc</B>\n\n<D>e\n\n</D>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['> <B>c\n>\n> </B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['<B>\nc</B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['- <B>\n\nc\n\n</B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['- <B>\n- </B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['> <B>\n\nc\n\n</B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['- a\n  - <B>c\n  - d</B>', { type: 'split_tag', line: 2, tag: '<B>' }],
    ['- a\n  - <B>\n  - </B>', { type: 'split_tag', line: 2, tag: '<B>' }],
    ['> <B>\n\n> </B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['> > <B>\n>\n> > </B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['## <B>\nc</B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['> | a <B> |\n> | c</B> |', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['a <B>\n</B>', { type: 'split_tag', line: 1, tag: '<B>' }],
    ['a\n\n{b', { type: 'unreadable', line: 3 }],
    ['<A>\n{b</A>', { type: 'unreadable', line: 2 }],
  ])('finds the problem in %j', (value, issue) => {
    expect(findSyntaxIssue(value, mdxSyntax)).toEqual(issue);
  });
});

describe('findSyntaxIssue()', () => {
  it('finds the problem in the given syntax', () => {
    expect(findSyntaxIssue('<A>', mdxSyntax)).toEqual({
      type: 'unclosed_tag',
      line: 1,
      tag: '<A>',
    });
  });

  it.each([
    ['a tag and its end tag', '{% if a %}b{% endif %}'],
    ['a tag nested in itself', '{% if a %}\n{% if b %}c{% endif %}\n{% endif %}'],
    ['a tag alone', '{% assign a = 1 %}{{ b }}{# c #}'],
    ['tags in different paragraphs', '{% if a %}\n\nb\n\n{% endif %}'],
    ['tags in code', '`{% if a %}`\n\n```\n{% endfor %}\n```'],
  ])('accepts %s with another syntax', (_label, value) => {
    expect(findSyntaxIssue(value, liquidSyntax)).toBeUndefined();
  });

  it.each([
    ['a\n{% if a %}', { type: 'unclosed_tag', line: 2, tag: '{% if %}' }],
    ['{% if a %}{% for b in c %}{% endif %}', { type: 'unclosed_tag', line: 1, tag: '{% for %}' }],
    ['{% if a %}{% endif %}\n{% endfor %}', { type: 'unopened_tag', line: 2, tag: '{% endfor %}' }],
    ['a\n\n{{ b', { type: 'unreadable', line: 3 }],
  ])('finds the problem in %j with another syntax', (value, issue) => {
    expect(findSyntaxIssue(value, liquidSyntax)).toEqual(issue);
  });

  describe('with the variant of a tag', () => {
    // A syntax with two forms of a tag, `{% a %}` and `{%- a %}`, whose tokens have a variant
    /** @type {TextEditorSyntax} */
    const variantSyntax = {
      ...liquidSyntax,
      /**
       * Read the token like Liquid, and give a tag its variant.
       * @type {TextEditorSyntax['readToken']}
       */
      readToken: (text, index, context) => {
        const token = liquidSyntax.readToken(text, index, context);

        return token?.type === 'tag'
          ? { ...token, variant: text[index + 2] === '-' ? 'trim' : 'plain' }
          : token;
      },
      /**
       * Format a tag in the form it was written in.
       * @type {NonNullable<TextEditorSyntax['formatTag']>}
       */
      formatTag: (name, kind, variant) =>
        `{%${variant === 'trim' ? '-' : ''} ${kind === 'close' ? 'end' : ''}${name} %}`,
    };

    it.each([
      ['{%- if a %}', { type: 'unclosed_tag', line: 1, tag: '{%- if %}' }],
      ['{% if a %}', { type: 'unclosed_tag', line: 1, tag: '{% if %}' }],
      [
        '{% if a %}{% endif %}\n{%- endfor %}',
        { type: 'unopened_tag', line: 2, tag: '{%- endfor %}' },
      ],
    ])('passes it to `formatTag` for %j', (value, issue) => {
      expect(findSyntaxIssue(value, variantSyntax)).toEqual(issue);
    });
  });
});
