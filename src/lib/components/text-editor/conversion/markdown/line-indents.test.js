import { describe, expect, it } from 'vitest';

import { getLineIndents } from './line-indents.js';

describe('getLineIndents()', () => {
  it('measures the indentation in columns, along with that of the list content', () => {
    expect(getLineIndents(['a', '  b', '\tc', '1. d', '', '\te', '  - f', 'g'])).toEqual([
      { indent: 0, listColumn: Infinity },
      { indent: 2, listColumn: Infinity },
      { indent: 4, listColumn: Infinity },
      { indent: 0, listColumn: 3 },
      { indent: 0, listColumn: 3 },
      { indent: 4, listColumn: 3 },
      { indent: 2, listColumn: 4 },
      { indent: 0, listColumn: Infinity },
    ]);
  });

  it('doesn’t take the content of a code block for a list', () => {
    /**
     * Get the list column of each line.
     * @param {string[]} lines Lines.
     * @returns {number[]} Columns.
     */
    const getListColumns = (lines) => getLineIndents(lines).map(({ listColumn }) => listColumn);

    expect(getListColumns(['```', '- a', '  - b', 'c', '```', 'd'])).toEqual(
      Array(6).fill(Infinity),
    );
    expect(getListColumns(['- a', '  ```', '  - b', '', '  ```', 'd'])).toEqual([
      2,
      2,
      2,
      2,
      2,
      Infinity,
    ]);
    // It ends with the list item
    expect(getListColumns(['- a', '  ```', '  - b', 'c'])).toEqual([2, 2, 2, Infinity]);
  });
});
