// Adopted from https://github.com/facebook/lexical/blob/main/packages/lexical-playground/src/plugins/MarkdownTransformers/index.ts

/* eslint-disable jsdoc/require-jsdoc */
/* eslint-disable jsdoc/require-returns-description */
/* eslint-disable jsdoc/require-param-description */

import {
  $convertFromMarkdownString as convertFromMarkdownString,
  $convertToMarkdownString as convertToMarkdownString,
  LINK as LEXICAL_LINK,
  TRANSFORMERS,
} from '@lexical/markdown';
import {
  $createTableCellNode as createTableCellNode,
  $createTableNode as createTableNode,
  $createTableRowNode as createTableRowNode,
  $isTableCellNode as isTableCellNode,
  $isTableNode as isTableNode,
  $isTableRowNode as isTableRowNode,
  TableCellHeaderStates,
  TableCellNode,
  TableNode,
  TableRowNode,
} from '@lexical/table';
import { $isParagraphNode as isParagraphNode, $isTextNode as isTextNode } from 'lexical';

import { isMdxSyntax } from '../../syntaxes/mdx-check.js';
import { MARKDOWN_IMPORT_OPTIONS } from '../import-options.js';
import { TABLE_ROW_REGEX } from '../markdown/block-structure.js';
import { UNESCAPED_LOOKBEHIND } from '../markdown/syntax.js';
import { LIQUID_PIPE_PLACEHOLDER } from '../placeholder-chars.js';
import { getSyntaxEscape } from './syntax-escape.js';
import { encodeSyntax, unmaskSyntaxInTableCell } from '../markdown/custom-syntax/mask.js';
import { getTransformerSyntax, SYNTAX_TABLE_CELL } from './syntax-node.js';
import { WHITESPACE_INLINE_CODE } from './inline-code.js';
import { LINK } from './link.js';
import { IMAGE_IN_LINK, LINK_WITH_IMAGE } from './linked-image.js';
import { RAW_LIQUID_CODE } from './liquid-link.js';
import { RAW_ADDRESS, RAW_HTML, RAW_SYNTAX, UNREAD_MARKERS } from './raw-syntax.js';
import { hideLiquidPipes } from './table-pipes.js';
import {
  createLineBreakTransformer,
  decodeCellLineBreaks,
  encodeCellLineBreaks,
  getBreakTag,
  keepLineBreakSource,
} from './table-line-break.js';

/**
 * @import { ElementTransformer, TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { ElementFormatType, ElementNode } from 'lexical';
 */

/**
 * Regular expression to match a delimiter row, like `| --- | :-: |`. Each cell needs a hyphen, so a
 * row of empty cells, like `|  |  |`, is an empty header row, not a delimiter row.
 * @see https://github.github.com/gfm/#delimiter-row
 */
const TABLE_ROW_DIVIDER_REG_EXP = /^(?:\|[ \t]*:?-+:?[ \t]*)+\|[ \t]*$/;
/**
 * Delimiter row cell for each column alignment, which is kept as the format of the column’s cells.
 * @type {Record<string, string>}
 */
const ALIGNMENT_DELIMITERS = { left: ':---', center: ':---:', right: '---:' };

/**
 * Get the alignment of a column from its delimiter row cell, like `:-:`.
 * @param {string} delimiter Delimiter row cell.
 * @returns {ElementFormatType} Alignment, or an empty string for the default.
 */
const getColumnAlignment = (delimiter) => {
  const text = delimiter.trim();
  const left = text.startsWith(':');
  const right = text.endsWith(':');

  return left && right ? 'center' : left ? 'left' : right ? 'right' : '';
};

/**
 * Regular expression to match a pipe that isn’t escaped, which separates the cells of a row. The
 * lookahead comes first, so the lookbehind is only tried before a pipe.
 */
const UNESCAPED_PIPE_REG_EXP = new RegExp(String.raw`(?=\|)${UNESCAPED_LOOKBEHIND}\|`);

/**
 * Returns the number of columns in the table.
 * @internal
 * @param {TableNode} table
 * @returns {number}
 */
export const getTableColumnsSize = (table) => {
  const row = table.getFirstChild();

  return isTableRowNode(row) ? row.getChildrenSize() : 0;
};

