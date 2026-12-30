import { describe, expect, it } from 'vitest';

import {
  addLineBreaks,
  getRawContext,
  joinLines,
  keepIndent,
  unwrapSource,
  wrapSource,
} from './source.js';

describe('getRawContext', () => {
  it.each([
    ['text', '', false, false],
    ['> $$', '> ', false, false],
    ['- $$', '  ', false, false],
    ['> 1. $$', '>    ', false, false],
    // Too long for the number of a list item
    ['1234567890. $$', '', false, false],
    ['## $x$', '', false, true],
    ['> # $x$', '> ', false, true],
    ['| $x$ |', '', true, true],
    ['#hashtag $x$', '', false, false],
  ])('reads what is around the line %s', (line, prefix, isTableRow, isSingleLine) => {
    expect(getRawContext(`a\n${line}`, line.length + 2)).toEqual({
      prefix,
      isTableRow,
      isSingleLine,
    });
  });
});

describe('unwrapSource and wrapSource', () => {
  const plain = { prefix: '', isTableRow: false, isSingleLine: false };
  const quote = { ...plain, prefix: '> ' };
  const list = { ...plain, prefix: '  ' };
  const table = { ...plain, isTableRow: true, isSingleLine: true };

  it.each([
    [quote, '$$\n> x\n> $$', '$$\nx\n$$'],
    [list, '$$\n  x\n  $$', '$$\nx\n$$'],
    [table, '$\\|x\\|$', '$|x|$'],
    [plain, '$$\nx\n$$', '$$\nx\n$$'],
  ])('takes off and puts back the Markdown around an equation (%#)', (context, raw, source) => {
    expect(unwrapSource(raw, context)).toBe(source);
    expect(wrapSource(source, context)).toBe(raw);
  });

  it('writes an equation on one line in a heading', () => {
    expect(wrapSource('$$\nx\n$$', { ...plain, isSingleLine: true })).toBe('$$ x $$');
  });
});

describe('joinLines', () => {
  it('joins lines with a space', () => {
    expect(joinLines('$$\n  a \n  b\n$$')).toBe('$$ a b $$');
  });
});

describe('addLineBreaks', () => {
  it.each([
    ['> ab', 3, '> ', '\n> X\n> '],
    ['> ab', 2, '> ', 'X\n> '],
    ['- ab', 4, '  ', '\n  X'],
    ['a\n- ', 4, '  ', 'X'],
  ])('keeps text apart from a block in %s at %i', (value, index, prefix, expected) => {
    expect(addLineBreaks('X', { value, start: index, end: index, prefix })).toBe(expected);
  });
});

describe('keepIndent', () => {
  it('indents the lines like those of the equation replaced', () => {
    expect(keepIndent('$$\ny\n$$', '$$\n  x\n  $$')).toBe('$$\n  y\n  $$');
  });

  it('leaves the source if there is no indent, or it has it already', () => {
    expect(keepIndent('$$\ny\n$$', '$x$')).toBe('$$\ny\n$$');
    expect(keepIndent('$$\n  y\n  $$', '$$\n  x\n  $$')).toBe('$$\n  y\n  $$');
  });
});
