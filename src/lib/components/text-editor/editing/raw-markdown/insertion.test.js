import { describe, expect, it } from 'vitest';

import {
  applyRawTextEdit as apply,
  createRawTextState as state,
} from '#lib/test-utils/raw-text.js';
import { insertLink, insertMarkdown } from './insertion.js';

describe('insertLink', () => {
  it('links the selected text', () => {
    const current = state('See |the docs|.');

    expect(apply(current, insertLink(current, { url: 'https://example.com' }))).toBe(
      'See [the docs](https://example.com)|.',
    );
  });

  it('keeps the whitespace around the selected text out of the link', () => {
    const current = state('See |docs |here');

    expect(apply(current, insertLink(current, { url: '/a' }))).toBe('See [docs](/a)| here');
  });

  it('uses the given text, or the URL without text', () => {
    const current = state('See |');

    expect(apply(current, insertLink(current, { url: '/a', text: ' Docs ' }))).toBe(
      'See [Docs](/a)|',
    );
    expect(apply(current, insertLink(current, { url: '/a', text: '' }))).toBe('See [/a](/a)|');
  });

  it('escapes the text and encloses a URL with special characters', () => {
    const current = state('|');

    expect(apply(current, insertLink(current, { url: '/a b(c)', text: '[x]' }))).toBe(
      '[\\[x\\]](</a b(c)>)|',
    );
    expect(apply(current, insertLink(current, { url: '/<a>', text: 'x' }))).toBe(
      '[x](</%3Ca%3E>)|',
    );
  });
});

describe('insertMarkdown', () => {
  /**
   * Insert Markdown into the marked value.
   * @param {string} marked Value with markers.
   * @param {string} markdown Markdown.
   * @param {boolean} [block] Whether it’s a block.
   * @returns {string} Result with markers.
   */
  const insert = (marked, markdown, block) =>
    apply(state(marked), insertMarkdown(state(marked), markdown, { block }));

  it('inserts inline content as is', () => {
    expect(insert('A |B', '![x](y)')).toBe('A ![x](y)|B');
    expect(insert('A |old| B', '[x]')).toBe('A [x]| B');
  });

  it('separates a block from the surrounding text with blank lines', () => {
    expect(insert('|', 'BLOCK', true)).toBe('BLOCK\n\n|');
    expect(insert('Before |After', 'BLOCK', true)).toBe('Before\n\nBLOCK\n\n|After');
    expect(insert('Before\n|After', 'BLOCK', true)).toBe('Before\n\nBLOCK\n\n|After');
    expect(insert('Before\n\n|\n\nAfter', 'BLOCK', true)).toBe('Before\n\nBLOCK|\n\nAfter');
    expect(insert('Before|\nAfter', 'BLOCK', true)).toBe('Before\n\nBLOCK\n|\nAfter');
  });
});
