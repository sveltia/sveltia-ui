// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import { fromMarkdown } from 'mdast-util-from-markdown';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { parseWithTagFix, removeTextMarks } from './misread-tags.js';
import { findActiveContent } from './parsers.js';

const TAG = '<img src=x onerror=a>';

/**
 * Get the descriptions of what each parser finds in Markdown.
 * @param {string} markdown Markdown.
 * @returns {string[][]} Descriptions.
 */
const getDescriptions = (markdown) => {
  const { CommonMark = [], GFM = [] } = findActiveContent(markdown, 'markdown');

  return [CommonMark, GFM].map((items) => items.map(({ description }) => description));
};

describe('Tags the parser misreads', () => {
  it.each([
    `> a\n<b>\n    ${TAG}`,
    `> a\n<b>\n\t${TAG}`,
    `> a\r\n<b>\r\n    ${TAG}`,
    `> a\n</b>\n    ${TAG}`,
    `> a\n<b>\n<i>\n    ${TAG}`,
    `> a\n<b>\nc\n<i>\n    ${TAG}`,
    `> a\n<b>\n===\n<i>\n    ${TAG}`,
    `- a\n<b>\n    ${TAG}`,
    `> - a\n<b>\n    ${TAG}`,
    `> - a\n> <b>\n>     ${TAG}`,
    `1. a\n   - b\n<b>\n      ${TAG}`,
    `> a\n${'<b>\n'.repeat(50)}    ${TAG}`,
    `> - a\n${'> <b>\n'.repeat(50)}>     ${TAG}`,
    `> - a\n>   > - b\n> <b>\n<i>\n>     ${TAG}`,
  ])('finds what’s on the lines after one: %j', (markdown) => {
    const found = ['<img onerror="a">'];

    expect(getDescriptions(markdown)).toEqual([found, found]);
  });

  it('finds a link after one', () => {
    const found = ['<a href="javascript:c">'];

    expect(getDescriptions('- a\n<b>\n    [b](javascript:c)')).toEqual([found, found]);
  });

  it.each([
    // Code spans in the paragraph
    `> a\n<b>\n    \`${TAG}\``,
    `- a\n<b>\n  \`${TAG}\``,
    // HTML in a list item, which can start right after a paragraph
    '- a\n    <div>\n    [b](javascript:c)',
    // Indented code
    `> a\n<b>\n\n    ${TAG}`,
    `> a\n<!-- b -->\n    ${TAG}`,
    `> a\n# b\n    ${TAG}`,
    `a\n> <b>\n\n    ${TAG}`,
  ])('finds nothing in code: %j', (markdown) => {
    expect(getDescriptions(markdown)).toEqual([[], []]);
  });

  it.each(['a\n<b>\n    c', '> a\n<div>\nc', 'a\n> <b>\n> c', '- a\n\n  <b>\n  c', '> a\n\n<b>'])(
    'leaves what’s read right as it is: %j',
    (markdown) => {
      expect(parseWithTagFix(markdown, fromMarkdown)).toEqual({
        tree: fromMarkdown(markdown),
        markdown,
      });
    },
  );

  it.each([
    [`    a\n7. > b \`c\n   > ${TAG}\``, []],
    [`    a\n-\n  \`b\n  ${TAG}\``, []],
    [`>     a\n> 7. > b \`c\n>    > ${TAG}\``, []],
    [`    a\n7. ${TAG}`, ['<img onerror="a">']],
  ])('reads a list right below indented code: %j', (markdown, found) => {
    expect(getDescriptions(markdown)).toEqual([found, found]);
  });

  it('leaves no mark', () => {
    const { markdown } = parseWithTagFix('> a\n<b>\n  <i>', fromMarkdown);

    expect(markdown).not.toBe('> a\n<b>\n  <i>');
    expect(removeTextMarks(markdown)).toBe('> a\n<b>\n  <i>');
    expect(getDescriptions('> a\n<b>\n<img title="\n<b>" src="javascript:c\n<d>">').flat()).toEqual(
      Array(2).fill('<img src="javascript:c <d>">'),
    );
  });

  it.each([
    '<b>\n',
    '<b>\nc\n',
    '<b>\n===\n',
    '<b>\n**c**\n',
    '<b>\n# c\n',
    '<b>\n\n> a\n',
    '<b>\n    c\n',
  ])('takes linear time and two parses at most: %j', (piece) => {
    /**
     * Trees by the Markdown, as the parser itself takes quadratic time on such lines.
     * @type {Map<string, any>}
     */
    const trees = new Map();

    /**
     * Fix Markdown.
     * @param {string} markdown Markdown.
     * @returns {number} How many times it was parsed.
     */
    const fix = (markdown) => {
      let count = 0;

      parseWithTagFix(markdown, (source) => {
        count += 1;

        const tree = trees.get(source) ?? fromMarkdown(source);

        trees.set(source, tree);

        return tree;
      });

      return count;
    };

    expect(fix(`> a\n${piece.repeat(50)}`)).toBeLessThanOrEqual(2);
    expectLinearTime(
      (length) => {
        const markdown = `> a\n${piece.repeat(length)}`;

        fix(markdown);

        return markdown;
      },
      fix,
      60,
    );
  });
});
