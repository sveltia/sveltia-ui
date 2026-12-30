// @vitest-environment happy-dom
// cspell:ignore endraw

import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  createEditor,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestComponent } from '#lib/test-utils/editor.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import {
  $createAddedSyntaxNode as createAddedSyntaxNode,
  $createSyntaxNode as createSyntaxNode,
  SyntaxNode,
} from '../transformers/syntax-node.js';
import {
  createActiveContentCheck,
  getTrustedValues,
  loadParsers,
  mayHaveActiveContent,
} from './check.js';
import * as parsers from './parsers.js';

/**
 * Syntax with a statement that can’t be read anywhere but at the start of a block.
 */
const statementSyntax = {
  ...liquidSyntax,
  /**
   * Read a token.
   * @type {typeof liquidSyntax.readToken}
   */
  readToken: (text, start, options) =>
    text.startsWith('{{ use ', start)
      ? options.isBlockStart
        ? { type: 'statement', start, end: text.indexOf('}}', start) + 2 }
        : undefined
      : liquidSyntax.readToken(text, start, options),
};

const TAG = '<img src=x onerror=alert(1)>';
/**
 * Spy on the console, which also keeps the warnings out of the test results.
 * @type {import('vitest').MockInstance<typeof console.warn>}
 */
let warn;
/**
 * Get the kinds reported in the console.
 * @returns {string[]} Kinds.
 */
const getReports = () => warn.mock.calls.map(([message]) => message.split(': ')[1]);

beforeAll(async () => {
  await loadParsers();
});

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('mayHaveActiveContent', () => {
  it.each([
    ['a *b*', false],
    ['a <b>', true],
    ['{{ a }}', true],
    ['[a](b)', true],
    ['[a]: b', true],
  ])('checks %s', (value, expected) => {
    expect(mayHaveActiveContent(value)).toBe(expected);
  });

  it('knows what else can be active in a format or a syntax', () => {
    expect(mayHaveActiveContent('a\n\nexport const b = c()', { format: 'mdx' })).toBe(true);
    expect(mayHaveActiveContent('import "a"', { format: 'mdx' })).toBe(true);
    expect(mayHaveActiveContent('exported', { format: 'mdx' })).toBe(false);
    expect(mayHaveActiveContent('import "a"', { format: 'markdown' })).toBe(false);
    expect(mayHaveActiveContent('a', { format: 'markdown', syntax: liquidSyntax })).toBe(true);
  });
});

