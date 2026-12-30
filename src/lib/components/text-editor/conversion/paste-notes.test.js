// @vitest-environment happy-dom

import { $getRoot as getRoot } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { listNewActiveContent } from '#lib/test-utils/active-content.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { pasteMarkdown } from './paste.js';
import { exportMarkdown } from './update.js';

const TAG = '<img src=x onerror=alert(1)>';

/**
 * Paste Markdown at the end of a document.
 * @param {string} markdown Document.
 * @param {string} [pastedText] Markdown to paste, if any.
 * @returns {Promise<string>} Saved Markdown.
 */
const save = async (markdown, pastedText) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  if (pastedText !== undefined) {
    editor.update(() => getRoot().selectEnd(), { discrete: true });
    await pasteMarkdown(editor, pastedText, enabledTransformers);
    // The pasted content is there after the next update
    editor.update(() => undefined, { discrete: true });
  }

  return editor.read(() => exportMarkdown(enabledTransformers));
};

disableCodeHighlighter();
afterEach(disposeEditors);

describe('Markdown pasted after other text', () => {
  it.each([
    // The label ends up in the text of the item
    ['- a', `: b\n\n    ${TAG}`],
    ['- a', `[^1]: b\n\n    ${TAG}`],
    ['1. a', `[^1]: b\n\n     ${TAG}`],
    ['- a', `\n    b\n[^1]: c\n\n     ${TAG}`],
    ['- a', `[^1]: b\n\n    [^2]: c\n      ${TAG}`],
    // All of the blocks can
    ['- a\n    - b', `c\n\n  : d\n -     ${TAG}`],
    ['- a\n    - b', `1. c\n    : d\n-     ${TAG}`],
    // Code only a renderer that reads the footnote has
    ['a', `[^1]: b\n      >     ${TAG}`],
    ['a', `[^1]: b\n    -     ${TAG}`],
    ['a', `[^1]: b\n      ~~~\n        ${TAG}`],
  ])('keeps code in a former footnote or definition inert: %j, %j', async (markdown, text) => {
    const result = await save(markdown, text);

    expect(listNewActiveContent([markdown, text], result)).toEqual([]);
  });

  it('keeps HTML in a footnote that’s still one', async () => {
    const footnote = '[^1]: b\n\n    <b>c</b>';

    await expect(save('', footnote)).resolves.toBe(footnote);
    await expect(save('a', `[^1]\n\n${footnote}`)).resolves.toBe(`a[^1]\n\n${footnote}`);
  });

  it('keeps a code block as it is', async () => {
    await expect(save('- a', `b\n\n~~~\n${TAG}\n~~~`)).resolves.toContain(`~~~\n${TAG}\n~~~`);
  });

  it.each(['a\n      ~~~', 'a\n     ```\n b'])('leaves no placeholder: %j', async (markdown) => {
    await expect(save(markdown)).resolves.not.toMatch(/[\uFDD0-\uFDEF]/);
    await expect(save('a', markdown)).resolves.not.toMatch(/[\uFDD0-\uFDEF]/);
  });
});
