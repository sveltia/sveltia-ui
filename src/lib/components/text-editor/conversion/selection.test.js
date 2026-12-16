import {
  $createTableSelectionFrom as createTableSelectionFrom,
  $isTableCellNode as isTableCellNode,
} from '@lexical/table';
import {
  $getRoot as getRoot,
  $getSelection as getSelection,
  $createNodeSelection as createNodeSelection,
  $isDecoratorNode as isDecoratorNode,
  $isTextNode as isTextNode,
  $createRangeSelection as createRangeSelection,
  $setSelection as setSelection,
} from 'lexical';
import { describe, expect, it, vi } from 'vitest';
import { createTestComponent } from '#lib/test-utils/editor.js';
import { DEFAULT_BUTTON_TYPES } from '../constants.js';
import { initEditor } from '../core.js';
import { convertMarkdownToLexical } from './import.js';
import { $exportSelectedMarkdown } from './selection.js';

/**
 * @import { LexicalEditor, LexicalNode, TextNode } from 'lexical';
 * @import { Transformer } from '@lexical/markdown';
 * @import { TableCellNode, TableNode } from '@lexical/table';
 */

/**
 * Get the nodes under the root that match the given condition.
 * @param {(node: LexicalNode) => boolean} condition Condition.
 * @returns {LexicalNode[]} Nodes.
 */
const findNodes = (condition) => {
  /** @type {LexicalNode[]} */
  const nodes = [];

  /**
   * Add the matching nodes under the given node.
   * @param {any} node Node.
   */
  const visit = (node) => {
    if (condition(node)) {
      nodes.push(node);
    }

    node.getChildren?.().forEach(visit);
  };

  visit(getRoot());

  return nodes;
};

/**
 * Create an editor holding the given Markdown.
 * @param {string} markdown Markdown.
 * @returns {Promise<{ editor: LexicalEditor, enabledTransformers: Transformer[] }>} Editor.
 */
const createMarkdownEditor = async (markdown) => {
  const { editor, enabledTransformers } = initEditor({
    modes: ['rich-text'],
    enabledButtons: DEFAULT_BUTTON_TYPES,
    components: [
      createTestComponent({
        id: 'chip',
        label: 'Chip',
        markdown: '{{chip}}',
        inline: true,
        pattern: /\{\{chip\}\}/,
      }),
    ],
  });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  return { editor, enabledTransformers };
};

/**
 * Select part of the given Markdown content, and export it.
 * @param {string} markdown Markdown of the whole content.
 * @param {() => void} select Function to make a selection.
 * @returns {Promise<string>} Markdown of the selected content.
 */
const exportSelection = async (markdown, select) => {
  const { editor, enabledTransformers } = await createMarkdownEditor(markdown);
  let before = '';
  let after = '';
  let result = '';

  editor.update(
    () => {
      select();
      before = getSelection()?.getTextContent() ?? '';
      result = $exportSelectedMarkdown(editor, enabledTransformers);
      after = getSelection()?.getTextContent() ?? '';
    },
    { discrete: true },
  );

  // The selection is left alone for the component to replace
  expect(after).toBe(before);

  return result;
};

/**
 * Create a function selecting from the start of a text to the end of another.
 * @param {string} start First selected text.
 * @param {string} [end] Last selected text.
 * @returns {() => void} Function.
 */
const selectText =
  (start, end = start) =>
  () => {
    const textNodes = /** @type {TextNode[]} */ (findNodes(isTextNode));

    const first = /** @type {TextNode} */ (
      textNodes.find((node) => node.getTextContent().includes(start))
    );

    const last = /** @type {TextNode} */ (
      textNodes.find((node) => node.getTextContent().includes(end))
    );

    const selection = createRangeSelection();

    selection.anchor.set(first.getKey(), first.getTextContent().indexOf(start), 'text');
    selection.focus.set(last.getKey(), last.getTextContent().indexOf(end) + end.length, 'text');
    setSelection(selection);
  };

