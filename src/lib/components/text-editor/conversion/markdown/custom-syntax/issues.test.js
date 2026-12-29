import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { liquidLinksSyntax, liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { mdxSyntax } from '#lib/components/text-editor/syntaxes/mdx/index.js';
import { isValidMdx } from '#lib/components/text-editor/syntaxes/mdx/test-utils.js';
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

describe('findSyntaxIssue() with MDX elements across inline content', () => {
  const table = '| a | b |\n| --- | --- |\n';
  const split = { type: 'split_tag', line: 1, tag: '<i>' };

  it.each([
    ['elements in table cells', `${table}| <i>x</i> | y |\n| <i>x</i> | <b>y</b> |`],
    ['an escaped pipe in an element', `${table}| <i>x \\| y</i> | z |`],
    ['an escaped pipe in a code span', `${table}| <i>\`x \\| y\`</i> | z |`],
    ['pipes outside a table', '<i>x | y</i>\n\n| <i>x | y</i> |'],
    ['a pipe in a code span outside a table', '<i>`x|y`</i>'],
    ['pipes after a delimiter row with other columns', '| a | b |\n| --- |\n<i>x | y</i>'],
    ['pipes after a table', `${table}| c | d |\n\n<i>x | y</i>`],
    ['pipes in a heading after a table', `${table}# <i>x | y</i>`],
    ['pipes in an element after a table', `${table}<W>\n<i>x | y</i>\n</W>`],
    ['pipes in a lazy continuation line', '> a\n| a | b |\n| --- | --- |\n| <i>x | y</i> |'],
    ['formatting in an element', '<i>a **b** _c_ ~~d~~ ***e***</i> f'],
    ['an element in formatting', '**a <i>b</i> _<b>c</b>_** ~~<i>d</i>~~'],
    ['elements in formatting one after another', '*a <i>b</i>* _<i>c</i> d_ <i>e</i>'],
    ['a link in an element', '<i>[a](/u "t") ![b](/c.png)</i>'],
    ['an element in a link', '[a <i>b</i>](/u) [![<i>c</i>](/d.png)](/u)'],
    ['literal markers', '<i>a * b _ c ~ d [e] f]</i> * g _ h ~ i ](/u)'],
    ['escaped markers', '<i>a \\*b</i> c* <i>\\[d</i>](/u) <i>\\_e</i> f_'],
    ['markers in a code span', '<i>a `**b`</i> c** <i>`` ` ``</i> d`'],
    ['markers in a word', '<i>a_b</i> c_d_e'],
    ['too many tildes', '<i>a ~~~b</i> c~~~'],
    ['different tildes', '<i>a ~b</i> c~~'],
    ['markers that make no formatting by the rule of three', '<i>a**b</i>c*d'],
    ['markers in a URL', '<i>https://a.b/**c</i> d**'],
    ['a marker after a space in an expression in a URL', '*x https://a.b/{c + d*}z <i>y*</i>'],
    ['an expression with a marker in a URL', '*x https://a.b/{"*"}* <i>y*</i>'],
    ['a marker after an expression in a URL', '*x www.a.b/{c d} y* <i>z*</i>'],
    ['markers in different paragraphs', '<i>a **b</i>\n\nc**'],
    ['markers in different list items', '- <i>a **b</i>\n- c**'],
    ['a marker in a link and one outside it', '<i>*a</i> [b* c](/u)'],
    ['a link in brackets', '<i>[a [b](/u) c</i>](/u)'],
    ['a line that starts with a number', '<i>It began in\n2024. And\nthen</i>'],
    ['a line that starts with a number in a quote', '> <i>a\n> 2. b\n> c</i>'],
    ['a line that starts with a number in a list item', '- <i>a\n  2. b\n  c</i>'],
    ['a line with only a bullet', '<i>a\n*\nb</i>'],
    ['a line with only expressions', '<i>a\n{b} {c}\nd</i>'],
    ['a line with only a non-breaking space', '<i>a\n\u00a0\nb</i>'],
    ['a marker in the title of a link definition', '[x]: /u "*t"\n<i>b* c</i>'],
    ['a marker in the URL of a link definition', '[x]: /u_\n[_y]: /v\n<i>b_ c</i>'],
    ['an underline in a lazy line of a footnote', '[^1]: <i>a\n===\nb</i>'],
    ['a table row in a lazy line of a footnote', '[^1]: <i>a\n| b |\n| - |\nc</i>'],
    ['a quote that goes on after a lazy line', '> x <i>a\nb\n> c</i>'],
    ['an underline in the second lazy line of a quote', '> a\nb <i>c\n===\nd</i>'],
    ['an underline in the second lazy line of a list item', '- a\nb <i>c\n===\nd</i>'],
    ['a link definition with its title on the next line', '[x]: /u\n"*t"\n<i>b* c</i>'],
    ['a link definition with its URL on the next line', '[x]:\n/*u\n<i>b* c</i>'],
    ['a footnote right below a paragraph', 'a **b\n[^1]: <i>c** d</i>'],
    ['a heading in a footnote', '[^1]: # *a\n<i>b* c</i>'],
    ['code in a quote without a closing fence', '> ```\n> **a\nb <i>c** d</i>'],
    ['code in a list item without a closing fence', '- ```\n  **a\n\nb <i>c** d</i>'],
    ['code in a footnote', '[^1]: a\n\n    ```\n    **a\n    ```\n    b <i>c** d</i>'],
    ['code after a list item that starts with an empty line', '-\n  ~~~\n ~~~\n<b>*</b>*'],
    ['a line that starts with a number after a list', '- a\n\n <i>b\n2. c\nd</i>'],
    ['code after a list item in another one', '- *\n  ~~~\n~~~\n<b>*</b>*'],
    ['code after an empty quote below a list', '*\n  ~~~\n>\n  ~~~\n<b>*</b>*'],
    ['code right after a list item', '- a\n~~~\n*b\n~~~\n<i>c* d</i>'],
    ['a list item indented with a tab', '-\t<i>a\n\t2. b\n\tc</i>'],
    ['a marker in a reference link', '[a *b][x] <i>c* d</i>\n\n[x]: /u'],
    ['a marker in a collapsed reference link', '[a *b][] <i>c* d</i>\n\n[A  *b]: /u'],
    ['a marker in a shortcut reference link', '[a *b] <i>c* d</i>\n\n[a *b]: /u'],
    ['a marker in a reference image', '![a *b][x] <i>c* d</i>\n\n[x]: /u'],
    ['a reference link in brackets', '[a [x] <i>c](/v) d</i>\n\n[x]: /u'],
    ['brackets before another label', '<i>[x</i>][y]\n\n[x]: /u'],
    ['a marker in a footnote reference', '[^_n] <i>c_ d</i>\n\n[^_n]: a'],
    ['tags in the URLs of a linked image', '[![a](b<i>)](c</i>)'],
    ['tags in the title of an image and the URL of its link', '[![a](b "<i>")](c</i>)'],
    ['a tag in a URL and its counterpart outside the link', '<Q>[](b</Q><Q>)</Q>'],
    ['only an opening tag in a URL', '[a](/u?<b>) c'],
    ['a tag in the label of a reference link', '<i>[a][</i>]</i>\n\n[</i>]: /u'],
    ['a tag with a space in parentheses after brackets', '[](a<i >)</i>'],
    ['an expression with a space in parentheses after brackets', '[*a]({b + c}) <i>d</i>*'],
    ['a label with an expression', '[a *{b}] <i>c* d</i>\n\n[a *{b}]: /u'],
    ['an empty quote line below a list', '- a\n> \n  <i>b\n2. c\nd</i>'],
    ['a heading right after a list item', '- a\n# b\n\n  <i>b\n2. c\nd</i>'],
    ['an element right after a list item', '- a\n<W/>\n\n  <i>b\n2. c\nd</i>'],
    ['a blank line after an empty list item', '-\n  ~~~\n-\n\n  ~~~\n<b>*</b>*'],
    ['a table with a colon and no pipe in the delimiter row', '| x *a |\n:-:\n<i>b* c</i>'],
    ['overlapping kinds of formatting', '_x_ ~~[*_x_<i>a **~~**x**</i>'],
    ['an underscore in an email address', '<i>x _foo@a.b</i> y_'],
    ['an underscore in an email address in brackets', '_[<i>__f@a.b `c`_x__{c}_x_</i>'],
    ['a backslash before a URL', '_a)<i>\\https://a.b/c_|</i>'],
    ['an element over lines in formatting', '> **a <i>b\n> c</i> d**'],
  ])('accepts %s', (_label, value) => {
    expect(isValidMdx(value)).toBe(true);
    expect(findSyntaxIssue(value, mdxSyntax)).toBeUndefined();
  });

  it.each([
    [`${table}| <i>x | y</i> |`, { ...split, line: 3 }],
    [`${table}| c | d |\n<i>x | y</i>`, { ...split, line: 4 }],
    [`${table}| <i>\`x | y\`</i> |`, { ...split, line: 3 }],
    [`${table}| <i>x \\\\| y</i> |`, { ...split, line: 3 }],
    [`${table}| <i>x | y</i> | z |`, { ...split, line: 3 }],
    ['| <i>a | b</i> |\n| --- | --- |', split],
    ['a\n<i>b | c</i>\n--- | ---', { ...split, line: 2 }],
    ['> | a | b |\n> | --- | --- |\n> | <i>x | y</i> |', { ...split, line: 3 }],
    ['- | a | b |\n  | --- | --- |\n  | <i>x | y</i> |', { ...split, line: 3 }],
    ['<i>a **b</i> c**', split],
    ['**a <i>b** c</i>', split],
    ['<i>a **b</i>**', split],
    ['<i>a _b</i> c_', split],
    ['<i>a ~~b</i> c~~', split],
    ['<i>a ***b* c</i> d**', split],
    ['<i>a [b</i>](/u)', split],
    ['[a <i>b](/u) c</i>', split],
    ['![a <i>b](/u) c</i>', split],
    ['<i>a *b</i> [c](/u) d*', split],
    ['*a* <i>b *c</i> d*', split],
    ['*a <i>b</i> _c <b>d_ e</b>*', { ...split, tag: '<b>' }],
    ['# <i>a **b</i> c**', split],
    ['<i>a\n===\nb</i>', split],
    ['# [x]: *a <i>b* c</i>', split],
    ['a\n\n~~~\n**b\n~~~\n\n<i>c **d</i> e**', { ...split, line: 7 }],
    ['~~~\n- ~~~\n~~~\n\n<i>a *b</i> c*', { ...split, line: 5 }],
    ['~~~\n> ~~~\n~~~\n\n<i>a *b</i> c*', { ...split, line: 5 }],
    ['~~~\n[^1]: ~~~\n~~~\n\n<i>a *b</i> c*', { ...split, line: 5 }],
    ['> ~~~\n> > ~~~\n> ~~~\n\n<i>a *b</i> c*', { ...split, line: 5 }],
    ['- a\n~~~\nx\n~~~\n\n<i>a *b</i> c*', { ...split, line: 6 }],
    ['[^1]: a\n~~~\nx\n~~~\n\n<i>a *b</i> c*', { ...split, line: 6 }],
    ['<i>a [b</i>][x]\n\n[x]: /u', split],
    ['[x]: /u\n\n![a <i>b][x] c</i>', { ...split, line: 3 }],
    ['1. <i>a\n2. b\nc</i>', split],
    ['<i>a\n{b}\nc</i>', split],
    ['[^1]: <i>a **b</i> c**', split],
    ['[^1]: a\n\n    | b |\n    | - |\n    | <i>c | d</i> |', { ...split, line: 5 }],
    ['a <i>b **c</i>\nd**', split],
    ['> <i>a **b</i>\n> c**', split],
    ['<i>https://a.b/c **d</i> e**', split],
    ['<i>https://a.b/{c *d}</i> e*', split],
    ['<i>https://a.b/{c d}{"*"} *e</i> f*', split],
    ['<i>https://a.b/c**</i> **d <b>e** f</b>', { ...split, tag: '<b>' }],
    ['<i>a {b} *c</i> {d}*', split],
    ['<i>\n[^1]:</i>', split],
    ['[^1]:<i>\n</i>', split],
  ])('finds the split element in %j', (value, issue) => {
    expect(isValidMdx(value)).toBe(false);
    expect(findSyntaxIssue(value, mdxSyntax)).toEqual(issue);
  });

  it.each([['<i>a\n$x$\nb</i>'], ['<i>a\n$$x$$\nb</i>'], ['<i>a\n\\$\nb</i>']])(
    'accepts inline math on a line of its own in %j',
    (value) => {
      expect(findSyntaxIssue(value, mdxSyntax, { math: true })).toBeUndefined();
    },
  );

  it('finds an element split by a block of math', () => {
    expect(findSyntaxIssue('<i>a\n$$\nx\n$$\nb</i>', mdxSyntax, { math: true })).toEqual(split);
  });

  it.each([
    ['{% if a %}{% if b %}\n\nc\n\n{% endif %}{% endif %}', liquidSyntax],
    ['{% if a %}\n{{ b }}{{ c }}{% endif %}', liquidSyntax],
    [
      '$[if]\n\na\n\n$[/if]',
      {
        name: 'template',
        startCharacters: '$',
        /**
         * Read a tag like `$[if]`.
         * @type {TextEditorSyntax['readToken']}
         */
        readToken: (text, start) => {
          const [source, slash] = text.slice(start).match(/^\$\[(\/?)if\]/) ?? [];

          return source
            ? {
                type: 'tag',
                start,
                end: start + source.length,
                name: 'if',
                kind: slash ? 'close' : 'open',
              }
            : null;
        },
      },
    ],
  ])('accepts the tags of a custom syntax on lines of their own in %j', (value, syntax) => {
    expect(findSyntaxIssue(value, { ...syntax, allowSplitTags: false })).toBeUndefined();
  });

  it.each([
    'a *b\n$$\nx\n$$\n<i>c* d</i>',
    'a *b\n$$\nx\n\ny\n$$\n<i>c* d</i>',
    '> a *b\n> $$\n> x\n> $$\n> <i>c* d</i>',
    '- a *b\n  $$\n  x\n  $$\n  <i>c* d</i>',
    'a *b\n$$\nx\n$$\n$$\ny\n$$\n<i>c* d</i>',
    'a*$x$ <i>b* c</i>',
    '<i>a*$x$</i>*',
    '<i>a\n$x$\nb</i>',
    '<i>$x$\nb</i>',
    '<i>a\n$x$\n$y$\nb</i>',
    '<i>a\n$x\n= yy$\nb</i>',
    '<i>a\n$x\ny$\nb</i>',
    '<i>a\n$x\n= y\nz$ b</i>',
    '<i>a $x\ny +\nz\nw$\nb</i>',
    'a *b\n$$ \nx\n$$\n<i>c* d</i>',
    'a *b\n$$\n\nx\n$$\n<i>c* d</i>',
    'a $y$\n$$\nx\n$$\n<i>c* d</i>',
    '[^1]: $$\n    x\n    $$\n    <i>c* d</i>',
    '[*b $x$] <i>b* c</i>\n\n[*b $x$]: /u',
    '[*b][$x$] <i>b* c</i>\n\n[$x$]: /u',
    '[*b $x$][] <i>b* c</i>\n\n[*b $x$]: /u',
    '[*b $x\\$y$] <i>b* c</i>\n\n[*b $x\\$y$]: /u',
    '[*b $x\ny$] <i>b* c</i>\n\n[*b $x\ny$]: /u',
    '[*b \\$ $x$] <i>b* c</i>\n\n[*b \\$ $x$]: /u',
    '<W>\n$$\nx\n$$\n</W>',
    '<i>a\n$xy\n+zw\nv$\nb</i>',
    '<i>a\n$$x$$\nb</i>',
    '<i>$a <b$</i>',
    '<i>$$xx\nyy$$\nb</i>',
    '<i>|</i>$x\ny$\n-|-',
    '> <i>|</i>$x\n> y$\n> -|-',
  ])('accepts %j with math', (value) => {
    expect(findSyntaxIssue(value, mdxSyntax, { math: true })).toBeUndefined();
  });

  it.each([
    '*a $x$ <i>b* c</i>',
    '[*a $x$] <i>b* c</i>',
    '[*a $x$] <i>b* c</i>\n\n[*a x]: /u',
    '*a\n$x$\n<i>b* c</i>',
    '<i>a\n$$\nx\n$$\nb</i>',
    '$$\nx\n$$\n*a\n<i>b* c</i>',
    'a $x\ny$ <i>b | c</i>\n--- | ---',
    '> a $x\n> | y$ <i>b | c</i> |\n> | - | - |',
  ])('finds the split element in %j with math', (value) => {
    expect(findSyntaxIssue(value, mdxSyntax, { math: true })).toMatchObject({
      type: 'split_tag',
      tag: '<i>',
    });
  });

  it('reads dollar signs as text without math', () => {
    expect(findSyntaxIssue('$a <b$', mdxSyntax)?.type).toBe('unreadable');
    expect(findSyntaxIssue('$a <b$', mdxSyntax, { math: true })).toBeUndefined();
  });

  it('takes linear time with many equations', { timeout: 20000 }, () => {
    expectLinearTime(
      (size) => '<i>$y$ z</i>\n$$\nx\n$$\n'.repeat(size),
      (value) => findSyntaxIssue(value, mdxSyntax, { math: true }),
      500,
    );
  });

  it('accepts tags beside an expression that starts with a dollar sign', () => {
    const syntax = {
      name: 'template',
      startCharacters: '$[',
      /**
       * Read a tag like `[if]` or an expression like `$(a)`.
       * @type {TextEditorSyntax['readToken']}
       */
      readToken: (text, start) => {
        const [source, expression, slash] =
          text.slice(start).match(/^(?:(\$\(\w+\))|\[(\/?)if\])/) ?? [];

        if (!source) {
          return null;
        }

        const end = start + source.length;

        return expression
          ? { type: 'expression', start, end }
          : { type: 'tag', start, end, name: 'if', kind: slash ? 'close' : 'open' };
      },
    };

    expect(findSyntaxIssue('[if]$(a)\n[/if]', syntax)).toBeUndefined();
    expect(findSyntaxIssue('[if]$(a)\n[/if]', syntax, { math: true })).toBeUndefined();
    expect(findSyntaxIssue('[if]$(a)\nb[/if]', syntax)?.type).toBe('split_tag');
  });

  it('reads the tags in a link destination if the syntax does', () => {
    const syntax = { ...liquidLinksSyntax, allowSplitTags: false };

    expect(findSyntaxIssue('[a]({% if b %}c{% endif %})', syntax)).toBeUndefined();
    expect(findSyntaxIssue('[a]({% if b %}c) {% endif %}', syntax)?.type).toBe('split_tag');
    expect(findSyntaxIssue('[a]({% if b %}c)', syntax)?.type).toBe('unclosed_tag');
  });

  it('allows split elements if the syntax does', () => {
    const syntax = { ...mdxSyntax, allowSplitTags: true };

    expect(findSyntaxIssue(`${table}| <i>x | y</i> |`, syntax)).toBeUndefined();
    expect(findSyntaxIssue('<i>a **b</i> c**', syntax)).toBeUndefined();
  });

  it('reads a long row or link without filling up the call stack', () => {
    const row = `${table}| <i>x</i> ${'|a'.repeat(200000)}`;
    const link = `[<i>x</i> ${'*a* '.repeat(200000)}](/u)`;

    expect(findSyntaxIssue(row, mdxSyntax)).toBeUndefined();
    expect(findSyntaxIssue(link, mdxSyntax)).toBeUndefined();
  });

  it('takes linear time with a long run of spaces in a line like a delimiter row', () => {
    expectLinearTime(
      (size) => `<i>x</i>\n| -${' '.repeat(size)}x |`,
      (value) => findSyntaxIssue(value, mdxSyntax),
      2000,
    );
  });

  it('takes linear time with many escaped dollar signs in the label of a definition', () => {
    expectLinearTime(
      (size) => `<i>x</i>\n\n[$${'\\$'.repeat(size)}]: /u`,
      (value) => findSyntaxIssue(value, mdxSyntax),
      2000,
    );
  });

  it('takes linear time with many list markers on a line', () => {
    expectLinearTime(
      (size) => `${'- '.repeat(size)}<i>x</i>`,
      (value) => findSyntaxIssue(value, mdxSyntax),
      2000,
    );
  });

  it.each([
    ['*a '],
    ['[a]'],
    ['a* '],
    ['a*b**c_~~'],
    ['*a_ '],
    ['['],
    ['[a](b "'],
    ['<b>*a*</b> '],
    ['| '],
    ['\\'],
    ['https://a.b/*'],
    ['https://a.b/{c d}'],
  ])('takes linear time with many of %j', (unit) => {
    expectLinearTime(
      (size) => `[<i>x</i> ${unit.repeat(size)}`,
      (value) => findSyntaxIssue(value, mdxSyntax),
      500,
    );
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
