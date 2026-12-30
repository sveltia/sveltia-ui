// @vitest-environment happy-dom

import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import { $getRoot as getRoot } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { listNewActiveContent } from '#lib/test-utils/active-content.js';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { findCodeBlocks } from './markdown/code-blocks.js';
import { getAllNodes } from './nodes.js';
import { exportMarkdown } from './update.js';

const TAG = '<img src=x onerror=alert(1)>';

/**
 * Import Markdown, edit the content, and export it.
 * @param {string} markdown Markdown.
 * @param {() => void} [edit] Function to edit the content.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (markdown, edit) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  if (edit) {
    editor.update(edit, { discrete: true });
  }

  return editor.read(() => exportMarkdown(enabledTransformers));
};

disableCodeHighlighter();
afterEach(disposeEditors);

describe('Code blocks in list items', () => {
  it.each([
    // The closing fence, with a block below that has less indentation than the item
    `  - ~~~\n    ~~~\n    ~~~\n    ${TAG}\n    ~~~\n   <div>`,
    `  - ~~~\n    a\n    ~~~\n    ~~~\n    ${TAG}\n    ~~~\n   [b]: c`,
    `  - ~~~\n    a\n    ~~~\n\n    ~~~\n    ${TAG}\n    ~~~\n   # b`,
    // The block ends with the item, so the fence below starts another one
    `- a\n  ~~~\n  b\n~~~\n${TAG}\n~~~`,
    `- ~~~\n  ~~~\n  a\n   ~~~\n~~~\n${TAG}\n~~~`,
    `10. ~~~\n    a\n     ~~~\n    ~~~\n     ~~~\n~~~\n    ${TAG}`,
    `1. \`\`\`\n   a\n   \`\`\`\n   \`\`\`\n  \`\`\`\n  ${TAG}\n  \`\`\``,
  ])('keep what’s in the ones after them inert: %j', async (markdown) => {
    const result = await convert(markdown);

    expect(listNewActiveContent(markdown, result)).toEqual([]);
    await expect(convert(result)).resolves.toBe(result);
  });

  it('keep the closing fence once the block below is gone', async () => {
    const markdown = `  - ~~~\n    a\n    ~~~\n   <div>\n\n~~~\n${TAG}\n~~~`;

    const result = await convert(markdown, () => {
      getRoot()
        .getAllTextNodes()
        .find((node) => node.getTextContent().includes('<div>'))
        ?.remove();
    });

    expect(result).not.toContain('\\~');
    expect(listNewActiveContent(markdown, result)).toEqual([]);
  });

  it.each([
    [
      '- a\n  - ~~~\n    ~~~\n    ~~~\n    TAG\n    ~~~',
      0,
      '- a\n- ~~~\n  ~~~\n\n  ~~~\n  TAG\n  ~~~',
    ],
    ['- a\n- ~~~\n  TAG\n  ~~~', 1, '- a\n    - ~~~\n      TAG\n      ~~~'],
    ['1. a\n1. ~~~\n     b\n   ~~~', 1, '1. a\n    1. ~~~\n         b\n       ~~~'],
    // A line that goes on in the paragraph stays as it is
    ['- a\n- b\nc', 1, '- a\n    - b\nc'],
  ])('move along with an item: %j to level %i', async (source, level, expected) => {
    const result = await convert(source.replace('TAG', TAG), () => {
      getAllNodes(getRoot().getChildren())
        .filter(isListItemNode)
        .findLast((item) => !!item.getTextContent() && !isListNode(item.getFirstChild()))
        ?.setIndent(level);
    });

    expect(result).toBe(expected.replace('TAG', TAG));
  });

  it('keep the indentation of an item with a wide number', async () => {
    const markdown = '10. ~~~\n    a\n    ~~~\n11. ~~~\n    b\n    ~~~';

    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('end at a line with less indentation', () => {
    expect(findCodeBlocks(['- a', '  ```', '  b', 'c', '```', 'd', '```'])).toEqual([
      { start: 1, end: 2, fence: '```', closed: false },
      { start: 4, end: 6, fence: '```', closed: true },
    ]);
    // Out of a list, there’s nothing to end it
    expect(findCodeBlocks(['  ```', 'b', '```'])).toEqual([
      { start: 0, end: 2, fence: '```', closed: true },
    ]);
  });

  it.each(['- a\n  ~~~\n', '  ~~~\n~~~~\n', '- ~~~\n  b\n', '~~~~ a\n'])(
    'are found in linear time: %j',
    (piece) => {
      expectLinearTime(
        (length) => `- a\n${piece.repeat(length)}`.split('\n'),
        (lines) => findCodeBlocks(lines),
        1000,
      );
    },
  );
});
