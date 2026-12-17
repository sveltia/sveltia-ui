import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { encodeMdx, maskMdx, unmaskMdx, unmaskMdxInTableCell, unmaskOriginalMdx } from './mask.js';

describe('maskMdx()', () => {
  it('hides the syntax, which unmaskMdx() restores', () => {
    const markdown = 'import a from "a"\n\n*b* <c d={e * f}>g</c> {"🙂"}';
    const masked = maskMdx(markdown);

    expect(masked).not.toMatch(/[{}<>"=🙂]/u);
    expect(unmaskMdx(masked)).toBe(markdown);
    expect(unmaskMdx('a')).toBe('a');
  });

  it('keeps Markdown without any syntax', () => {
    expect(maskMdx('- a\n- b')).toBe('- a\n- b');
  });

  it('throws an error if the syntax can’t be read', () => {
    expect(() => maskMdx('a {b')).toThrow('Unsupported MDX syntax at index 2');
  });

  it('restores the syntax in a long code block in linear time', () => {
    expectLinearTime(
      (size) => `{\`\n~~~\n\`}\n~~~js\n${'a {b}\n'.repeat(size)}~~~`,
      (value) => maskMdx(value),
      1000,
    );
  });

  it('hides a whole element with a list within a list item, but only there', () => {
    const element = '<a>\n  - b\n  </a>';

    expect(maskMdx(`- c\n\n  ${element}`)).toBe(`- c\n\n  ${encodeMdx(element)}`);
    expect(maskMdx('<a>\n\n- b\n\n</a>')).toBe(
      `${encodeMdx('<a>')}\n\n- b\n\n${encodeMdx('</a>')}`,
    );
    // Not closed, or nothing but text
    expect(maskMdx('- <a>\n  - b')).toBe(`- ${encodeMdx('<a>')}\n  - b`);
    expect(maskMdx('- <a><b>{c}</b></a>')).toBe(
      `- ${['<a>', '<b>', '{c}', '</b>', '</a>'].map((source) => encodeMdx(source)).join('')}`,
    );
  });
});

describe('unmaskOriginalMdx()', () => {
  it('restores the markers and escapes unmaskMdx() leaves out', () => {
    const markdown = '> {a\n> + b}\n\n| {c \\| d} |\n\n{e}';
    const masked = maskMdx(markdown);

    expect(unmaskOriginalMdx(masked)).toBe(markdown);
    expect(unmaskMdx(masked)).toBe('> {a\n+ b}\n\n| {c | d} |\n\n{e}');
  });
});

describe('unmaskMdxInTableCell()', () => {
  it('escapes the pipes and joins the lines', () => {
    expect(unmaskMdxInTableCell(`a | ${encodeMdx('{b |\n  c}')}`)).toBe('a | {b \\| c}');
  });
});
