import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { mdxSyntax } from '#lib/components/text-editor/syntaxes/mdx/index.js';
import {
  encodeSyntax,
  maskSyntax,
  unmaskSyntax,
  unmaskSyntaxInLinkTitle,
  unmaskSyntaxInTableCell,
  unmaskOriginalSyntax,
} from './mask.js';

describe('maskSyntax()', () => {
  it('hides the syntax, which unmaskSyntax() restores', () => {
    const markdown = 'import a from "a"\n\n*b* <c d={e * f}>g</c> {"🙂"}';
    const masked = maskSyntax(markdown, mdxSyntax);

    expect(masked).not.toMatch(/[{}<>"=🙂]/u);
    expect(unmaskSyntax(masked)).toBe(markdown);
    expect(unmaskSyntax('a')).toBe('a');
  });

  it('keeps Markdown without any syntax', () => {
    expect(maskSyntax('- a\n- b', mdxSyntax)).toBe('- a\n- b');
  });

  it('throws an error if the syntax can’t be read', () => {
    expect(() => maskSyntax('a {b', mdxSyntax)).toThrow('Unsupported MDX syntax at index 2');
  });

  it('restores the syntax in a long code block in linear time', () => {
    expectLinearTime(
      (size) => `{\`\n~~~\n\`}\n~~~js\n${'a {b}\n'.repeat(size)}~~~`,
      (value) => maskSyntax(value, mdxSyntax),
      1000,
    );
  });

  it('hides a whole element with a list within a list item, but only there', () => {
    const element = '<a>\n  - b\n  </a>';

    expect(maskSyntax(`- c\n\n  ${element}`, mdxSyntax)).toBe(`- c\n\n  ${encodeSyntax(element)}`);
    expect(maskSyntax('<a>\n\n- b\n\n</a>', mdxSyntax)).toBe(
      `${encodeSyntax('<a>')}\n\n- b\n\n${encodeSyntax('</a>')}`,
    );
    // Not closed, or nothing but text
    expect(maskSyntax('- <a>\n  - b', mdxSyntax)).toBe(`- ${encodeSyntax('<a>')}\n  - b`);
    expect(maskSyntax('- <a><b>{c}</b></a>', mdxSyntax)).toBe(
      `- ${['<a>', '<b>', '{c}', '</b>', '</a>'].map((source) => encodeSyntax(source)).join('')}`,
    );
  });
});

describe('unmaskOriginalSyntax()', () => {
  it('restores the markers and escapes unmaskSyntax() leaves out', () => {
    const markdown = '> {a\n> + b}\n\n| {c \\| d} |\n\n{e}';
    const masked = maskSyntax(markdown, mdxSyntax);

    expect(unmaskOriginalSyntax(masked)).toBe(markdown);
    expect(unmaskSyntax(masked)).toBe('> {a\n+ b}\n\n| {c | d} |\n\n{e}');
  });
});

describe('unmaskSyntaxInTableCell()', () => {
  it('escapes the pipes and joins the lines', () => {
    expect(unmaskSyntaxInTableCell(`a | ${encodeSyntax('{b |\n  c}')}`)).toBe('a | {b \\| c}');
  });
});

describe('unmaskSyntaxInLinkTitle()', () => {
  it('decodes the escapes in the syntax only, keeping the references', () => {
    const title = `a\\"b ${encodeSyntax('{\\"c\\\\d\\n &#65;&#x42;&amp;}')}`;

    expect(unmaskSyntaxInLinkTitle(title)).toBe('a\\"b {"c\\d\\n &#65;&#x42;&amp;}');
  });

  it('replaces the references to placeholders', () => {
    const source = encodeSyntax('&#0;&#55296;&#x110000;&#xFDD2;');

    expect(unmaskSyntaxInLinkTitle(source)).toBe('&#0;&#55296;&#x110000;\uFFFD');
  });
});
