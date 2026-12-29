import { describe, expect, it } from 'vitest';

import { getColumn, getIndent, getItemColumn } from './columns.js';

describe('getColumn', () => {
  it.each([
    ['', undefined, 0],
    ['  ', undefined, 2],
    ['\t', undefined, 4],
    ['  \t', undefined, 4],
    ['\t', 2, 4],
    [' \t ', 4, 9],
  ])('gets the column after %j from %j', (lineStart, startColumn, result) => {
    expect(getColumn(lineStart, startColumn)).toBe(result);
  });
});

describe('getIndent', () => {
  it.each([
    ['a', 0],
    ['  a b', 2],
    [' \ta', 4],
    ['   ', 3],
    ['\u3000a', 0],
  ])('gets the column the text of %j starts at', (line, result) => {
    expect(getIndent(line)).toBe(result);
  });
});

describe('getItemColumn', () => {
  it.each([
    [1, 2, undefined, 2],
    [1, 5, undefined, 5],
    // The rest of the whitespace is a part of indented code
    [1, 6, undefined, 2],
    [2, 4, true, 3],
  ])(
    'gets the column after a marker to %i with text at %i',
    (markerEnd, column, isEmpty, result) => {
      expect(getItemColumn(markerEnd, column, isEmpty)).toBe(result);
    },
  );
});
