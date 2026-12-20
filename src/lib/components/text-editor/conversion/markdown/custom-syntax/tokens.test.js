/* eslint-disable no-template-curly-in-string */

import { describe, expect, it } from 'vitest';

import { mdxSyntax } from '#lib/components/text-editor/syntaxes/mdx/index.js';
import { findSyntaxTokens } from './tokens.js';

/**
 * Get the source of the MDX syntax found in the given Markdown.
 * @param {string} markdown Markdown.
 * @returns {string[]} Source of each token.
 */
const getSources = (markdown) =>
  findSyntaxTokens(markdown, mdxSyntax).tokens.map(({ start, end }) => markdown.slice(start, end));

describe('findSyntaxTokens()', () => {
  it('describes each token', () => {
    expect(
      findSyntaxTokens(
        'import a from "a"\n\n<A.b c="d">{e}<f/></A.b><>{/* g */}</><!-- h -->',
        mdxSyntax,
      ),
    ).toEqual({
      tokens: [
        { type: 'statement', start: 0, end: 17 },
        { type: 'tag', start: 19, end: 30, name: 'A.b', kind: 'open' },
        { type: 'expression', start: 30, end: 33 },
        { type: 'tag', start: 33, end: 37, name: 'f', kind: 'self-closing' },
        { type: 'tag', start: 37, end: 43, name: 'A.b', kind: 'close' },
        { type: 'tag', start: 43, end: 45, name: '', kind: 'open' },
        { type: 'comment', start: 45, end: 54 },
        { type: 'tag', start: 54, end: 57, name: '', kind: 'close' },
        { type: 'comment', start: 57, end: 67 },
      ],
    });
  });

  it.each([
    ['a brace in a string', `{'}' + "}" + '\\'}'}`],
    ['a brace in a template literal', '{`} \\` ${`}${a}`} }`}'],
    ['a brace in a comment', '{/* } */ a // }\n}'],
    ['a brace in a regular expression', '{a.replace(/[/}]\\/}/g, b)}'],
    ['a division', '{a / b + (c) / d}'],
    ['a comparison', '{a < b && c > d}'],
    ['a division after an increment', '<a b={c++ / 2} d={e-- / 2}/>'],
    ['comments in a tag', '<a // it\'s\n  b="c" /* > */ d/>'],
    ['a quote in JSX text', `{a && <b title="}">Don't <i/> {c} <></></b>}`],
    ['a keyword before JSX', `{(() => { return <b>Don't</b> })()}`],
    ['a string over lines in an attribute', '<a b="c\n}"/>'],
    ['an unquoted attribute name with symbols', '<a b:c-d x={<b>"</b>} {...{ e }} />'],
  ])('reads %s', (_label, source) => {
    expect(getSources(`a ${source} b`)).toEqual([source]);
  });

  it.each([
    ['escaped syntax', '\\{a \\<b>'],
    ['a code span', '`{a` and ``<b ` {`` and `c\n{`'],
    ['a code block', '```\n{a\n```\n\n~~~\n<b\n~~~'],
    ['an autolink', '<https://example.com/{> and <a@example.com>'],
    ['the destination of a link', '[a](/{b) and [c](</d {e>)'],
    ['a link reference definition', '[a]: /{b "<c"'],
    ['text', 'a < b, c <3 d, e <= f } import g'],
    ['a word starting a paragraph', 'importing a\n\nexported b'],
    ['text starting like a statement', "import duties don't fall\n\nexport it"],
    ['a statement within a paragraph', 'a\nimport b from "b"'],
  ])('leaves out %s', (_label, markdown) => {
    expect(findSyntaxTokens(markdown, mdxSyntax)).toEqual({ tokens: [] });
  });

  it('reads the statements at the start of a block', () => {
    const esm = 'import a from "a"';

    expect(getSources(`# b\n${esm}`)).toEqual([esm]);
    expect(getSources(`***\n${esm}`)).toEqual([esm]);
    expect(getSources(`\`\`\`\nb\n\`\`\`\n${esm}`)).toEqual([esm]);
    expect(getSources(`{b}\n${esm}\nimport c from "c"\n  \nd`)).toEqual([
      '{b}',
      `${esm}\nimport c from "c"`,
    ]);
  });

  it('reads the syntax in a blockquote without the markers', () => {
    expect(getSources('> a <b\n>   c="d"\n> > {e\n> }')).toEqual(['<b\n>   c="d"\n> >', '{e\n> }']);
    expect(getSources('> {a\n> }\n> <b/>')).toEqual(['{a\n> }', '<b/>']);
    expect(getSources('> {a} <b\n> c/>')).toEqual(['{a}', '<b\n> c/>']);
  });

  it('tells the end of a tag at the start of a line from a blockquote', () => {
    expect(getSources('<a\n  b\n> {c(\nd)}')).toEqual(['<a\n  b\n>', '{c(\nd)}']);
  });

  it.each([
    'import "a"',
    'import * as a from "b"',
    'import {\n  a,\n} from "b"',
    'import a, { b } from "c"',
    'import a\n  from "b"',
    'import /* it\'s */ a from "b"',
    'import a // }\nfrom "b"',
    'export { a }',
    'export * from "a"',
    'export default a',
    'export const a = 1',
    'export async function a() {}',
  ])('reads the statement %j', (source) => {
    expect(getSources(`${source}\n\na`)).toEqual([source]);
  });

  it('reads past what looks like a code block in the syntax', () => {
    expect(getSources('{/*\n```\nb\n```\n*/}\n\n{a}')).toEqual(['{/*\n```\nb\n```\n*/}', '{a}']);
  });

  it.each([
    ['an expression that isn’t closed', 'a {b', 2],
    ['mismatched brackets', '{a(b]}', 0],
    ['a string that isn’t closed', `{'a\n'}`, 0],
    ['a template literal that isn’t closed', '{`a}', 0],
    ['an expression in a template literal that isn’t closed', '{`${a`}', 0],
    ['a comment that isn’t closed', '{/* a }', 0],
    ['a line comment that hides the end', '{a // }', 0],
    ['an invalid element in an expression', '{<a , />}', 0],
    ['an element that isn’t closed in an expression', '{<a>b}', 0],
    ['an invalid expression in an element', '{<a>{b</a>}', 0],
    ['a tag that isn’t closed', '<a b', 0],
    ['an attribute that isn’t closed', '<a b="c>', 0],
    ['an attribute expression that isn’t closed', '<a b={c>', 0],
    ['an HTML comment that isn’t closed', '<!-- a', 0],
    ['a statement that isn’t closed', 'import { a', 0],
  ])('stops at %s', (_label, markdown, errorIndex) => {
    expect(findSyntaxTokens(markdown, mdxSyntax)).toEqual({ tokens: [], errorIndex });
  });

  it('stops at an expression nested too deeply to be read', () => {
    expect(findSyntaxTokens(`a ${'{'.repeat(100000)}`, mdxSyntax)).toEqual({
      tokens: [],
      errorIndex: 2,
    });
  });

  it('reads a long document in linear time', () => {
    const start = performance.now();

    findSyntaxTokens('a <b c={d}>e</b> `f` '.repeat(5000), mdxSyntax);
    findSyntaxTokens('`'.repeat(5001), mdxSyntax);

    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('findSyntaxTokens() with a faulty syntax', () => {
  it.each([
    ['doesn’t go past the index', { start: 2, end: 2 }],
    ['goes back', { start: 2, end: 0 }],
    ['starts elsewhere', { start: 0, end: 3 }],
    ['ends after the text', { start: 2, end: 20 }],
  ])('can’t read a token that %s', (_label, range) => {
    const syntax = {
      name: 'faulty',
      startCharacters: '{',
      /**
       * Read a token with the given range at any brace.
       * @param {string} text Text.
       * @param {number} index Index.
       * @returns {any} Token.
       */
      readToken: (text, index) => (text[index] === '{' ? { type: 'expression', ...range } : null),
    };

    expect(findSyntaxTokens('a {b}', syntax)).toEqual({ tokens: [], errorIndex: 2 });
  });
});