/**
 * Creates a table cell with the given text content.
 * @param {string} textContent
 * @param {Transformer[]} transformers Transformers to import the cell content with.
 * @returns {TableCellNode}
 */
const createTableCell = (textContent, transformers) => {
  // An escaped pipe is part of the cell, even within inline code, like GitHub Flavored Markdown.
  // The spaces around the content only separate it from the pipes
  textContent = encodeCellLineBreaks(textContent.trim(), !!transformers.length).replace(
    /\\\|/g,
    '|',
  );

  const cell = createTableCellNode(TableCellHeaderStates.NO_STATUS);

  // Also when the row is typed as a Markdown shortcut, outside a Markdown import
  convertFromMarkdownString(textContent, transformers, cell, MARKDOWN_IMPORT_OPTIONS);

  return cell;
};

/**
 * Maps the given text content to an array of table cells.
 * @internal
 * @param {string} textContent
 * @param {Transformer[]} transformers Transformers to import the cell content with.
 * @returns {TableCellNode[] | null}
 */
export const mapToTableCells = (textContent, transformers) => {
  const [, match] = textContent.match(TABLE_ROW_REGEX) ?? [];

  if (!match) {
    return null;
  }

  // Split the row at the pipes that are not escaped, which are preceded by an even number of
  // backslashes, if any
  return match.split(UNESCAPED_PIPE_REG_EXP).map((text) => createTableCell(text, transformers));
};

/**
 * Escape the numeric character references in a row typed by the user, which are text, like those
 * anywhere else in the editor. Lexical would otherwise decode them, and a `&#123;` become a brace.
 * @param {string} row Row.
 * @returns {string} Row.
 */
