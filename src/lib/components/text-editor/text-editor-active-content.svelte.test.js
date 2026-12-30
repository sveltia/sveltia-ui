import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import { $getRoot as getRoot } from 'lexical';
import { findActiveHtml } from './conversion/active-content/inventory.js';
import EditorFixture from './editor-fixture.test.svelte';
import { createTestComponent, getEditorStore } from '../../test-utils/editor.js';

/**
 * @import { ComponentProps } from 'svelte';
 * @import { TextEditorConfig, TextEditorStore } from '#lib/typedefs.js';
 */

const TAG = '<img src=x onerror=void(0)>';

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Render an editor with a value.
 * @param {string} value Value.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<{ store: TextEditorStore, getReports: () => string[] }>} Store, and a function
 * to get what was reported in the console.
 */
const setUp = async (value, config = {}) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  /** @type {ComponentProps<typeof EditorFixture>} */
  const props = $state({ store: undefined, config: { modes: ['rich-text'], ...config } });

  await render(EditorFixture, props);

  const store = getEditorStore(props);

  await vi.waitFor(() => {
    expect(store.initialized).toBe(true);
  });
  store.inputValue = value;
  await vi.waitFor(() => {
    expect(store.importing).toBe(false);
  });

  return {
    store,
    /**
     * Get what was reported.
     * @returns {string[]} Messages.
     */
    getReports: () =>
      warn.mock.calls.map(([message]) => `${message}`).filter((text) => text.includes('active')),
  };
};

it('reports active content a change has added by mistake, and holds it back', async () => {
  // Only the component that isn’t known to the editor can do this, as the text is escaped
  const component = createTestComponent({ id: 'a', label: 'A', markdown: TAG });
  const { store, getReports } = await setUp('b', { components: [component] });

  store.editor?.update(() => {
    getRoot().append(component.createNode());
  });
  await vi.waitFor(() => {
    expect(store.inputValue).toContain(TAG);
  });
  expect(getReports()).toEqual([]);

  store.config.components = [];
  store.editor?.update(() => {
    getRoot().append(component.createNode());
  });
  await vi.waitFor(() => {
    expect(getReports()).toHaveLength(2);
  });
  expect(getReports()[0]).toContain('event handler');
  expect(store.heldChange?.value).toBe(`b\n\n${TAG}\n\n${TAG}`);
  expect(store.inputValue).toBe(`b\n\n${TAG}`);
});

it('reports nothing for a tag typed as text', async () => {
  const { store, getReports } = await setUp(`\`${TAG}\``);

  await userEvent.click(/** @type {HTMLElement} */ (store.editor?.getRootElement()));
  await userEvent.keyboard('{Enter}<script>a');
  await vi.waitFor(() => {
    expect(store.inputValue).toContain('script');
  });
  expect(getReports()).toEqual([]);
});

it('finds what a browser that runs scripts takes out of a <noscript> element', () => {
  expect(
    findActiveHtml(`<noscript><p title="</noscript>${TAG}"></noscript>`).map(({ kind }) => kind),
  ).toEqual(['<noscript> element', 'event handler']);
});
