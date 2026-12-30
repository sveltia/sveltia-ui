/* eslint-disable jsdoc/require-jsdoc */
/* eslint-disable max-classes-per-file */

import { $createTableCellNode as createTableCellNode } from '@lexical/table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BLOCK_SYNTAX_ESCAPE } from './block-escape.js';
import { WHITESPACE_INLINE_CODE } from './inline-code.js';
import { RAW_ADDRESS, RAW_HTML, RAW_SYNTAX, UNREAD_MARKERS } from './raw-syntax.js';
import { createTableTransformer, getTableColumnsSize, mapToTableCells } from './table.js';

const tableMockState = vi.hoisted(() => ({
  convertFromMarkdownString: vi.fn(),
  convertToMarkdownString: vi.fn(),
  /** Stand-in for the standard Markdown transformers. */
  standardTransformer: { type: 'standard' },
  /** @type {any[]} */
  createdTables: [],
}));

vi.mock('@lexical/markdown', () => ({
  $convertFromMarkdownString: tableMockState.convertFromMarkdownString,
  $convertToMarkdownString: tableMockState.convertToMarkdownString,
  CHECK_LIST: { regExp: /(?!)/ },
  LINK: {},
  TRANSFORMERS: [tableMockState.standardTransformer],
}));

vi.mock('@lexical/table', () => {
  class TableCellNode {
    constructor(headerState = 0) {
      this.__kind = 'table-cell';
      this.__headerState = headerState;
      this.text = '';
    }

    /**
     * Set header styles.
     * @param {number} headerState Header state value.
     */
    setHeaderStyles(headerState) {
      this.__headerState = headerState;
    }

    /**
     * Check the header state.
     * @param {number} headerState Header state value.
     * @returns {boolean} Result.
     */
    hasHeaderState(headerState) {
      return this.__headerState === headerState;
    }

    /**
     * Set the alignment.
     * @param {string} format Alignment.
     */
    setFormat(format) {
      this.__format = format;
    }

    getFormatType() {
      return this.__format ?? '';
    }
  }

  class TableRowNode {
    constructor() {
      this.__kind = 'table-row';
      /** @type {any[]} */
      this.children = [];
    }

    /**
     * Append cells to this row.
     * @param {...any[]} cells Cells to append.
     */
    append(...cells) {
      this.children.push(...cells);
    }

    getChildren() {
      return this.children;
    }

    getChildrenSize() {
      return this.children.length;
    }
  }

  class TableNode {
    constructor() {
      this.__kind = 'table';
      /** @type {any[]} */
      this.children = [];
    }

    /**
     * Append rows to this table.
     * @param {...any[]} rows Rows to append.
     */
    append(...rows) {
      this.children.push(...rows);
    }

    getChildren() {
      return this.children;
    }

    getFirstChild() {
      return this.children[0] ?? null;
    }

    selectEnd() {
      this.selected = true;
    }
  }

  return {
    $createTableCellNode: vi.fn((headerState) => new TableCellNode(headerState)),
    $createTableNode: vi.fn(() => {
      const table = new TableNode();

      table.selectEnd = vi.fn();
      tableMockState.createdTables.push(/** @type {any} */ (table));
      return table;
    }),
    $createTableRowNode: vi.fn(() => new TableRowNode()),
    $isTableCellNode: vi.fn((node) => node?.__kind === 'table-cell'),
    $isTableNode: vi.fn((node) => node?.__kind === 'table'),
    $isTableRowNode: vi.fn((node) => node?.__kind === 'table-row'),
    TableCellHeaderStates: { NO_STATUS: 0, ROW: 1 },
    TableCellNode,
    TableNode,
    TableRowNode,
  };
});

vi.mock('lexical', () => ({
  $createTextNode: vi.fn(),
  $getState: vi.fn(() => ''),
  $setState: vi.fn(),
  createState: vi.fn(() => ({})),
  $createLineBreakNode: vi.fn(),
  $isLineBreakNode: vi.fn(() => false),
  LineBreakNode: class {},
  $isParagraphNode: vi.fn((node) => node?.__kind === 'paragraph'),
  $isTextNode: vi.fn((node) => node?.__kind === 'text'),
  TextNode: class {},
}));

