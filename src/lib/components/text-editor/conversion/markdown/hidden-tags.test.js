import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { hideTagsInCodeSpans, hideTagsInLinks } from './hidden-tags.js';

/**
 * Show the placeholder of a hidden `<` as `«`.
 * @param {string} value Processed Markdown.
 * @returns {string} Markdown.
 */
const show = (value) => value.replaceAll('\uFDDB', '«');

describe('hideTagsInLinks()', () => {
  it.each([
    ['[a](b "c\n<d>")', '[a](b "c\n«d>")'],
    ['[a](\n<b c>)', '[a](\n«b c>)'],
    ["[a](b\n'<c>'\n) <d>", "[a](b\n'«c>'\n) <d>"],
    ['> [a](b (c\n> <d>)) <e>', '> [a](b (c\n> «d>)) <e>'],
    ['> [a](b "c\n<d>")', '> [a](b "c\n«d>")'],
    ['- [a](b "c\n  <d>")', '- [a](b "c\n  «d>")'],
    ['[a\\\\](b "c\n<d>")', '[a\\\\](b "c\n«d>")'],
    ['[a](b "c)d\n<e>")', '[a](b "c)d\n«e>")'],
    ['[a](b "c\n{d}")', '[a](b "c\n\uFDDCd}")'],
    ['[a](/`) `<b>`', '[a](/\uFDDD) `<b>`'],
    ['[a](b "`<c>")', '[a](b "\uFDDD«c>")'],
    ['x](`<b>`)', 'x](\uFDDD«b>\uFDDD)'],
    ['- a\n\n    [b](\n    <c>)', '- a\n\n    [b](\n    «c>)'],
    ['- a\n\n  b\n\n    [c](\n    <d>)', '- a\n\n  b\n\n    [c](\n    «d>)'],
  ])('hides the tags in %j', (value, result) => {
    expect(show(hideTagsInLinks(value))).toBe(result);
  });

  it.each([
    ['[a](b "<c>")\n<d>'],
    ['[a](\n<b>c</b>)'],
    ['[a](b "c\n\n<d>")'],
    ['[a](b "c\n- <d>e</d>")'],
    ['[a](b "c\n> <d>")'],
    ['> [a](b "c\n> > <d>")'],
    ['[a](b "c\n```\n<d>")\n```'],
    ['[a](b\nc)'],
    ['[a\\](\n<b />)'],
    ['[a](<b> "c")'],
    ['[a](b {c})'],
    ['a `b[0](` c `)` d'],
    ['a\n\n    [b](\n    <c>)'],
    ['- a\n\nb\n\n    [c](\n    <d>)'],
    ['\\\\[a\\](b "c\n<d>")'],
  ])('leaves %j alone', (value) => {
    expect(hideTagsInLinks(value)).toBe(value);
  });

  it('takes linear time', () => {
    expectLinearTime((size) => `<b> [a](${' \n'.repeat(size)}c`, hideTagsInLinks, 5000);
    expectLinearTime((size) => `<b> [a](b${' '.repeat(size)}\nc`, hideTagsInLinks, 5000);
    expectLinearTime((size) => `${'- '.repeat(size)}[a](b) <c>`, hideTagsInLinks, 2000);
    expectLinearTime(
      (size) => `${'- '.repeat(size)}${'+ '.repeat(size)}<c>`,
      hideTagsInLinks,
      1000,
    );
  });
});

describe('hideTagsInCodeSpans()', () => {
  it.each([
    ['a`b\n<c>` <d>', 'a`b\n«c>` <d>'],
    ['> a`b\n> <c>` d', '> a`b\n> «c>` d'],
    ['> a`b\n<c>` d', '> a`b\n«c>` d'],
    ['`a\n| <b>` c', '`a\n| «b>` c'],
    ['--\n`a\n| <b>` c', '--\n`a\n| «b>` c'],
    ['a|b|c\n|-|\n`d\n<e>`', 'a|b|c\n|-|\n`d\n«e>`'],
    ['a\n\n:-|\n`b\n| <c>` d', 'a\n\n:-|\n`b\n| «c>` d'],
    ['> a |\n- | -\n`b\n| <c>` d', '> a |\n- | -\n`b\n| «c>` d'],
    ['> | a |\n> | - |\n`b\n| <c>` d', '> | a |\n> | - |\n`b\n| «c>` d'],
  ])('hides the tags in %j', (value, result) => {
    expect(show(hideTagsInCodeSpans(value))).toBe(result);
  });

  it.each([
    ['`<a>`\n<b>'],
    ['a`b\n\n<c>` d'],
    ['a`b\n- <c>` d'],
    ['# a`b\n<c>` d'],
    ['| a` |\n| --- |\n| <b>c</b> |\n| d` |'],
    ['a|b\n-|-\n`d\n| <e>`'],
    ['> | a` |\n> | --- |\n> | <b>c</b> |\n> | d` |'],
  ])('leaves %j alone', (value) => {
    expect(hideTagsInCodeSpans(value)).toBe(value);
  });
});
