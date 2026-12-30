// @vitest-environment happy-dom

import { $isListItemNode as isListItemNode } from '@lexical/list';
import { $getRoot as getRoot } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { listNewActiveContent } from '#lib/test-utils/active-content.js';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { findHtmlLines } from './markdown/html-lines.js';
import { addImportPlaceholders } from './markdown/placeholders.js';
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

describe('HTML blocks in list items', () => {
  it.each([
    // A tag of any kind starts one after a code block
    '- ~~~\n  a\n  ~~~\n  <img src=b>\n\n    - ~~~\n      TAG\n      ~~~',
    '- <img src=b>\n\n    - ~~~\n      TAG\n      ~~~',
    '- <div>\n\n    - ~~~\n      TAG\n      ~~~',
    '- a\n  <div>\n\n    - b\n      <div>\n\n        - ~~~\n          TAG\n          ~~~',
    '1. a\n   <div>\n\n    - `TAG`',
  ])('end above a nested list: %j', async (source) => {
    const markdown = source.replace('TAG', TAG);

    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each([
    // No HTML block
    ['- a\n\n    - b', '- a\n    - b'],
    ['- a <b>c</b>\n\n    - b', '- a <b>c</b>\n    - b'],
    ['- a\n  <img src=b>\n\n    - c', '- a\n  <img src=b>\n    - c'],
    // It ends along with the item
    ['- <div>\n\n- b', '- <div>\n- b'],
    // The nested list is raw HTML
    ['- <div>\n    - b', '- <div>\n    - b'],
  ])('get no other blank line: %j', async (markdown, result) => {
    await expect(convert(markdown)).resolves.toBe(result);
  });

  it.each([
    // An unclosed comment or tag has what’s below it
    '- <!-- a\n  TAG',
    '- a\n    - <!-- b\n      TAG',
    '- ~~~\n  a\n  ~~~\n  <!-- b\n  TAG',
    '> <!-- a\n> TAG',
    '> - <!-- a\n>   TAG',
    '[^1]: <!-- a\n    TAG',
    '1. <div class="a\n   TAG">',
    // It’s closed in another line
    '- <!-- a\n  b\n  -->\n- c',
    '> <!-- a\n> b -->\n> c',
  ])('stay unclosed: %j', async (source) => {
    const markdown = source.replace('TAG', TAG);

    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each(['<!-- a ', '<? a ', '<a b="', '<!-- a\n> ', '<![CDATA[ '])(
    'are found in linear time: %j',
    (piece) => {
      expectLinearTime(
        (length) => `> ${piece.repeat(length)}`,
        (markdown) => addImportPlaceholders(markdown),
        2000,
      );
    },
  );

  it('escape a script typed into an unclosed comment', async () => {
    const result = await convert('- <!-- a', () => {
      getRoot().getAllTextNodes()[0].setTextContent(`<!-- a -->${TAG}`);
    });

    expect(listNewActiveContent('- <!-- a', result)).toEqual([]);
  });

  it.each([
    ['- a\n  - <!-- b -->\n    <b>\n  - `TAG`', '- a\n    - <!-- b -->\n      <b>\n    - `TAG`'],
    ['- a\n  - b\n    <div>\n  - `TAG`', '- a\n    - b\n      <div>\n    - `TAG`'],
    ['- a\n  - <div>\n    <b>\n  - `TAG`', '- a\n    - <div>\n      <b>\n    - `TAG`'],
    [
      '- a\n  - ~~~\n    ~~~\n    <div>\n    <b>\n  - `TAG`',
      '- a\n    - ~~~\n      ~~~\n      <div>\n      <b>\n    - `TAG`',
    ],
  ])('move along with the item: %j', async (source, expected) => {
    const result = expected.replace('TAG', TAG);

    await expect(convert(source.replace('TAG', TAG))).resolves.toBe(result);
    await expect(convert(result)).resolves.toBe(result);
  });

  it('keep the code in an item moved below one inert', async () => {
    const markdown = `- ~~~\n  a\n  ~~~\n  <img src=b>\n- ~~~\n  ${TAG}\n  ~~~`;

    const result = await convert(markdown, () => {
      getAllNodes(getRoot().getChildren()).filter(isListItemNode)[1].setIndent(1);
    });

    expect(result).toMatch(/^ {4}- /m);
    expect(listNewActiveContent(markdown, result)).toEqual([]);
  });

  it('can start with any tag after a code block', () => {
    expect(
      findHtmlLines(['~~~', 'a', '~~~', '<b>', 'c']).map(({ isInBlock }) => isInBlock),
    ).toEqual([false, false, false, true, true]);
    expect(findHtmlLines(['a', '<b>', 'c']).map(({ isInBlock }) => isInBlock)).toEqual([
      false,
      false,
      false,
    ]);
  });
});
