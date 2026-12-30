import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $getNodeByKey as getNodeByKey, $getRoot as getRoot } from 'lexical';
import { beforeAll, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import { disableCodeHighlighter, getEditorStore } from '../../../test-utils/editor.js';
import EditorFixture from '../editor-fixture.test.svelte';
import CodeLanguageSwitcher from './code-language-switcher.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Highlighters held back by language, to control the order they load in.
 * @type {Map<string, () => void>}
 */
const held = vi.hoisted(() => new Map());

vi.mock('../shiki/preload.js', () => ({
  /**
   * Wait for the test to release the highlighter.
   * @param {string} lang Language.
   * @returns {Promise<void> | undefined} Promise.
   */
  loadCodeHighlighter: (lang) =>
    ['html', 'css'].includes(lang)
      ? new Promise((resolve) => {
          held.set(lang, () => resolve(undefined));
        })
      : undefined,
}));

beforeAll(() => {
  disableCodeHighlighter();
});

/**
 * Render the switcher in a rich text editor with two code blocks, with the caret in the first.
 * @returns {Promise<any>} Screen, store and helpers.
 */
const setUp = async () => {
  /** @type {ComponentProps<typeof EditorFixture>} */
  const props = $state({ store: undefined, component: CodeLanguageSwitcher });
  const screen = await render(EditorFixture, props);
  const store = getEditorStore(props);

  await vi.waitFor(() => {
    expect(store.initialized).toBe(true);
  });
  store.inputValue = '```plain\na\n```\n\n```plain\nb\n```';
  await vi.waitFor(() => {
    expect(screen.container.querySelectorAll('.lexical-root code')).toHaveLength(2);
  });

  const { editor } = /** @type {{ editor: any }} */ (store);

  const keys = editor.read(() =>
    getRoot()
      .getChildren()
      .filter(isCodeNode)
      .map((/** @type {any} */ node) => node.getKey()),
  );

  /**
   * Move the caret into a code block.
   * @param {number} index Block index.
   */
  const moveTo = async (index) => {
    editor.update(() => {
      getNodeByKey(keys[index])?.selectEnd();
    });
    await vi.waitFor(() => {
      expect(store.selection.blockNodeKey).toBe(keys[index]);
    });
  };

  /**
   * Pick a language in the switcher.
   * @param {string} name Language name.
   */
  const pick = async (name) => {
    await screen.getByRole('combobox', { name: 'Language' }).click();
    await screen.getByRole('searchbox', { name: 'Filter Options' }).fill(name);
    await screen.getByRole('option', { name, exact: true }).click();
  };

  /**
   * Get the languages of the code blocks.
   * @returns {string[]} Languages.
   */
  const getLanguages = () =>
    editor.read(() =>
      keys.map((/** @type {any} */ key) => /** @type {any} */ (getNodeByKey(key))?.getLanguage()),
    );

  await moveTo(0);

  return { store, moveTo, pick, getLanguages };
};

it('changes the block the language was picked for, even if the caret has moved', async () => {
  const { store, moveTo, pick, getLanguages } = await setUp();

  await pick('HTML');
  await vi.waitFor(() => {
    expect(held.has('html')).toBe(true);
  });
  await moveTo(1);
  held.get('html')?.();
  await vi.waitFor(() => {
    expect(store.pending).toBe(false);
  });
  expect(getLanguages()).toEqual(['html', 'plain']);
  held.clear();
});

it.each([
  ['CSS', 'css'],
  ['Plain Text', 'plain'],
])('keeps the last pick, %s, when an earlier one loads later', async (name, lang) => {
  const { store, pick, getLanguages } = await setUp();

  await pick('HTML');
  await vi.waitFor(() => {
    expect(held.has('html')).toBe(true);
  });
  await pick(name);

  if (lang === 'css') {
    await vi.waitFor(() => {
      expect(held.has('css')).toBe(true);
    });
    held.get('css')?.();
  }

  await vi.waitFor(() => {
    expect(getLanguages()[0]).toBe(lang);
  });
  held.get('html')?.();
  await vi.waitFor(() => {
    expect(store.pending).toBe(false);
  });
  expect(getLanguages()).toEqual([lang, 'plain']);
  held.clear();
});
