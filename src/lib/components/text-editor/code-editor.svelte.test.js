import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import CodeEditor from './code-editor.svelte';
import { disableCodeHighlighter } from '../../test-utils/editor.js';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Wait until the editor has rendered the given text.
 * @param {HTMLElement} container Container.
 * @param {string} text Text to look for.
 * @returns {Promise<HTMLElement>} The editor root.
 */
const waitForContent = async (container, text) => {
  const root = /** @type {HTMLElement} */ (container.querySelector('.lexical-root'));

  await vi.waitFor(() => {
    expect(root.textContent).toContain(text);
  });

  return root;
};

/**
 * Place the caret at the end of the editor content. Focusing the root element alone leaves the
 * caret wherever the browser puts it, which is not necessarily the end.
 * @param {HTMLElement} root Editor root.
 */
const focusEnd = (root) => {
  const range = document.createRange();
  const selection = /** @type {Selection} */ (window.getSelection());

  root.focus();
  range.selectNodeContents(root);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
};

describe('CodeEditor', () => {
  beforeAll(() => {
    disableCodeHighlighter();
  });

  it('renders the code in a single code block', async () => {
    const screen = await render(CodeEditor, { code: 'const a = 1;\nconst b = 2;', class: 'x' });
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.code-editor'));
    const root = await waitForContent(screen.container, 'const b = 2;');

    expect(root.classList.contains('code')).toBe(true);
    expect(root.getAttribute('role')).toBe('textbox');
    expect(root.querySelectorAll('code')).toHaveLength(1);
    expect(root.querySelector('code')?.textContent).toContain('const a = 1;');
    // A toolbar with the wrap switch, but no language switcher by default
    expect(wrapper.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(wrapper.querySelector('[role="switch"]')).not.toBeNull();
    expect(wrapper.querySelector('[role="combobox"]')).toBeNull();
  });

  it('names the text box, not the wrapper', async () => {
    const screen = await render(CodeEditor, { code: 'x', ariaLabel: 'Snippet' });
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.code-editor'));
    const root = await waitForContent(screen.container, 'x');

    expect(wrapper.hasAttribute('aria-label')).toBe(false);
    expect(root.getAttribute('aria-label')).toBe('Snippet');
  });

  it('renders the language switcher on demand', async () => {
    const screen = await render(CodeEditor, {
      code: 'x',
      lang: 'plain',
      showLanguageSwitcher: true,
    });

    await expect.element(screen.getByRole('toolbar', { name: 'Code Editor' })).toBeVisible();

    const select = screen.getByRole('combobox', { name: 'Language' });

    await expect.element(select).toBeVisible();
    expect(select.element().textContent).toContain('Plain Text');
  });

  it('disables the toolbar while disabled, and the language switcher while read-only', async () => {
    /** @type {ComponentProps<typeof CodeEditor>} */
    const props = $state({ code: 'x', showLanguageSwitcher: true, readonly: true });
    const screen = await render(CodeEditor, props);
    const toolbar = screen.getByRole('toolbar', { name: 'Code Editor' });
    const select = screen.getByRole('combobox', { name: 'Language' });

    // The wrap switch only changes the view, so it stays available in a read-only editor
    await expect.element(select).toHaveAttribute('aria-disabled', 'true');
    expect(toolbar.element().getAttribute('aria-disabled')).toBe('false');

    props.readonly = false;
    props.disabled = true;
    await expect.element(toolbar).toHaveAttribute('aria-disabled', 'true');
    await expect.element(select).toHaveAttribute('aria-disabled', 'true');

    props.disabled = false;
    await vi.waitFor(() => {
      expect(toolbar.element().getAttribute('aria-disabled')).toBe('false');
    });
    await expect.element(select).toHaveAttribute('aria-disabled', 'false');
  });

  it('updates the code as the user types, and follows values set from outside', async () => {
    /** @type {ComponentProps<typeof CodeEditor>} */
    const props = $state({ code: 'one', lang: 'plain' });
    const screen = await render(CodeEditor, props);
    const root = await waitForContent(screen.container, 'one');

    focusEnd(root);
    await userEvent.keyboard('{Enter}two');
    await vi.waitFor(() => {
      expect(props.code).toBe('one\ntwo');
    });

    props.code = 'three';
    await waitForContent(screen.container, 'three');
    await vi.waitFor(() => {
      expect(root.textContent).not.toContain('one');
    });
  });

  it.each(['shell session', 'a`b', 'js\tx', 'js\nx', '', '`'])(
    'keeps the code and the language %j on mount and after an edit',
    async (lang) => {
      /** @type {ComponentProps<typeof CodeEditor>} */
      const props = $state({ code: 'const a = 1;', lang });
      const screen = await render(CodeEditor, props);
      const root = await waitForContent(screen.container, 'const a = 1;');

      expect(props.code).toBe('const a = 1;');
      expect(props.lang).toBe(lang);

      focusEnd(root);
      await userEvent.keyboard('{Enter}x');
      await vi.waitFor(() => {
        expect(props.code).toBe('const a = 1;\nx');
      });
      expect(props.lang).toBe(lang);
    },
  );

  it('keeps code with a fence line of three backticks', async () => {
    const code = '# Title\n\n```js\nconst a = 1;\n```';
    /** @type {ComponentProps<typeof CodeEditor>} */
    const props = $state({ code, lang: 'markdown' });
    const screen = await render(CodeEditor, props);
    const root = await waitForContent(screen.container, 'const a = 1;');

    focusEnd(root);
    await userEvent.keyboard('{Enter}x');
    await vi.waitFor(() => {
      expect(props.code).toBe(`${code}\nx`);
    });
    expect(props.lang).toBe('markdown');
    expect(root.textContent).toContain('# Title');
  });

  it('keeps new lines in the code block after blank lines', async () => {
    /** @type {ComponentProps<typeof CodeEditor>} */
    const props = $state({ code: 'one', lang: 'plain' });
    const screen = await render(CodeEditor, props);
    const root = await waitForContent(screen.container, 'one');

    // The third Enter would exit the code block by default, leaving `two` out of the code
    focusEnd(root);
    await userEvent.keyboard('{Enter}{Enter}{Enter}two');
    await vi.waitFor(() => {
      expect(props.code).toBe('one\n\n\ntwo');
    });
    expect(root.querySelectorAll(':scope > *')).toHaveLength(1);
  });

  it('switches the language of the code block', async () => {
    /** @type {ComponentProps<typeof CodeEditor>} */
    const props = $state({ code: 'a', lang: 'plain', showLanguageSwitcher: true });
    const screen = await render(CodeEditor, props);

    await waitForContent(screen.container, 'a');
    await screen.getByRole('combobox', { name: 'Language' }).click();
    // The list is long, so narrow it down with the filter first
    await screen.getByRole('searchbox', { name: 'Filter Options' }).fill('javascript');
    await screen.getByRole('option', { name: 'JavaScript' }).click();
    await vi.waitFor(() => {
      expect(props.lang).toBe('javascript');
    });
    expect(props.code).toBe('a');
    expect(screen.getByRole('combobox', { name: 'Language' }).element().textContent).toContain(
      'JavaScript',
    );
  });

  it('takes its minimum height from a custom property', async () => {
    const screen = await render(CodeEditor, {
      code: 'x',
      style: '--sui-code-editor-min-height: 60px',
    });

    await waitForContent(screen.container, 'x');

    const codeBlock = /** @type {HTMLElement} */ (screen.container.querySelector('.code-block'));

    // Lower than the default, which the editor box follows too
    expect(getComputedStyle(codeBlock).minHeight).toBe('60px');
    expect(
      getComputedStyle(/** @type {HTMLElement} */ (screen.container.querySelector('.lexical-root')))
        .minHeight,
    ).toBe('60px');
  });

  it('reflects the state props', async () => {
    const screen = await render(CodeEditor, {
      hidden: true,
      disabled: true,
      readonly: true,
      required: true,
      invalid: true,
      flex: true,
      showLanguageSwitcher: true,
    });

    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.code-editor'));
    const root = /** @type {HTMLElement} */ (wrapper.querySelector('.lexical-root'));

    expect(wrapper.hidden).toBe(true);
    expect(wrapper.classList.contains('flex')).toBe(true);
    expect(root.getAttribute('aria-disabled')).toBe('true');
    expect(root.getAttribute('aria-readonly')).toBe('true');
    expect(root.getAttribute('aria-required')).toBe('true');
    expect(root.getAttribute('aria-invalid')).toBe('true');
    expect(root.contentEditable).toBe('false');
    expect(wrapper.querySelector('[role="toolbar"]')?.getAttribute('aria-disabled')).toBe('true');
    expect(wrapper.querySelector('[role="combobox"]')?.getAttribute('aria-disabled')).toBe('true');
  });
});