const escapeReferences = (row) => row.replace(/&(?=#)/g, '&#38;');

/**
 * Export a table row to Markdown, followed by a delimiter row if it’s a header row.
 * @param {TableRowNode} row Table row.
 * @param {Transformer[]} transformers Transformers to export the cell content with.
 * @param {string} breakTag Tag written between the blocks of a cell.
 * @returns {string[]} Lines.
 */
const exportTableRow = (row, transformers, breakTag) => {
  /** @type {string[]} */
  const rowOutput = [];
  /** @type {TableCellNode[]} */
  const cells = [];
  let isHeaderRow = false;

  row.getChildren().forEach((cell) => {
    // It’s TableCellNode so it’s just to make flow happy
    if (isTableCellNode(cell)) {
      rowOutput.push(
        unmaskSyntaxInTableCell(
          decodeCellLineBreaks(convertToMarkdownString(transformers, cell), breakTag)
            // Escape a pipe, which would otherwise end the cell, even within inline code
            .replace(/\|/g, '\\|')
            .replaceAll(LIQUID_PIPE_PLACEHOLDER, '|')
            .trim(),
        ),
      );
      cells.push(cell);

      if (cell.__headerState === TableCellHeaderStates.ROW) {
        isHeaderRow = true;
      }
    }
  });

  const lines = [`| ${rowOutput.join(' | ')} |`];

  if (isHeaderRow) {
    lines.push(
      `| ${cells.map((cell) => ALIGNMENT_DELIMITERS[cell.getFormatType()] ?? '---').join(' | ')} |`,
    );
  }

  return lines;
};

/**
 * Turn the last row of the table before a delimiter row into the header row, and remove the
 * delimiter row. Nothing happens if there is no such table.
 * @param {ElementNode} parentNode Paragraph holding the delimiter row.
 * @param {string} textContent Delimiter row, like `| --- | :-: |`.
 */
const $applyHeaderRow = (parentNode, textContent) => {
  const table = parentNode.getPreviousSibling();

  if (!table || !isTableNode(table)) {
    return;
  }

  const rows = table.getChildren();
  const lastRow = rows[rows.length - 1];

  if (!lastRow || !isTableRowNode(lastRow)) {
    return;
  }

  const alignments = textContent.trim().slice(1, -1).split('|').map(getColumnAlignment);

  // Add header state to row cells, and the column alignment, which the rows that follow take from
  // the header row
  lastRow.getChildren().forEach((cell, index) => {
    if (!isTableCellNode(cell)) {
      return;
    }

    cell.setHeaderStyles(TableCellHeaderStates.ROW, TableCellHeaderStates.ROW);
    cell.setFormat(alignments[index] ?? '');
  });

  // Remove line
  parentNode.remove();
};

/**
 * Take the table rows from the paragraphs right before the given one, removing those paragraphs.
 * Only for rows typed by the user: an import has already turned the rows into a table, so such a
 * paragraph is escaped text. The content of the cells is kept as text, as the paragraph no longer
 * has the escapes of the Markdown it was imported from, if any, and the text could be a tag.
 * @param {ElementNode} parentNode Paragraph holding the current table row.
 * @returns {TableCellNode[][]} Cells of each row, in the document order.
 */
const $takePrecedingRows = (parentNode) => {
  /** @type {TableCellNode[][]} */
  const rows = [];
  let sibling = parentNode.getPreviousSibling();

  while (sibling) {
    if (!isParagraphNode(sibling)) {
      break;
    }

    if (sibling.getChildrenSize() !== 1) {
      break;
    }

    const firstChild = sibling.getFirstChild();

    if (!isTextNode(firstChild)) {
      break;
    }

    const cells = mapToTableCells(escapeReferences(firstChild.getTextContent()), []);

    if (!cells) {
      break;
    }

    rows.unshift(cells);

    const previousSibling = sibling.getPreviousSibling();

    sibling.remove();
    sibling = previousSibling;
  }

  return rows;
};

/**
 * Create a table from the given rows, padding the shorter ones with empty cells.
 * @param {TableCellNode[][]} rows Cells of each row.
 * @param {Transformer[]} transformers Transformers to import the empty cell content with.
 * @param {number} [columnsSize] Number of columns. The cells beyond it are dropped. The default is
 * the number of cells in the longest row.
 * @returns {TableNode} Table.
 */
const $createTable = (
  rows,
  transformers,
  columnsSize = Math.max(...rows.map((cells) => cells.length)),
) => {
  const table = createTableNode();

  rows.forEach((cells) => {
    const tableRow = createTableRowNode();

    table.append(tableRow);

    for (let i = 0; i < columnsSize; i += 1) {
      tableRow.append(i < cells.length ? cells[i] : createTableCell('', transformers));
    }
  });

  return table;
};

/**
 * Put a new table with the given rows in place of the given paragraph, or add the rows to the table
 * right before it if that has a header row or the same number of columns. Like GitHub Flavored
 * Markdown, a row with fewer cells than the header row is padded with empty cells, and the cells
 * beyond it are dropped. The rows then take the column alignment from the header.
 * @param {ElementNode} parentNode Paragraph to replace.
 * @param {TableCellNode[][]} rows Cells of each row.
 * @param {Transformer[]} transformers Transformers to import the empty cell content with.
 * @param {boolean} isImport Whether the rows come from importing a document rather than a Markdown
 * shortcut typed by the user. Only a shortcut moves the selection to the table: a selection made
 * during an import makes Lexical focus the editor, which then scrolls into view and takes focus
 * away from wherever it was when the document is loaded.
 * @see https://github.github.com/gfm/#tables-extension-
 */
const $insertImportedTable = (parentNode, rows, transformers, isImport) => {
  const previousSibling = parentNode.getPreviousSibling();
  const headerRow = isTableNode(previousSibling) ? previousSibling.getFirstChild() : null;
  const headerCells = isTableRowNode(headerRow) ? headerRow.getChildren() : [];

  const hasHeaderRow = headerCells.some(
    (cell) => isTableCellNode(cell) && cell.hasHeaderState(TableCellHeaderStates.ROW),
  );

  /** @type {TableNode} */
  let table;

  if (
    isTableNode(previousSibling) &&
    (hasHeaderRow ||
      getTableColumnsSize(previousSibling) === Math.max(...rows.map((cells) => cells.length)))
  ) {
    table = $createTable(rows, transformers, headerCells.length);

    table.getChildren().forEach((row) => {
      /** @type {TableRowNode} */ (row).getChildren().forEach((cell, index) => {
        /** @type {TableCellNode} */ (cell).setFormat(
          /** @type {TableCellNode} */ (headerCells[index]).getFormatType(),
        );
      });
    });

    previousSibling.append(...table.getChildren());
    parentNode.remove();
  } else {
    table = $createTable(rows, transformers);
    parentNode.replace(table);
  }

  if (!isImport) {
    table.selectEnd();
  }
};

/**
 * Make the given transformer of an editor component export it encoded in a table cell, like the
 * syntax it can have, where a `\n` isn’t a line break; see `SYNTAX_TABLE_CELL`.
 * @param {TextMatchTransformer} transformer Transformer.
 * @returns {TextMatchTransformer} Transformer.
 */
const encodeExport = (transformer) => ({
  ...transformer,
  /**
   * Export a node.
   * @param {Parameters<NonNullable<TextMatchTransformer['export']>>} args Arguments.
   * @returns {string | null} Encoded Markdown, or `null` for any other node.
   */
  export: (...args) => {
    const markdown = transformer.export?.(...args);

    return markdown ? encodeSyntax(markdown) : null;
  },
});

/**
 * Check if the given transformer is for a block, which can’t be written in a cell.
 * @param {Transformer} transformer Transformer.
 * @returns {boolean} Result.
 */
const isBlockTransformer = ({ type }) => type === 'element' || type === 'multiline-element';

/**
 * Create a table transformer. A cell can only have inline content, so it’s converted with the
 * standard Markdown transformers and the given text match transformers, like those of the inline
 * editor components, which come first to take priority, as they do for the rest of the document.
 * @param {TextMatchTransformer[]} [cellTransformers] Additional transformers for the cell content.
 * @param {TextMatchTransformer[]} [importTransformers] Additional transformers for the cell content
 * of an imported table only. A row typed by the user doesn’t get them.
 * @returns {ElementTransformer}
 */
export const createTableTransformer = (cellTransformers = [], importTransformers = []) => {
  const syntax = getTransformerSyntax(cellTransformers);
  const isMdx = isMdxSyntax(syntax);
  const breakTag = getBreakTag(isMdx);

  /** @type {Transformer[]} */
  const inlineTransformers = [
    ...TRANSFORMERS.filter((transformer) => !isBlockTransformer(transformer)).flatMap(
      (transformer) =>
        transformer === LEXICAL_LINK ? [LINK_WITH_IMAGE, IMAGE_IN_LINK, LINK] : transformer,
    ),
    WHITESPACE_INLINE_CODE,
    // Before raw HTML, which would keep a break tag as text
    createLineBreakTransformer(isMdx),
  ];

  const editorTransformers = cellTransformers.map(keepLineBreakSource);
  // HTML in a row typed or pasted as text is text
  const transformers = [...editorTransformers, ...inlineTransformers];

  const cellImportTransformers = [
    ...editorTransformers,
    ...importTransformers.map(keepLineBreakSource),
    ...inlineTransformers,
    RAW_ADDRESS,
    RAW_HTML,
    UNREAD_MARKERS,
    RAW_SYNTAX,
  ];

  /** @type {Transformer[]} */
  const exportTransformers = [
    // Pasted content can have them
    ...TRANSFORMERS.filter(isBlockTransformer),
    ...(syntax ? [SYNTAX_TABLE_CELL, ...cellTransformers.map(encodeExport)] : []),
    ...transformers,
    getSyntaxEscape(transformers),
  ];

  return {
    dependencies: [TableNode, TableRowNode, TableCellNode],
    export: (node) => {
      if (!isTableNode(node)) {
        return null;
      }

      return node
        .getChildren()
        .flatMap((row) =>
          isTableRowNode(row) ? exportTableRow(row, exportTransformers, breakTag) : [],
        )
        .join('\n');
    },
    regExp: TABLE_ROW_REGEX,
    replace: (parentNode, _children, [textContent], isImport) => {
      // Header row
      if (TABLE_ROW_DIVIDER_REG_EXP.test(textContent)) {
        $applyHeaderRow(parentNode, textContent);

        return;
      }

      const matchCells = isImport
        ? mapToTableCells(
            importTransformers.includes(RAW_LIQUID_CODE)
              ? // The row isn’t split at them
                hideLiquidPipes(textContent)
              : textContent,
            cellImportTransformers,
          )
        : mapToTableCells(escapeReferences(textContent), transformers);

      if (!matchCells) {
        return;
      }

      const rows = [...(isImport ? [] : $takePrecedingRows(parentNode)), matchCells];

      $insertImportedTable(parentNode, rows, transformers, isImport);
    },
    type: 'element',
  };
};