describe('createActiveContentCheck', () => {
  it('finds what’s new, and reports it once, without its source', () => {
    const { isSafe } = createActiveContentCheck();

    expect(isSafe({ source: `\`${TAG}\``, value: TAG }, { silent: true })).toBe(false);
    expect(getReports()).toEqual([]);
    expect(isSafe({ source: `\`${TAG}\``, value: TAG })).toBe(false);
    expect(getReports()).toEqual(['event handler (CommonMark)', 'event handler (GFM)']);
    expect(warn.mock.calls.flat().join()).not.toContain('alert');
    expect(isSafe({ source: `\`${TAG}\``, value: `a ${TAG}` })).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['what was there', { source: `${TAG}\n\na`, value: `b\n\n${TAG}` }],
    ['an editor component', { source: 'a', value: `a ${TAG}`, trustedValues: [{ value: TAG }] }],
    ['what the user has agreed to', { source: 'a', value: `a ${TAG}`, approvedValues: [TAG] }],
    ['inert content', { source: 'a', value: '`<script>` <b>c</b> [d](e)' }],
    ['plain text', { source: TAG, value: 'a' }],
  ])('accepts %s', (_label, target) => {
    expect(createActiveContentCheck().isSafe(target)).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    // Whether the text of the code closes the comment depends on how the site escapes it
    ['a comment', `<div>\n<!-- a\n\n~~~\n-->\n~~~\n\n<p>${TAG}</p>`],
    ['a comment in a list item', `- <div>\n  <!-- a\n\n  1. ~~~\n     -->\n- <p>${TAG}</p>`],
    ['a tag', `<div a="b\n\n~~~\n">\n~~~\n\n<p>${TAG}</p>`],
    // It’s closed nowhere
    ['a comment without an end', `<div>\n<!-- a\n\nb\n\n<p>${TAG}</p>`],
  ])('finds a tag that was hidden by %s', (_label, source) => {
    const { isSafe } = createActiveContentCheck();
    const value = `<p>${TAG}</p>`;

    expect(isSafe({ source, value: source.replace('a', 'c') })).toBe(true);
    expect(isSafe({ source, value })).toBe(false);
    expect(isSafe({ source, value, approvedValues: [value] })).toBe(true);
    // Hiding it is fine
    expect(isSafe({ source: value, value: source })).toBe(true);
  });

  it('only accepts what the user has agreed to', () => {
    const { isSafe } = createActiveContentCheck();
    const value = `${TAG} <a onclick="b">c</a>`;

    expect(isSafe({ source: 'a', value, approvedValues: [TAG] })).toBe(false);
  });

  it('reads the same source only once', () => {
    const findActiveContent = vi.spyOn(parsers, 'findActiveContent');
    const { isSafe } = createActiveContentCheck();

    isSafe({ source: '<b>a</b>', value: '<b>b</b>' });
    isSafe({ source: '<b>a</b>', value: '<b>c</b>' });
    expect(findActiveContent.mock.calls.map(([value]) => value)).toEqual([
      '<b>a</b>',
      '<b>b</b>',
      '<b>c</b>',
    ]);
  });

  it('finds template code', () => {
    const { isSafe } = createActiveContentCheck({ syntax: liquidSyntax });

    expect(isSafe({ source: '`{{ a }}`', value: '{{ a }} \\{{ b }}' })).toBe(false);
    expect(getReports()).toEqual(['template code (CommonMark)', 'template code (GFM)']);
  });

  it('accepts syntax added on purpose, but nothing else that is a part of it', () => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });
    const source = "import A from 'a'\n\nb";
    const value = "import A from 'a'\nimport C from 'c'";
    const target = { source, value: `${value}\n\nb` };

    expect(isSafe(target)).toBe(false);
    expect(
      isSafe({ ...target, trustedValues: [{ value, includedSources: ["import A from 'a'"] }] }),
    ).toBe(true);

    const trustedValues = [{ value, includedSources: ["import C from 'c'"] }];

    expect(isSafe({ ...target, trustedValues })).toBe(false);
    expect(isSafe({ ...target, trustedValues, approvedValues: ["import C from 'c'"] })).toBe(true);
  });

  it('accepts the tag of a component after a statement', () => {
    const { isSafe } = createActiveContentCheck({ syntax: statementSyntax });
    const tag = '{{ a "<b src=c>" }}';

    [
      '{{ use d }}',
      '# {{ e }}\n{{ use d }}',
      '\n  {{ use d }}',
      'e\n===\n{{ use d }}',
      '```\ne\n```\n{{ use d }}',
      '{{ use d }}\n{{ use e }}',
      '{{ use d }}\r\n{{ use e }}',
      'e\r\n\r\n{{ use d }}',
    ].forEach((start) => {
      const source = `${start}\n\nf`;
      const value = `${source}\n\n${tag}`;

      expect(isSafe({ source, value, trustedValues: [{ value: tag }] })).toBe(true);
      expect(isSafe({ source, value })).toBe(false);
    });
  });

  it('finds code after a statement the app has added to another one', () => {
    const { isSafe } = createActiveContentCheck({ syntax: statementSyntax });
    const statement = '{{ use a }}';
    const value = `${statement}\n{{ use b }}`;
    const trustedValues = [{ value, includedSources: [statement] }];
    const source = `${statement}\n\nc`;

    expect(isSafe({ source, value: `${value}\n\nc`, trustedValues })).toBe(true);
    expect(isSafe({ source, value: `${value}\n\nc {{ d }}`, trustedValues })).toBe(false);
  });

  it('finds Liquid code that was inert', () => {
    const { isSafe } = createActiveContentCheck();
    const source = '&#123;{ a }}';

    expect(isSafe({ source, value: '{{ b }} [c](java{{ d }}script:e)' })).toBe(false);
    expect(getReports()).toEqual(['script or data URL (template)']);
    expect(isSafe({ source, value: '{{ a }}' })).toBe(false);
    expect(getReports()).toEqual(['script or data URL (template)', 'Liquid code']);
    expect(isSafe({ source, value: 'b {{ a }}', approvedValues: ['{{ a }}'] })).toBe(true);
  });

  it('finds Liquid code that was inert in HTML', () => {
    const { isSafe } = createActiveContentCheck({ format: 'html', syntax: liquidSyntax });

    expect(isSafe({ source: '<p>&#123;{ a }}</p>', value: '<p>{{ a }} {{ b }}</p>' })).toBe(false);
    expect(getReports()).toEqual(['Liquid code']);
  });

  it('doesn’t accept MDX that can’t be read any more', () => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });

    expect(isSafe({ source: 'a', value: '{b', approvedValues: ['{c'] })).toBe(true);
    expect(isSafe({ source: 'a', value: '{b' })).toBe(false);
    expect(getReports()).toEqual(['unreadable (MDX)', 'unreadable (MDX with JavaScript)']);
  });

  it('finds a module after a byte order mark', () => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });
    const source = '\uFEFFa import b from "c"';
    const value = '\uFEFFimport b from "c"';

    expect(mayHaveActiveContent(value, { format: 'mdx' })).toBe(true);
    expect(isSafe({ source, value: `${source}\n\nd` })).toBe(true);
    expect(isSafe({ source, value })).toBe(false);
    // The mark can be gone
    expect(isSafe({ source: value, value: value.slice(1) })).toBe(true);
  });

  it.each([
    ['\uFEFF[b]: javascript:a\n\n[b]', '[b]: javascript:a\n\n[b]'],
    ['\uFEFF{: onclick="b"}\na', '{: onclick="b"}\na'],
    // Only one is left out
    ['\uFEFF\uFEFF\n[b]: javascript:a\n\n[b]', '\uFEFF\n[b]: javascript:a\n\n[b]'],
  ])('finds what was text because of a byte order mark: %j', (source, value) => {
    expect(createActiveContentCheck().isSafe({ source, value })).toBe(false);
  });

  it('finds a tag that was code for kramdown only', () => {
    const { isSafe } = createActiveContentCheck();
    const source = `\`${TAG}\`\``;

    expect(isSafe({ source, value: `${source}\n\na` })).toBe(true);
    expect(isSafe({ source, value: `\\\`${TAG}\\\`\\\`` })).toBe(false);
    expect(getReports()).toEqual(['event handler (kramdown)']);
  });

  it.each([
    // Kramdown doesn’t take these for a value in quotes
    ['`{: a.b="  onclick="b" }`', 'a\n{: a.b="  onclick="b" }'],
    ['`{: !=" onclick="b" "}`', 'a\n{: !=" onclick="b" "}'],
    // A definition without a space after the colon
    ['{:n:onclick="b"}\n\n`{:n}`', '{:n:onclick="b"}\n\na\n{:n}'],
    ['{:n:.o:p onclick="b"}\n{:m:n}\n\n`{:m}`', '{:n:.o:p onclick="b"}\n{:m:n}\n\na\n{:m}'],
    // Below or in an HTML block
    ['`<div>a</div>`', '<div>a</div>\n{: onclick="b"}'],
    ['<div markdown="1">\na\n</div>', '<div markdown="1">\na\n{: onclick="b"}\n</div>'],
    // Text once it’s next to an element
    ['a{: onclick="b"}', '**a**{: onclick="b"}'],
    ['a {: onclick="b"}', 'a\n{: onclick="b"}'],
    ['a{: .b}{: onclick="b"}', '`a`{: .b}{: onclick="b"}'],
  ])('finds an attribute list that is only active for kramdown: %j', (source, value) => {
    const { isSafe } = createActiveContentCheck();

    expect(isSafe({ source, value })).toBe(false);
    expect(getReports()[0]).toMatch(/^attribute list /);
  });

  it.each([
    // Not an extension
    ['a{:: onclick="b"}', '**a**{:: onclick="b"}'],
    ['a{:/ onclick="b"}', '**a**{:/ onclick="b"}'],
    ['a{: onclick="b"}', '~~a~~{: onclick="b"}'],
    ['$$a$$ b{: onclick="b"}', `$$a$$\{: onclick="b"}`],
    // It has no effect on a footnote reference or a comment
    ['**a**[^b]{: onclick="b"}\n\n[^b]: c', '**a**{: onclick="b"}\n\n[^b]: c'],
    ['**a**<!-- b -->{: onclick="b"}', '**a**{: onclick="b"}'],
    ['a\n\n<!-- b -->\n{: onclick="b"}\n\nc', 'a\n\n{: onclick="b"}\n\nc'],
    ['a\n\n{: onclick="b"}\n\n<!-- b -->\n\nc', 'a\n\n{: onclick="b"}\n\nc'],
    ['[a]: b\n{: onclick="b"}', 'a: b\n{: onclick="b"}'],
    // Nothing after or before it, other than another list
    ['a\n\n{: onclick="b"}', 'a\n\n{: onclick="b"}\n\nc'],
    ['a\n\n{: onclick="b"}\n\n{: .d}', 'a\n\n{: onclick="b"}\n\n{: .d}\n\nc'],
    ['a\n\n{: onclick="b"}\n{:d: .e}', 'a\n\n{: onclick="b"}\n\nc'],
    ['{: onclick="b"}\n\na', 'c\n\n{: onclick="b"}\n\na'],
    ['- a\n\n  {: onclick="b"}\n\nc', 'a\n\n  {: onclick="b"}\n\nc'],
    // Next to text, or with the indentation of code
    ['{: onclick="b"} a', '- {: onclick="b"} a'],
    ['a\n{: onclick="b"} c', 'a\n{: onclick="b"}'],
    ['a\n{: onclick="b"}{: .c}', 'a\n{: onclick="b"}'],
    ['a\n    {: onclick="b"}', 'a\n{: onclick="b"}'],
    // A definition that was text, and one with another colon
    ['**a**{:n}\n\n{:n: onclick="b"} c', '**a**{:n}\n\n{:n: onclick="b"}'],
    ['a{:n}\n\n{:n:m: onclick="b"}', '**a**{:n}\n\n{:n:m: onclick="b"}'],
    // Where blocks start and end isn’t the same for kramdown
    ['a\n\n\n: {: onclick="b"} c', 'a\n\n: {: onclick="b"} c'],
    ['a\n* {: onclick="b"} c', 'a\n\n* {: onclick="b"} c'],
    ['a\n> {: onclick="b"}\n> c', 'a\n\n> {: onclick="b"}\n> c'],
    ['a {: onclick="b"}\n    {:c: .d}', '{: onclick="b"}\n    {:c: .d}'],
    ['a\n{: onclick="b"} \n\n\n- c', 'a\n{: onclick="b"}\n\n- c'],
    // Not a blank line or a comment
    ['\u00A0\n{: onclick="b"} a', '\u00A0\n{: onclick="b"}'],
    ['a -->\n{: onclick="b"} c', 'a -->\n{: onclick="b"}'],
    // In HTML or an extension that isn’t closed
    ['<div>\n\na\n{: onclick="b"}', 'a\n{: onclick="b"}'],
    ['{::comment}\n\na\n{: onclick="b"}', 'a\n{: onclick="b"}'],
  ])('finds an attribute list that had no effect before: %j', (source, value) => {
    const { isSafe } = createActiveContentCheck();

    expect(isSafe({ source, value })).toBe(false);
    expect(getReports()[0]).toMatch(/^attribute list /);
  });

  it.each([
    'a\n{: onclick="b"}',
    'a <!-- c -->\n{: onclick="b"}',
    'a <!-- c -->\n{:n}\n\n{:n: onclick="b"}',
    '# a\n{: onclick="b"}',
    '**a**{: onclick="b"} c',
    'c [a](/b){: onclick="b"}',
    'c\n{:n}\n\n{:n: onclick="b"}',
    // It’s text
    'a {: onclick="b"}',
    '- a {: onclick="b"} c',
    '`{: onclick="b"}`',
    '{::comment}\nonclick="b"\n{:/comment}\na',
  ])('allows an edit elsewhere with an attribute list: %j', (source) => {
    const { isSafe } = createActiveContentCheck();

    expect(isSafe({ source, value: `${source}\n\nd` })).toBe(true);
    expect(isSafe({ source, value: `d\n\n${source}` })).toBe(true);
  });

  it('allows any edit with an attribute list that may have no effect once approved', () => {
    const { isSafe } = createActiveContentCheck();
    const source = '- a\n{: onclick="b"}';
    const value = `${source}\n\nd`;

    expect(isSafe({ source, value })).toBe(false);
    expect(isSafe({ source, value: `${value}e`, approvedValues: [value] })).toBe(true);
  });

  it('allows an attribute list to become text', () => {
    const { isSafe } = createActiveContentCheck();

    expect(isSafe({ source: '**a**{: onclick="b"}', value: 'a{: onclick="b"}' })).toBe(true);
  });

  it.each(
    /** @type {const} */ ([
      [
        'markdown',
        '{% raw %}\n\n<a title="{{ b }}">c</a>\n\n{% endraw %}',
        '<a title="{{ b }}">c</a>',
      ],
      ['markdown', '{% raw %}<!-- {{ b }} -->{% endraw %}', '<!-- {{ b }} -->'],
      ['markdown', '[a](<%7B%7B b | c: "d e" %7D%7D>)', '[a](<{{ b | c: "d e" }}>)'],
      ['html', '<a href="%7B%7Bb%7D%7D">c</a>', '<a href="{{b}}">c</a>'],
    ]),
  )('finds Liquid code that was inert in a tag in %s: %j', (format, source, value) => {
    const { isSafe } = createActiveContentCheck({ format });

    expect(isSafe({ source, value: `${source}\n\nf` })).toBe(true);
    expect(isSafe({ source, value })).toBe(false);
    expect(getReports()).toEqual(['Liquid code']);
  });

  it.each([
    // In a JSX element
    ['<A>\n\n`export const b = c()`\n\n</A>', '<A>\n\nexport const b = c()\n\n</A>'],
    // Only a paragraph with indentation or without a space
    ['a\n\n  export const b = c()', 'a\n\nexport const b = c()'],
    ['a\n\nexport\tconst b = c()', 'a\n\nexport const b = c()'],
    // On a page with a footnote
    ['`export const b = c()`\n\n[^1]\n\n[^1]: d', 'export const b = c()\n\n[^1]\n\n[^1]: d'],
    // Strings that look like something else
    ...['of', '<a/>', '<b>c</b>'].map((code) => [
      `{${code} / 2 + "/"}\n\n{'}<A b={c}/>{'}`,
      `{${code} / 2 + "/"}\n\n<A b={c}/>`,
    ]),
  ])('finds what was inert in MDX: %j', (source, value) => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });

    expect(isSafe({ source, value: `${source}\n\ne` })).toBe(true);
    expect(isSafe({ source, value })).toBe(false);
  });

  it('finds Liquid code that was encoded in a link', () => {
    const { isSafe } = createActiveContentCheck();
    const source = '[a](https://b.com/%7B%7Bsite.c%7D%7D)';

    expect(isSafe({ source, value: `${source} d` })).toBe(true);
    expect(isSafe({ source, value: '[a](https://b.com/{{site.c}})' })).toBe(false);
    expect(getReports()).toEqual(['Liquid code']);
  });

  it('compares MDX that can’t be read as far as possible', () => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });

    expect(isSafe({ source: '{a', value: '{b' })).toBe(true);
    expect(isSafe({ source: '{a', value: '<B c={d} />' })).toBe(false);
    expect(isSafe({ source: '{a', value: 'b' })).toBe(true);
  });

  it.each(['<!-- a -->', 'a<br>b', '<div class=a>b</div>', '<https://a.b>'])(
    'still finds what’s new in MDX with errors: %s',
    (start) => {
      const { isSafe } = createActiveContentCheck({ format: 'mdx' });
      const source = `${start}\n\n{b} \`{c()}\` \`${TAG}\``;

      expect(isSafe({ source, value: `${source} d` })).toBe(true);
      expect(isSafe({ source, value: source.replace('`{c()}`', '\\{c()\\}') })).toBe(true);
      expect(isSafe({ source, value: source.replace('`{c()}`', '{c()}') })).toBe(false);
      expect(isSafe({ source, value: source.replace(`\`${TAG}\``, TAG) })).toBe(false);
      // It would only be code in Markdown
      expect(isSafe({ source, value: `${source}\n\n    {c()}` })).toBe(false);
      // It would only be HTML in Markdown
      expect(isSafe({ source, value: `${source}\n\n<div>\n[d](javascript:e)\n</div>` })).toBe(
        false,
      );
      // Also once the errors are fixed, when what’s there starts to run
      expect(isSafe({ source, value: '{b} {c()}' })).toBe(false);
      expect(
        isSafe({ source, value: `${source}\n\n<D />`, trustedValues: [{ value: '<D />' }] }),
      ).toBe(true);
    },
  );

  it.each([
    // A backtick in an expression doesn’t start any code
    ['{/* ```js\nb()\n``` */}\n\nc', '\n\n{d()}'],
    ['{/* ```js\nb()\n``` */}\n\nc', '\n\n[d](javascript:e)'],
    ["{'`'} b `c`", ' {d()} `e`'],
    ['b', '\n\nexport const c = d()'],
  ])('finds what’s new in MDX with an HTML comment: %j', (text, added) => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });

    ['', '\uFEFF'].forEach((mark) => {
      const source = `${mark}<!-- a -->\n\n${text}`;

      expect(isSafe({ source, value: `${source} f` })).toBe(true);
      expect(isSafe({ source, value: source + added })).toBe(false);
      expect(isSafe({ source, value: source.replace('<!-- a -->\n\n', '') })).toBe(true);
    });
    expect(
      isSafe({ source: "<!-- a -->\n\n{'`'} b `c`", value: "<!-- a -->\n\n{'`'} {d()} b `c`" }),
    ).toBe(false);
    // What was only code
    expect(
      isSafe({ source: "<!-- a -->\n\n{'`'} `{c()}`", value: "<!-- a -->\n\n{'`'} {c()}" }),
    ).toBe(false);
  });

  it('holds back a change that makes MDX with errors readable', () => {
    const { isSafe } = createActiveContentCheck({ format: 'mdx' });
    // The code span only ends at the last backtick when read as Markdown
    const source = "a<br>b {'`'} {c()} `d`";

    expect(isSafe({ source, value: `${source} e` })).toBe(true);
    expect(isSafe({ source, value: source.replace('<br>', '<br />') })).toBe(false);
  });

  it.each(["{'{'}", '{/* { */}', '{`{`}', '<Code>{"if (a) {"}</Code>'])(
    'checks MDX with a brace in a string or a comment: %s',
    (code) => {
      const { isSafe } = createActiveContentCheck({ format: 'mdx' });
      const source = `a ${code} b\n\n\`<B c={d()} />\``;

      expect(isSafe({ source, value: `${source}\n\ne` })).toBe(true);
      expect(isSafe({ source, value: `a ${code} b\n\n<B c={d()} />` })).toBe(false);
    },
  );

  it('finds a script in a footnote that wasn’t on the page', () => {
    const { isSafe } = createActiveContentCheck();
    const source = 'a\n\n[^b]: <script>c</script>';

    expect(isSafe({ source, value: `d\n\n${source}` })).toBe(true);
    expect(isSafe({ source, value: `a [^b]\n\n[^b]: <script>c</script>` })).toBe(false);
    expect(isSafe({ source, value: 'z[^b]: <script>c</script>' })).toBe(false);
    // The other way around
    expect(isSafe({ source: `a [^b]\n\n[^b]: ${TAG}`, value: `a\n\n[^b]: ${TAG}` })).toBe(true);
  });

  it('finds what’s live after a list right below indented code', () => {
    const { isSafe } = createActiveContentCheck();
    const source = `    a\n7. > b \`c\n   > ${TAG}\``;

    expect(isSafe({ source, value: `${source}\n\nd` })).toBe(true);
    expect(isSafe({ source, value: `    a\n\n7. > b \\\`c\n   > ${TAG}\\\`` })).toBe(false);
  });

  it('doesn’t accept anything if it fails', () => {
    const { isSafe } = createActiveContentCheck();

    vi.stubGlobal('DOMParser', undefined);
    expect(isSafe({ source: 'a', value: TAG })).toBe(false);
    vi.unstubAllGlobals();
    expect(getReports()).toEqual(['unknown, as the check has failed']);
  });

  it('doesn’t accept anything without the parsers', async () => {
    vi.resetModules();

    const { createActiveContentCheck: createCheck } = await import('./check.js');

    expect(createCheck().isSafe({ source: 'a', value: 'b' })).toBe(false);
  });
});

