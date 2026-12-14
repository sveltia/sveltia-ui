import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import CodeEditor from './code-editor.svelte';
import { setCodeHighlighterLoaders } from './shiki/loader.js';

/**
 * @import { ComponentProps } from 'svelte';
 */

const longLine = Array.from({ length: 40 }, (_, index) => `word${index}`).join(' ');

/**
 * Render a code editor in a narrow container, so a long line wraps.
 * @param {ComponentProps<typeof CodeEditor>} props Props.
 * @returns {Promise<{ screen: any, wrapper: HTMLElement, codeBlock: HTMLElement }>} Rendered
 * editor.
 */
const renderNarrow = async (props) => {
  const container = document.createElement('div');

  container.className = 'narrow-container';
  container.style.width = '300px';
  document.body.append(container);

  const screen = await render(CodeEditor, { target: container, props });
  const wrapper = /** @type {HTMLElement} */ (container.querySelector('.sui.code-editor'));
  /** @type {HTMLElement | null} */
  let codeBlock = null;

  await vi.waitFor(() => {
    codeBlock = wrapper.querySelector('.code-block');
    expect(codeBlock?.textContent).toContain('word39');
  });

  return {
    screen,
    wrapper,
    codeBlock: /** @type {HTMLElement} */ (/** @type {unknown} */ (codeBlock)),
  };
};

/**
 * Count the rows of text in a code block, from the boxes of its text. The block has a minimum
 * height, so its height can’t tell.
 * @param {HTMLElement} codeBlock Code block.
 * @returns {number} Row count.
 */
const countRows = (codeBlock) => {
  const range = document.createRange();

  range.selectNodeContents(codeBlock);

  return new Set(Array.from(range.getClientRects(), ({ top }) => Math.round(top))).size;
};

describe('CodeEditor wrap', () => {
  beforeAll(() => {
    // Keep the syntax highlighter off the network: without an engine, code stays plain text
    setCodeHighlighterLoaders({
      /**
       * Fail to load the engine.
       * @throws {Error} Always.
       */
      loadEngine: async () => {
        throw new Error('Not available in tests');
      },
    });
  });

  afterEach(() => {
    document.querySelectorAll('.narrow-container').forEach((container) => container.remove());
  });

  it('leaves long lines unwrapped by default', async () => {
    const { screen, wrapper, codeBlock } = await renderNarrow({ code: longLine });

    await expect.element(screen.getByRole('switch', { name: 'Wrap Long Lines' })).not.toBeChecked();
    expect(wrapper.classList.contains('wrap')).toBe(false);
    expect(codeBlock.hasAttribute('data-wrapped-gutter')).toBe(false);
  });

  it('wraps long lines on demand, with a line number for each line', async () => {
    const { screen, wrapper, codeBlock } = await renderNarrow({
      code: `${longLine}\nshort`,
      wrap: true,
    });

    await expect.element(screen.getByRole('switch', { name: 'Wrap Long Lines' })).toBeChecked();
    expect(wrapper.classList.contains('wrap')).toBe(true);
    expect(getComputedStyle(codeBlock).whiteSpace).toBe('pre-wrap');

    await vi.waitFor(() => {
      const gutter = /** @type {string} */ (codeBlock.getAttribute('data-wrapped-gutter'));
      const rows = gutter.split('\n');

      // The first line takes up all the rows but the last one, which the second line takes up
      expect(rows.length).toBe(countRows(codeBlock));
      expect(rows.length).toBeGreaterThan(2);
      expect(rows[0]).toBe('1');
      expect(rows.at(-1)).toBe('2');
      expect(rows.slice(1, -1).every((row) => row === '')).toBe(true);
    });
  });

  it('lets the user turn wrapping off and on, reflecting the option', async () => {
    /** @type {ComponentProps<typeof CodeEditor>} */
    const props = $state({ code: longLine, wrap: false, readonly: true });
    const { screen, wrapper, codeBlock } = await renderNarrow(props);
    const toggle = screen.getByRole('switch', { name: 'Wrap Long Lines' });

    await expect.element(toggle).not.toBeChecked();
    expect(wrapper.classList.contains('wrap')).toBe(false);
    expect(codeBlock.hasAttribute('data-wrapped-gutter')).toBe(false);
    expect(getComputedStyle(codeBlock).whiteSpace).toBe('pre');
    expect(countRows(codeBlock)).toBe(1);

    // Available in a read-only editor too
    await toggle.click();
    await expect.element(toggle).toBeChecked();
    expect(props.wrap).toBe(true);
    await vi.waitFor(() => {
      expect(countRows(codeBlock)).toBeGreaterThan(1);
      expect(codeBlock.getAttribute('data-wrapped-gutter')?.split('\n')).toHaveLength(
        countRows(codeBlock),
      );
    });

    // Set from outside
    props.wrap = false;
    await expect.element(toggle).not.toBeChecked();
    await vi.waitFor(() => {
      expect(codeBlock.hasAttribute('data-wrapped-gutter')).toBe(false);
    });
  });

  it('updates the line numbers as the editor is resized', async () => {
    const { wrapper, codeBlock } = await renderNarrow({ code: longLine, wrap: true });
    const container = /** @type {HTMLElement} */ (wrapper.parentElement);

    await vi.waitFor(() => {
      expect(codeBlock.getAttribute('data-wrapped-gutter')?.split('\n')).toHaveLength(
        countRows(codeBlock),
      );
    });

    const narrowRows = countRows(codeBlock);

    container.style.width = '600px';

    await vi.waitFor(() => {
      expect(countRows(codeBlock)).toBeLessThan(narrowRows);
      expect(codeBlock.getAttribute('data-wrapped-gutter')?.split('\n')).toHaveLength(
        countRows(codeBlock),
      );
    });
  });
});
