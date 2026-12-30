// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { findActiveContent } from './parsers.js';

const TAG = '<img src=x onerror=a>';

/**
 * Get the kinds of what’s found in a value.
 * @param {string} value Value.
 * @param {'markdown' | 'mdx' | 'html'} [format] Format.
 * @returns {Record<string, string[] | undefined>} Kinds by the name of the parser.
 */
const getKinds = (value, format = 'markdown') =>
  Object.fromEntries(
    Object.entries(findActiveContent(value, format)).map(([name, content]) => [
      name,
      content?.map(({ kind }) => kind),
    ]),
  );

describe('findActiveContent', () => {
  it.each([
    [TAG, 'event handler'],
    ['<script>a</script>', '<script> element'],
    ['<p srcdoc="a">', 'srcdoc attribute'],
    ['[a](javascript:b)', 'script or data URL'],
    ['a\n{: onclick="b"}', 'attribute list'],
    ['a\n{: .b href="javascript:c"}', 'attribute list'],
    // Other ways to write one
    ['a\n{:onclick="b"}', 'attribute list'],
    ['a\n{: onclick="b" c="}', 'attribute list'],
    ['a\n{: onclick="b" don\'t}', 'attribute list'],
    ['a\n{: onclick="b" {}', 'attribute list'],
    ['a\n{: onclick="b(`1`)"}', 'attribute list'],
    ['a\n{: onclick="b" title="*c*"}', 'attribute list'],
    ['a\n{:\nonclick="b"}', 'attribute list'],
    ['a \\\\{: onclick="b"}', 'attribute list'],
    ['a\n{: href="&#106;avascript:b"}', 'attribute list'],
    ['<body onload="a">', 'event handler'],
    ['<html onclick="a">', 'event handler'],
    ['<noscript><i>a</i></noscript>', '<noscript> element'],
    ['<div><template shadowrootmode="open"><i>a</i></template></div>', 'shadow root'],
    ['<svg><animate values="#;javascript:a"></animate></svg>', 'script or data URL'],
  ])('gives the kind of what’s in Markdown: %j', (value, kind) => {
    expect(getKinds(value)).toEqual({
      CommonMark: [kind],
      GFM: [kind],
      kramdown: [kind],
      template: [kind, kind],
    });
  });

  it.each([
    'a\n{: .b title="c"}',
    'a \\{: onclick="b"}',
    '`{: onclick="a"}`',
    'http://a.com {b}',
    `\`${TAG}\``,
    'a\n{: b}',
    '<template><i onclick="a"></i></template>',
    '<noscript>a</noscript>',
  ])('finds nothing in %j', (value) => {
    expect(getKinds(value)).toEqual({
      CommonMark: [],
      GFM: [],
      kramdown: [],
      template: [],
    });
  });

  it('finds an attribute list next to a link', () => {
    expect(getKinds('<http://a.com>{: onclick="c"}').CommonMark).toEqual(['attribute list']);
    // That’s only text for kramdown
    expect(getKinds('http://a.com{: onclick="c"}').CommonMark).toEqual([]);
  });

  it.each([
    [`\`${TAG}\`\``, 0],
    [`\`a\n${TAG}\`\``, 0],
    [`\\\`${TAG}\\\`\``, 1],
    // Not a code span
    [`\`\`${TAG}\``, 1],
    [`a \` b ${TAG} \`\``, 1],
    [`\`a\n\n${TAG}\`\``, 1],
  ])('reads a code span like kramdown: %j', (value, count) => {
    const { GFM, kramdown } = findActiveContent(value, 'markdown');

    expect(GFM).toHaveLength(1);
    expect(kramdown).toHaveLength(count);
  });

  it.each([
    ['unclosed ones', (/** @type {number} */ size) => '{:'.repeat(size)],
    ['a long name', (/** @type {number} */ size) => `{:${'a'.repeat(size)}}`],
    ['ones after code', (/** @type {number} */ size) => '`a`{:b}'.repeat(size / 5)],
    [
      'references',
      (/** @type {number} */ size) => `${'{:a:b} '.repeat(size / 5)}\n{:b:onclick="c"}`,
    ],
    [
      'ones after spaces',
      (/** @type {number} */ size) => `a\n${' '.repeat(size)}${'{:a}'.repeat(size / 4)}`,
    ],
    ['a marker with spaces', (/** @type {number} */ size) => `<b>\n-${' '.repeat(size)}{:a}`],
    ['ones on lines', (/** @type {number} */ size) => `a\n\n${'{:.a}\n'.repeat(size / 5)}`],
    ['definitions', (/** @type {number} */ size) => `a\n\n${'{:a:b c}\n'.repeat(size / 5)}`],
    ['blocks', (/** @type {number} */ size) => `a\n\n${'{:.a}\n\n'.repeat(size / 5)}`],
  ])('reads attribute lists in linear time: %s', (_name, getValue) => {
    expectLinearTime(getValue, (value) => findActiveContent(value, 'markdown'), 1000);
  });

  it.each([
    ['- $$\n\n{a}\n\n$$', 1],
    ['1. a\n\n   $$\n   b\n\n{c}\n\n$$', 1],
    ['> $$\n> a\n\n{b}\n\n$$', 1],
    ['- $$\n  {a}\n\n  {b}\n  $$', 0],
    ['> $$\n> {a}\n> $$', 0],
  ])('ends an equation in MDX along with the block it’s in: %j', (value, count) => {
    expect(findActiveContent(value, 'mdx', undefined, { math: true }).MDX).toHaveLength(count);
  });

  it('finds a reference to an active attribute list', () => {
    const list = '{:a: onclick="b"}';

    /**
     * Get the descriptions of what’s found.
     * @param {string} value Markdown.
     * @returns {string[] | undefined} Descriptions.
     */
    const getLists = (value) =>
      findActiveContent(value, 'markdown').CommonMark?.map(({ description }) => description);

    expect(getLists(`${list}\n\nc\n{:a}`)).toEqual([list, '{:a}']);
    expect(getLists(`${list}\n\nc\n{: .d a}`)).toEqual([list, '{: .d a}']);
    expect(getLists(`${list}\n\n{:e: a}\n\nc\n{:e}`)).toEqual([list, '{:e: a}', '{:e}']);
    expect(getLists(`${list}\n\nc\n\\{:a}\n{:b}`)).toEqual([list]);
  });

  it('tells what’s in a footnote without any reference', () => {
    const { CommonMark, GFM } = findActiveContent(`[^a]: c ${TAG}\n\nb`, 'markdown');
    const item = { kind: 'event handler', description: '<img onerror="a">' };

    expect(CommonMark).toEqual([item]);
    expect(GFM).toEqual([{ ...item, isUnused: true }]);
    expect(findActiveContent(`[^a]: c ${TAG}\n\nb [^a]`, 'markdown').GFM).toEqual([item]);
    // Only referred to in a footnote that is or isn’t on the page itself
    expect(findActiveContent(`[^a]: c ${TAG}\n\n[^c]: d [^a]\n\nb [^c]`, 'markdown').GFM).toEqual([
      item,
    ]);
    expect(findActiveContent(`[^a]: c ${TAG}\n\n[^c]: d [^a]`, 'markdown').GFM).toEqual([
      { ...item, isUnused: true },
    ]);
  });

  it('reads MDX', () => {
    /**
     * Get the result with the same kinds for both parsers.
     * @param {string[] | undefined} kinds Kinds.
     * @returns {Record<string, string[] | undefined>} Result.
     */
    const both = (kinds) => ({ MDX: kinds, 'MDX with JavaScript': kinds });

    expect(getKinds('import A from "a"\n\nb {c} <A d={e}>f</A> `{g}`\n\n    {h}', 'mdx')).toEqual(
      both(['MDX module', 'MDX expression', 'MDX expression', 'JSX element']),
    );
    expect(getKinds('<A {...b} />', 'mdx')).toEqual(both(['JSX element']));
    expect(getKinds('- export your data', 'mdx')).toEqual(both([]));
    expect(getKinds('important <b>a</b> \\{b}', 'mdx')).toEqual(both([]));
    expect(getKinds('{a', 'mdx')).toEqual(both(undefined));
  });

  it.each([
    ["a {'{'} b", "{'{'}"],
    ['{/* { */}', '{/* { */}'],
    ['a {`{`} b', '{`{`}'],
    ["{'}' + b}", "{'}' + b}"],
    ['<A b={"}"} />', '<A b={"}"} />'],
    ['<A b={"}"}>c</A>', '<A b={"}"}>'],
    ['> <A b>\n> c\n> </A>', '<A b>'],
  ])('reads a brace in a string or a comment in MDX: %s', (value, description) => {
    expect(findActiveContent(value, 'mdx')['MDX with JavaScript']).toEqual([
      { kind: expect.any(String), description },
    ]);
  });

  it('gives up on an expression with too many braces', () => {
    const start = performance.now();

    expect(getKinds(`{"${'}'.repeat(19000)}"}`, 'mdx')['MDX with JavaScript']).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('reads HTML', () => {
    expect(getKinds(`<p>${TAG}</p><code>&lt;script></code>`, 'html')).toEqual({
      HTML: ['event handler'],
      template: ['event handler'],
    });
  });

  it.each([
    ['a $\\frac{b}{c}$ d', 0],
    ['$$\n\\frac{b}{c}\n$$', 0],
    ['a $\\{b$ c', 0],
    // Not equations
    ['a $5 {b} c', 1],
    ['`$` {b} `$`', 1],
    ['\\$ {b} \\$', 1],
    ['{a$b} c$ d', 1],
    ['<A b="$1" c={d} e="$2" />', 1],
  ])('reads equations in MDX if math is rendered: %s', (value, count) => {
    expect(findActiveContent(value, 'mdx', undefined, { math: true }).MDX).toHaveLength(count);
  });

  it('tells how text has to be escaped for a tag to be active', () => {
    const tag = '<p onclick="a">';

    const { CommonMark } = findActiveContent(
      `<p onclick="b">\n<!-- c\n\n\`-->\`\n\n${tag}`,
      'markdown',
    );

    expect(CommonMark).toEqual([
      { kind: 'event handler', description: '<p onclick="b">' },
      { kind: 'event handler', description: '<p onclick="a">', onlyIf: 'minimal' },
    ]);
  });
});