describe('getTrustedValues', () => {
  it('gets the syntax the app has added, with the other syntax in it', () => {
    const editor = createEditor({ nodes: [SyntaxNode] });
    /**
     * Get the values.
     * @returns {ReturnType<typeof getTrustedValues>} Values.
     */
    const getValues = () => editor.read(() => getTrustedValues(editor, []));

    editor.update(
      () => {
        getRoot().append(
          createParagraphNode().append(createSyntaxNode('{{ a }}'), createSyntaxNode('{{ b }}')),
        );
      },
      { discrete: true },
    );
    expect(getValues()).toEqual([]);

    editor.update(
      () => {
        getRoot().getFirstDescendant()?.replace(createAddedSyntaxNode('{{ a }}{{ c }}'));
      },
      { discrete: true },
    );
    expect(getValues()).toEqual([{ value: '{{ a }}{{ c }}', includedSources: ['{{ a }}'] }]);

    // What was a part of the syntax it’s added to is still known, also once the node is changed
    editor.update(
      () => {
        const node = /** @type {SyntaxNode} */ (getRoot().getFirstDescendant());

        node.toggleFormat('bold');
        node.insertAfter(createAddedSyntaxNode('{{ a }}{{ c }}{{ d }}'));
      },
      { discrete: true },
    );
    expect(getValues()).toEqual([
      { value: '{{ a }}{{ c }}', includedSources: ['{{ a }}'] },
      { value: '{{ a }}{{ c }}{{ d }}', includedSources: ['{{ a }}'] },
    ]);

    // Anyone can write the JSON, like in the clipboard
    editor.setEditorState(editor.parseEditorState(JSON.stringify(editor.getEditorState())));
    expect(getValues()).toEqual([]);
  });

  it('gets what each component is exported as, but no other content', () => {
    const component = createTestComponent({ id: 'a', label: 'A', markdown: '<b-c />' });
    const editor = createEditor({ nodes: [/** @type {any} */ (component.node)] });

    editor.update(
      () => {
        getRoot().append(
          createParagraphNode().append(createTextNode('d'), component.createNode()),
          component.createNode(),
        );
      },
      { discrete: true },
    );

    editor.read(() => {
      expect(getTrustedValues(editor, [])).toEqual([]);
      expect(getTrustedValues(editor, [component])).toEqual([
        { value: '<b-c />' },
        { value: '<b-c />' },
      ]);
      expect(getTrustedValues(editor, [component], 'html')).toEqual([
        { value: '<div>A</div>' },
        { value: '<div>A</div>' },
      ]);
    });
  });
});