const TABLE = createTableTransformer();

describe('TABLE transformer', () => {
  beforeEach(() => {
    tableMockState.convertFromMarkdownString.mockReset();
    tableMockState.convertToMarkdownString.mockReset();
    tableMockState.createdTables = [];
    tableMockState.convertFromMarkdownString.mockImplementation((text, _transformers, cell) => {
      cell.text = text.trim();
    });
    tableMockState.convertToMarkdownString.mockImplementation((_, cell) => cell.text ?? '');
  });

  it('should have the correct type', () => {
    expect(TABLE.type).toBe('element');
  });

  it('should have TableNode, TableRowNode, and TableCellNode in dependencies', () => {
    expect(TABLE.dependencies).toHaveLength(3);
  });

  it('regExp should match a table row line', () => {
    expect(TABLE.regExp.test('| foo | bar |')).toBe(true);
    expect(TABLE.regExp.test('| single |')).toBe(true);
  });

  it('regExp should not match lines without pipe borders', () => {
    expect(TABLE.regExp.test('foo bar')).toBe(false);
    expect(TABLE.regExp.test('- item')).toBe(false);
  });

  it('export should return null for a non-table node', () => {
    const fakeNode = { __type: 'paragraph' };

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBeNull();
  });

  it('export should serialize table rows to markdown with divider rows', () => {
    const cellA = {
      __kind: 'table-cell',
      __headerState: 0,
      text: 'Alpha',
      getFormatType: () => '',
    };

    const cellB = { __kind: 'table-cell', __headerState: 1, text: 'Beta', getFormatType: () => '' };

    const rowA = {
      __kind: 'table-row',
      getChildren: () => [cellA, cellB],
    };

    const fakeNode = {
      __kind: 'table',
      getChildren: () => [rowA],
    };

    tableMockState.convertToMarkdownString.mockImplementation((_, cell) => cell.text);

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBe(
      '| Alpha | Beta |\n| --- | --- |',
    );
  });

  it('should mark divider rows as header rows when replacing a table', () => {
    const firstCell = { __kind: 'table-cell', setHeaderStyles: vi.fn(), setFormat: vi.fn() };
    const secondCell = { __kind: 'table-cell', setHeaderStyles: vi.fn(), setFormat: vi.fn() };

    const lastRow = {
      __kind: 'table-row',
      getChildren: () => [firstCell, secondCell],
    };

    const table = {
      __kind: 'table',
      getChildren: () => [lastRow],
    };

    const parentNode = {
      getPreviousSibling: () => table,
      remove: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| --- | --- |'], true);

    expect(parentNode.remove).toHaveBeenCalled();
    expect(firstCell.setHeaderStyles).toHaveBeenCalledWith(1, 1);
    expect(secondCell.setHeaderStyles).toHaveBeenCalledWith(1, 1);
  });

  it('should take a row of empty cells as a header row, not a divider row', () => {
    const parentNode = {
      getPreviousSibling: () => null,
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['|  |  |'], true);

    expect(parentNode.replace).toHaveBeenCalled();
    expect(tableMockState.createdTables[0].children[0].children).toHaveLength(2);
  });

  it('should skip non-row entries and non-cell entries while exporting', () => {
    const cell = { __kind: 'table-cell', __headerState: 0, text: 'Alpha' };

    const fakeNode = {
      __kind: 'table',
      getChildren: () => [
        { __kind: 'paragraph' },
        {
          __kind: 'table-row',
          getChildren: () => [cell, { __kind: 'paragraph' }],
        },
      ],
    };

    tableMockState.convertToMarkdownString.mockImplementation((_, cellNode) => cellNode.text);

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBe('| Alpha |');
  });
  it('should skip non-table-cell nodes while setting header styles on divider rows', () => {
    const firstCell = { __kind: 'table-cell', setHeaderStyles: vi.fn(), setFormat: vi.fn() };
    const nonCell = { __kind: 'element' };

    const lastRow = {
      __kind: 'table-row',
      getChildren: () => [firstCell, nonCell],
    };

    const table = {
      __kind: 'table',
      getChildren: () => [lastRow],
    };

    const parentNode = {
      getPreviousSibling: () => table,
      remove: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| --- | --- |'], true);

    expect(firstCell.setHeaderStyles).toHaveBeenCalled();
    expect(parentNode.remove).toHaveBeenCalled();
  });
  it('should stop collecting rows when a previous sibling paragraph has multiple children', () => {
    const parentNode = {
      getPreviousSibling: () => ({
        __kind: 'paragraph',
        getChildrenSize: () => 2,
      }),
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should create a table from a paragraph row and replace the paragraph node', () => {
    const parentNode = {
      getPreviousSibling: () => null,
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| one | two |'], true);

    expect(parentNode.replace).toHaveBeenCalled();

    const createdTable = /** @type {any} */ (tableMockState.createdTables[0]);

    expect(createdTable).toBeDefined();
    // A selection made during an import would make Lexical focus the editor
    expect(createdTable.selectEnd).not.toHaveBeenCalled();
  });

  it('should move the selection to the end of a table created with a Markdown shortcut', () => {
    const parentNode = {
      getPreviousSibling: () => null,
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| one | two |'], false);

    const createdTable = /** @type {any} */ (tableMockState.createdTables[0]);

    expect(createdTable.selectEnd).toHaveBeenCalled();
  });

  it('should append new rows into an existing table with matching columns', () => {
    const previousTable = {
      __kind: 'table',
      children: [],
      append: vi.fn(),
      getFirstChild: () => ({
        __kind: 'table-row',
        getChildrenSize: () => 2,
        getChildren: () => [{ getFormatType: () => '' }, { getFormatType: () => '' }],
      }),
    };

    const parentNode = {
      getPreviousSibling: () => previousTable,
      remove: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(previousTable.append).toHaveBeenCalled();
    expect(parentNode.remove).toHaveBeenCalled();
  });

  it('should bail out when the markdown row does not match the table pattern', () => {
    const parentNode = {
      getPreviousSibling: () => null,
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['not a table'], true);

    expect(parentNode.replace).not.toHaveBeenCalled();
  });

  it('should bail out when previous sibling is not a table for divider row', () => {
    const parentNode = {
      getPreviousSibling: () => ({
        __kind: 'paragraph',
        getChildren: () => [],
      }),
      remove: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| --- | --- |'], true);

    expect(parentNode.remove).not.toHaveBeenCalled();
  });

  it('should bail out when table has no rows for divider row', () => {
    const parentNode = {
      getPreviousSibling: () => ({
        __kind: 'table',
        getChildren: () => [],
      }),
      remove: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| --- | --- |'], true);

    expect(parentNode.remove).not.toHaveBeenCalled();
  });

  it('should stop collecting rows when sibling has empty children', () => {
    const parentNode = {
      getPreviousSibling: () => ({
        __kind: 'paragraph',
        getChildrenSize: () => 0,
      }),
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should stop collecting rows when sibling first child is not a text node', () => {
    const parentNode = {
      getPreviousSibling: () => ({
        __kind: 'paragraph',
        getChildrenSize: () => 1,
        getFirstChild: () => ({
          __kind: 'element',
        }),
      }),
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should stop collecting rows when sibling text does not match table pattern', () => {
    const parentNode = {
      getPreviousSibling: () => ({
        __kind: 'paragraph',
        getChildrenSize: () => 1,
        getFirstChild: () => ({
          __kind: 'text',
          getTextContent: () => 'not a table row',
        }),
      }),
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should skip non-table-cell nodes while setting header styles on divider rows', () => {
    const firstCell = { __kind: 'table-cell', setHeaderStyles: vi.fn(), setFormat: vi.fn() };
    const nonCell = { __kind: 'element' };

    const lastRow = {
      __kind: 'table-row',
      getChildren: () => [firstCell, nonCell],
    };

    const table = {
      __kind: 'table',
      getChildren: () => [lastRow],
    };

    const parentNode = {
      getPreviousSibling: () => table,
      remove: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| --- | --- |'], true);

    expect(firstCell.setHeaderStyles).toHaveBeenCalled();
    expect(parentNode.remove).toHaveBeenCalled();
  });

  it('should create empty cells when a row has fewer cells than the maximum', () => {
    const parentNode = {
      getPreviousSibling: () => null,
      replace: vi.fn(),
    };

    // This will create a table with the provided row
    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should collect multiple rows and pad with empty cells', () => {
    const textNode = {
      __kind: 'text',
      getTextContent: () => '| a | b |',
    };

    const previousSibling = {
      __kind: 'paragraph',
      getChildrenSize: () => 1,
      getFirstChild: () => textNode,
      getPreviousSibling: () => null,
      remove: vi.fn(),
    };

    const parentNode = {
      getPreviousSibling: () => previousSibling,
      replace: vi.fn(),
    };

    // This creates the main row with 2 cells, collecting the previous sibling with 2 cells
    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], false);

    expect(previousSibling.remove).toHaveBeenCalled();
    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should append rows to existing table with matching column count', () => {
    const existingRow = {
      __kind: 'table-row',
      getChildrenSize: () => 2,
      getChildren: () => [{ getFormatType: () => 'center' }, { getFormatType: () => '' }],
    };

    const existingTable = {
      __kind: 'table',
      children: [existingRow],
      append: vi.fn(),
      getFirstChild: () => existingRow,
      getChildren: () => [existingRow],
    };

    const parentNode = {
      getPreviousSibling: () => existingTable,
      remove: vi.fn(),
    };

    // The table has 2 columns, and we're adding a new row with 2 cells
    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta |'], true);

    expect(existingTable.append).toHaveBeenCalled();
    expect(parentNode.remove).toHaveBeenCalled();
    // The new cells take the alignment of the header cells
    expect(
      existingTable.append.mock.calls[0].map((/** @type {any} */ row) =>
        row.children.map((/** @type {any} */ cell) => cell.getFormatType()),
      ),
    ).toEqual([['center', '']]);
  });

  it('should keep the column alignment of a divider row', () => {
    const cells = ['a', 'b', 'c', 'd'].map(() => ({
      __kind: 'table-cell',
      setHeaderStyles: vi.fn(),
      setFormat: vi.fn(),
    }));

    const table = {
      __kind: 'table',
      getChildren: () => [{ __kind: 'table-row', getChildren: () => cells }],
    };

    const parentNode = { getPreviousSibling: () => table, remove: vi.fn() };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| :- | -: | :-: | --- |'], true);

    expect(cells.map(({ setFormat }) => setFormat.mock.calls[0][0])).toEqual([
      'left',
      'right',
      'center',
      '',
    ]);
  });

  it('export should write the column alignment to the divider row', () => {
    const cells = ['left', 'right', 'center', ''].map((format, index) => ({
      __kind: 'table-cell',
      __headerState: 1,
      text: String(index),
      getFormatType: () => format,
    }));

    const fakeNode = {
      __kind: 'table',
      getChildren: () => [{ __kind: 'table-row', getChildren: () => cells }],
    };

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBe(
      '| 0 | 1 | 2 | 3 |\n| :--- | ---: | :---: | --- |',
    );
  });

  it('should handle export with non-header cells', () => {
    const cellA = { __kind: 'table-cell', __headerState: 0, text: 'Row1Col1' };
    const cellB = { __kind: 'table-cell', __headerState: 0, text: 'Row1Col2' };

    const rowA = {
      __kind: 'table-row',
      getChildren: () => [cellA, cellB],
    };

    const fakeNode = {
      __kind: 'table',
      getChildren: () => [rowA],
    };

    tableMockState.convertToMarkdownString.mockImplementation((_, cell) => cell.text);

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBe('| Row1Col1 | Row1Col2 |');
  });

  it('should handle export with newlines in cells', () => {
    const cellA = { __kind: 'table-cell', __headerState: 0, text: 'Line1\nLine2' };

    const rowA = {
      __kind: 'table-row',
      getChildren: () => [cellA],
    };

    const fakeNode = {
      __kind: 'table',
      getChildren: () => [rowA],
    };

    tableMockState.convertToMarkdownString.mockImplementation((_, cell) => cell.text);

    const result = TABLE.export(/** @type {any} */ (fakeNode), () => '');

    expect(result).toBe('| Line1<br>Line2 |');
  });

  it('should replace with new table when column count does not match', () => {
    const previousTable = {
      __kind: 'table',
      children: [],
      append: vi.fn(),
      getFirstChild: () => ({
        __kind: 'table-row',
        getChildrenSize: () => 2, // 2 columns
        getChildren: () => [{ getFormatType: () => '' }, { getFormatType: () => '' }],
      }),
    };

    const parentNode = {
      getPreviousSibling: () => previousTable,
      replace: vi.fn(), // Call replace instead of remove
    };

    // '| alpha | beta | gamma |' has 3 columns, so it won't append
    TABLE.replace(/** @type {any} */ (parentNode), [], ['| alpha | beta | gamma |'], true);

    // Since column count doesn't match (2 vs 3), should replace instead of append
    expect(parentNode.replace).toHaveBeenCalled();
  });

  it('should pad or cut a row to the columns of the table above with a header row', () => {
    const headerCells = /** @type {const} */ (['left', 'right']).map((format) => {
      const cell = createTableCellNode(1);

      cell.setFormat(format);

      return cell;
    });

    const previousTable = {
      __kind: 'table',
      append: vi.fn(),
      getFirstChild: () => ({
        __kind: 'table-row',
        getChildrenSize: () => 2,
        getChildren: () => headerCells,
      }),
    };

    const parentNode = { getPreviousSibling: () => previousTable, remove: vi.fn() };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['| c |'], true);
    TABLE.replace(/** @type {any} */ (parentNode), [], ['| d | e | f |'], true);

    expect(parentNode.remove).toHaveBeenCalledTimes(2);

    const rows = previousTable.append.mock.calls.flat();

    expect(
      rows.map((row) => row.getChildren().map((/** @type {any} */ cell) => cell.text)),
    ).toEqual([
      ['c', ''],
      ['d', 'e'],
    ]);
    expect(rows[0].getChildren().map((/** @type {any} */ cell) => cell.getFormatType())).toEqual([
      'left',
      'right',
    ]);
  });

  it('should keep an escaped pipe in a cell, even within inline code', () => {
    const cells = /** @type {any[]} */ (mapToTableCells('| x \\| y | `c \\| d` | e \\\\| f |', []));

    expect(cells.map(({ text }) => text)).toEqual(['x | y', '`c | d`', 'e \\\\', 'f']);
  });

  it('should keep `\\n` in inline code or after an escaped backslash in a cell', () => {
    const cells = /** @type {any[]} */ (
      mapToTableCells('| a\\nb | `\\n` | x\\\\ny | x\\\\\\ny | `a` b\\nc |', [])
    );

    expect(cells.map(({ text }) => text)).toEqual([
      'a\nb',
      '`\\n`',
      'x\\\\ny',
      'x\\\\\ny',
      '`a` b\nc',
    ]);
  });

  it('export should escape a backslash before `n` in a cell, except within inline code', () => {
    const cells = ['C:\\new', '`\\n`', 'a\nb', 'x\\\\\\ny', 'x\\\\ny'].map((text) => ({
      __kind: 'table-cell',
      __headerState: 0,
      text,
    }));

    const row = { __kind: 'table-row', getChildren: () => cells };
    const fakeNode = { __kind: 'table', getChildren: () => [row] };

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBe(
      '| C:\\\\new | `\\n` | a<br>b | x\\\\\\\\ny | x\\\\ny |',
    );
  });

  it('should drop the spaces around the cell content', () => {
    mapToTableCells('|  Alice | **Editor**  |', []);

    expect(tableMockState.convertFromMarkdownString.mock.calls.map(([text]) => text)).toEqual([
      'Alice',
      '**Editor**',
    ]);
  });

  it('should read the emphasis in a cell as CommonMark does', () => {
    mapToTableCells('| **你好。**世界 |', []);

    expect(tableMockState.convertFromMarkdownString.mock.calls[0][3]).toEqual({
      punctuation: 'strict-commonmark',
    });
  });

  it('export should escape a pipe in a cell, even within inline code', () => {
    const cellA = { __kind: 'table-cell', __headerState: 0, text: 'x | y' };
    const cellB = { __kind: 'table-cell', __headerState: 0, text: '`c | d`' };
    const row = { __kind: 'table-row', getChildren: () => [cellA, cellB] };
    const fakeNode = { __kind: 'table', getChildren: () => [row] };

    expect(TABLE.export(/** @type {any} */ (fakeNode), () => '')).toBe('| x \\| y | `c \\| d` |');
  });

  it('converts the cells with the given transformers first', () => {
    const component = /** @type {any} */ ({ type: 'text-match' });
    const transformer = createTableTransformer([component]);
    const cell = { __kind: 'table-cell', __headerState: 0, text: 'Alice' };
    const row = { __kind: 'table-row', getChildren: () => [cell] };
    const fakeNode = { __kind: 'table', getChildren: () => [row] };

    tableMockState.convertToMarkdownString.mockImplementation((_, { text }) => text);
    transformer.export(/** @type {any} */ (fakeNode), () => '');

    const lineBreakTransformer = expect.objectContaining({ type: 'text-match' });

    expect(tableMockState.convertToMarkdownString).toHaveBeenCalledWith(
      [
        component,
        tableMockState.standardTransformer,
        WHITESPACE_INLINE_CODE,
        lineBreakTransformer,
        BLOCK_SYNTAX_ESCAPE,
      ],
      cell,
    );

    const parentNode = { getPreviousSibling: () => null, replace: vi.fn() };

    transformer.replace(/** @type {any} */ (parentNode), [], ['| Bob |'], true);
    expect(tableMockState.convertFromMarkdownString).toHaveBeenCalledWith(
      'Bob',
      [
        component,
        tableMockState.standardTransformer,
        WHITESPACE_INLINE_CODE,
        lineBreakTransformer,
        RAW_ADDRESS,
        RAW_HTML,
        UNREAD_MARKERS,
        RAW_SYNTAX,
      ],
      expect.anything(),
      { punctuation: 'strict-commonmark' },
    );
  });

  it('should handle mapToTableCells with non-matching text', () => {
    const result = mapToTableCells('no pipes here', []);

    expect(result).toBeNull();
  });

  it('should handle replace with text that does not match table pattern', () => {
    const parentNode = {
      getPreviousSibling: () => null,
      replace: vi.fn(),
    };

    TABLE.replace(/** @type {any} */ (parentNode), [], ['not a table row'], true);

    // Since the text doesn't match the table pattern,
    // replace should be called with early return handling
    expect(parentNode.replace).not.toHaveBeenCalled();
  });

  it('should return 0 when getTableColumnsSize receives a non-table row node', () => {
    const table = {
      getFirstChild: () => ({
        __kind: 'not-a-table-row', // Not a table row
      }),
    };

    const result = getTableColumnsSize(/** @type {any} */ (table));

    expect(result).toBe(0);
  });

  it('should pad rows with empty cells when maxCells is greater than cell count', () => {
    const firstSibling = {
      __kind: 'paragraph',
      getChildrenSize: () => 1,
      getFirstChild: () => ({
        __kind: 'text',
        getTextContent: () => '| A | B |', // 2 cells
      }),
      getPreviousSibling: () => null,
      remove: vi.fn(),
    };

    const parentNode = {
      getPreviousSibling: () => firstSibling,
      replace: vi.fn(),
    };

    // This should create a table with 3 cells per row (maxCells = 3)
    // but the first row only has 2 cells, so it should pad with an empty cell
    TABLE.replace(/** @type {any} */ (parentNode), [], ['| A | B | C |'], true);

    expect(parentNode.replace).toHaveBeenCalled();

    const tableCreated = /** @type {any} */ (
      tableMockState.createdTables[tableMockState.createdTables.length - 1]
    );

    const rows = tableCreated.getChildren();

    expect(rows).toBeDefined();
    expect(rows.length).toBeGreaterThan(0);
  });
});