describe('$exportSelectedMarkdown()', () => {
  it('returns an empty string without a selection', async () => {
    expect(await exportSelection('Hello world', () => setSelection(null))).toBe('');
    expect(await exportSelection('Hello world', selectText(''))).toBe('');
  });

  it('only exports the selected part of the text', async () => {
    expect(await exportSelection('See this now', selectText('this'))).toBe('this');
    // A text node our own transformer exports, as it has a character to be escaped
    expect(await exportSelection('A snake_case & <b now', selectText('snake_case'))).toBe(
      'snake_case',
    );
  });

  it('keeps the formatting of the text', async () => {
    const markdown = 'See **this bold** and _italic_ `code` and [a link](https://example.com) now';

    expect(await exportSelection(markdown, selectText('bold'))).toBe('**bold**');
    expect(await exportSelection(markdown, selectText('bold', 'code'))).toBe(
      '**bold** and _italic_ `code`',
    );
    expect(await exportSelection(markdown, selectText('link'))).toBe('[link](https://example.com)');
    expect(await exportSelection(markdown, selectText('code', 'now'))).toBe(
      '`code` and [a link](https://example.com) now',
    );
  });

  it('keeps the components', async () => {
    expect(await exportSelection('See {{chip}} now', selectText('See', 'now'))).toBe(
      'See {{chip}} now',
    );
    expect(
      await exportSelection('See {{chip}} now', () => {
        const selection = createNodeSelection();

        selection.add(findNodes(isDecoratorNode)[0].getKey());
        setSelection(selection);
      }),
    ).toBe('{{chip}}');
  });

  it('leaves out the syntax of the block the text is selected in', async () => {
    expect(await exportSelection('## Opening hours', selectText('hours'))).toBe('hours');
    expect(await exportSelection('## Opening hours', selectText('Opening hours'))).toBe(
      'Opening hours',
    );
    expect(await exportSelection('- One\n  - Two', selectText('Two'))).toBe('Two');
    expect(await exportSelection('- One **item**\n- Two', selectText('One', 'item'))).toBe(
      'One **item**',
    );
    expect(await exportSelection('> Quoted text', selectText('text'))).toBe('text');
    expect(
      await exportSelection('| A | B |\n| --- | --- |\n| One | Two |', selectText('One')),
    ).toBe('One');
  });

  it('keeps the blocks when the selection spans them', async () => {
    const markdown = 'First one\n\n## Heading\n\n- One\n- Two\n\nLast one';

    expect(await exportSelection(markdown, selectText('one', 'Last'))).toBe(
      'one\n\n## Heading\n\n- One\n- Two\n\nLast',
    );
    expect(await exportSelection('One\n\nTwo', selectText('One', 'Two'))).toBe('One\n\nTwo');
  });

  it('supports a selection that starts or ends between the blocks', async () => {
    /**
     * Create a function selecting the given range of the top-level blocks.
     * @param {number} start Start offset.
     * @param {number} end End offset.
     * @returns {() => void} Function.
     */
    const selectBlocks = (start, end) => () => {
      const selection = createRangeSelection();

      selection.anchor.set('root', start, 'element');
      selection.focus.set('root', end, 'element');
      setSelection(selection);
    };

    const markdown = '## One\n\n***\n\nTwo **three**';

    expect(await exportSelection(markdown, selectBlocks(0, 3))).toBe(markdown);
    expect(await exportSelection(markdown, selectBlocks(0, 1))).toBe('## One');
    expect(await exportSelection(markdown, selectBlocks(1, 3))).toBe('***\n\nTwo **three**');
  });

  it('exports the content of the table cells selected together', async () => {
    expect(
      await exportSelection('| A | B |\n| --- | --- |\n| **One** | Two |\n| Three | Four |', () => {
        const table = /** @type {TableNode} */ (getRoot().getFirstChild());
        const cells = /** @type {TableCellNode[]} */ (findNodes(isTableCellNode));

        setSelection(createTableSelectionFrom(table, cells[2], cells[4]));
      }),
    ).toBe('**One**\n\nThree');
  });

  it('escapes the block syntax the selected text would start with', async () => {
    expect(await exportSelection('Room # 1', selectText('# 1'))).toBe('\\# 1');
  });

  it('leaves the content unchanged', async () => {
    const { editor, enabledTransformers } = await createMarkdownEditor('See **this** now');
    const before = JSON.stringify(editor.getEditorState());
    const listener = vi.fn();

    editor.registerTextContentListener(listener);
    editor.update(
      () => {
        selectText('this')();
        $exportSelectedMarkdown(editor, enabledTransformers);
      },
      { discrete: true },
    );

    expect(JSON.stringify(editor.getEditorState())).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });
});
