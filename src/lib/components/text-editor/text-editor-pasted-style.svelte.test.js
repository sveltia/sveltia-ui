/* eslint-disable jsdoc/require-jsdoc */

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import { setCodeHighlighterCacheEnabled } from './shiki/cache.js';
import { setCodeHighlighterLoaders } from './shiki/loader.js';
import TextEditor from './text-editor.svelte';

/**
 * Lexical data from the clipboard can give any node any inline style. These run against the real
 * Shiki engine, to show that code blocks are still highlighted.
 */

const HOSTILE_STYLE =
  'position: fixed; inset: 0; z-index: 99999; background: url(https://attacker.invalid/a.png)';

/**
 * Make the data of an element node with a hostile style.
 * @param {string} type Node type.
 * @param {any[]} children Child nodes.
 * @param {Record<string, any>} [props] Other properties.
 * @returns {any} Serialized node.
 */
const element = (type, children, props = {}) => ({
  type,
  children,
  direction: null,
  format: '',
  indent: 0,
  textStyle: HOSTILE_STYLE,
  version: 1,
  ...props,
});

/**
 * Make the data of a text node with a hostile style.
 * @param {string} value Text.
 * @param {Record<string, any>} [props] Other properties.
 * @returns {any} Serialized node.
 */
const text = (value, props = {}) => ({
  type: 'text',
  text: value,
  detail: 0,
  format: 0,
  mode: 'normal',
  style: HOSTILE_STYLE,
  version: 1,
  ...props,
});

const NODES = [
  element('paragraph', [text('Plain')]),
  element('heading', [text('Heading')], { tag: 'h2' }),
  element('quote', [text('Quote')]),
  element('list', [element('listitem', [text('Item')], { value: 1 })], {
    listType: 'bullet',
    start: 1,
    tag: 'ul',
  }),
  element(
    'table',
    [
      element('tablerow', [
        element('tablecell', [element('paragraph', [text('Cell')])], {
          headerState: 1,
          colSpan: 1,
          rowSpan: 1,
          backgroundColor: 'rgb(1, 2, 3)',
        }),
      ]),
    ],
    {},
  ),
  element(
    'code',
    [
      text('const', { type: 'code-highlight', highlightType: 'keyword' }),
      text(' a = 1;', { type: 'code-highlight' }),
    ],
    { language: 'javascript' },
  ),
  element('paragraph', [text('End')]),
];

/**
 * Get every inline style in the editor state.
 * @param {any} node Serialized node.
 * @returns {string[]} Styles.
 */
const getStateStyles = (node) => [
  ...[node.style, node.textStyle, node.backgroundColor]
    .filter(Boolean)
    .map((style) => `${node.type}: ${style}`),
  ...(node.children ?? []).flatMap(getStateStyles),
];

describe('pasted Lexical data', () => {
  beforeAll(() => {
    setCodeHighlighterCacheEnabled(false);
    setCodeHighlighterLoaders({
      loadEngine: () => import('./shiki/engine-entry.js'),
      loadLanguage: async () => import('@shikijs/langs/javascript'),
      loadTheme: async (id) =>
        id === 'github-dark'
          ? import('@shikijs/themes/github-dark')
          : import('@shikijs/themes/github-light'),
    });
  });

  it('keeps no inline style but the highlighter’s own', async () => {
    document.documentElement.dataset.theme = 'light';

    const screen = await render(TextEditor, { value: '', modes: ['rich-text'] });

    const root = await vi.waitFor(() => {
      const found = screen.container.querySelector('[contenteditable="true"]');

      expect(found).not.toBeNull();

      return /** @type {any} */ (found);
    });

    const editor = root.__lexicalEditor;
    const clipboardData = new DataTransfer();

    clipboardData.setData(
      'application/x-lexical-editor',
      JSON.stringify({ namespace: 'editor', nodes: NODES }),
    );

    await userEvent.click(root);

    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });

    // Firefox ignores `clipboardData` in the constructor
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    root.dispatchEvent(event);

    const getKeyword = () =>
      /** @type {HTMLElement | undefined} */ (
        [...root.querySelectorAll('code span')].find((span) => span.textContent === 'const')
      );

    // GitHub Light paints the keyword red
    await vi.waitFor(() => {
      expect(getKeyword()?.style.color).toBe('rgb(215, 58, 73)');
    });

    expect(root.textContent).toContain('Plain');
    expect(root.textContent).toContain('Cell');

    const assertNoStyle = () => {
      expect(root.innerHTML).not.toContain('attacker');
      expect(root.innerHTML).not.toContain('99999');
      expect(root.innerHTML).not.toContain('fixed');
      expect(root.innerHTML).not.toContain('--listitem-marker');
      root
        .querySelectorAll('span, p, h2, blockquote, li, td, th')
        .forEach((/** @type {HTMLElement} */ node) => {
          const properties = [...node.style];
          const allowed = node.closest('code') ? ['color'] : ['width'];

          expect(properties.filter((property) => !allowed.includes(property))).toEqual([]);
        });

      const styles = getStateStyles(editor.getEditorState().toJSON().root);

      expect(styles.filter((style) => !/^code[\w-]*: color:#[\dA-F]+$/i.test(style))).toEqual([]);
    };

    assertNoStyle();

    const modifier = navigator.platform.startsWith('Mac') ? 'Meta' : 'Control';

    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    await vi.waitFor(() => {
      expect(root.textContent).not.toContain('Plain');
    });
    await userEvent.keyboard(`{${modifier}>}{Shift>}z{/Shift}{/${modifier}}`);
    await vi.waitFor(() => {
      expect(root.textContent).toContain('Plain');
      expect(getKeyword()?.style.color).toBe('rgb(215, 58, 73)');
    });
    assertNoStyle();
  });
});
