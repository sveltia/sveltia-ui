import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import TextEditor from './text-editor.svelte';

/**
 * Lexical data from the clipboard can claim that any text is raw syntax, which is saved without
 * escaping. The Markdown it claims to be has to be one an editor of the page has written.
 */

const HTML = '<img src=x onerror=alert(1)>{alert(2)}';

describe('pasted Lexical data', () => {
  it.each(
    /** @type {['markdown' | 'mdx', string, string][]} */ ([
      ['markdown', 'text', HTML],
      ['mdx', 'sui-syntax', HTML],
      // Only the `<`, with the rest as ordinary text
      ['markdown', 'text', '<'],
      ['mdx', 'sui-syntax', '<'],
    ]),
  )('is escaped in %s if it only claims to be raw syntax', async (format, type, text) => {
    const value = 'a <b>c</b> d';
    const props = $state({ value, format, modes: /** @type {any} */ (['rich-text']) });
    const screen = await render(TextEditor, props);

    const root = await vi.waitFor(() => {
      const found = screen.container.querySelector('[contenteditable="true"]');

      expect(found?.textContent).toContain('<b>');

      return /** @type {any} */ (found);
    });

    // Write the raw syntax of the editor to JSON, as copying does
    JSON.stringify(root.__lexicalEditor.getEditorState());

    const clipboardData = new DataTransfer();

    clipboardData.setData(
      'application/x-lexical-editor',
      JSON.stringify({
        namespace: 'editor',
        nodes: [
          {
            type,
            text,
            detail: 0,
            format: 0,
            mode: type === 'text' ? 'normal' : 'token',
            style: '',
            version: 1,
            $: { suiRawSyntax: '<b>' },
          },
          {
            type: 'text',
            text: HTML.slice(text.length),
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            version: 1,
          },
        ],
      }),
    );

    await userEvent.click(root);

    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });

    // Firefox ignores `clipboardData` in the constructor
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    root.dispatchEvent(event);

    await vi.waitFor(() => {
      expect(props.value).toContain('img src=x');
    });

    expect(props.value).not.toMatch(/(?<!\\)<img/);
  });

  it('is escaped if typed right after a tag', async () => {
    const props = $state({ value: '<b>', modes: /** @type {any} */ (['rich-text']) });
    const screen = await render(TextEditor, props);

    const root = await vi.waitFor(() => {
      const found = screen.container.querySelector('[contenteditable="true"]');

      expect(found?.textContent).toContain('<b>');

      return /** @type {any} */ (found);
    });

    await userEvent.click(root);
    await userEvent.keyboard('{End}<img src=x>');

    await vi.waitFor(() => {
      expect(props.value).toContain('img src=x>');
    });

    expect(props.value).not.toContain('<img');
  });

  it('is kept in Markdown if it’s copied from an editor after an edit', async () => {
    const props = $state({
      value: '<b title="x">',
      modes: /** @type {any} */ (['rich-text']),
    });

    const screen = await render(TextEditor, props);

    const root = await vi.waitFor(() => {
      const found = screen.container.querySelector('[contenteditable="true"]');

      expect(found?.textContent).toContain('<b');

      return /** @type {any} */ (found);
    });

    await userEvent.click(root);
    await userEvent.keyboard('{End}{ArrowLeft}{ArrowLeft}y');
    await vi.waitFor(() => {
      expect(props.value).toBe('<b title="xy">');
    });

    const clipboardData = new DataTransfer();

    /**
     * Dispatch a clipboard event.
     * @param {string} type Event type.
     */
    const dispatch = (type) => {
      const event = new ClipboardEvent(type, { bubbles: true, cancelable: true });

      Object.defineProperty(event, 'clipboardData', { value: clipboardData });
      root.dispatchEvent(event);
    };

    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}');
    dispatch('copy');
    await userEvent.keyboard('{ArrowRight}');
    dispatch('paste');

    await vi.waitFor(() => {
      expect(props.value).toBe('<b title="xy"><b title="xy">');
    });
  });

  it('is escaped in an HTML block even if it’s in code', async () => {
    const props = $state({ value: '- <div>\n  q', modes: /** @type {any} */ (['rich-text']) });
    const screen = await render(TextEditor, props);

    const root = await vi.waitFor(() => {
      const found = screen.container.querySelector('[contenteditable="true"]');

      expect(found?.textContent).toContain('q');

      return /** @type {any} */ (found);
    });

    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });

    clipboardData.setData('text/html', '<code>&lt;img src=x&gt;</code>');
    clipboardData.setData('text/plain', '<img src=x>');
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    await userEvent.click(root);
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}{ArrowRight}');
    root.dispatchEvent(event);

    await vi.waitFor(() => {
      expect(props.value).toBe('- <div>\n  q`&#60;img src=x>`');
    });
  });

  it('is kept if it’s a line of a script copied in the script', async () => {
    const script = '<script>\nif (a<b) x();';

    const props = $state({
      value: script,
      heldValue: undefined,
      modes: /** @type {any} */ (['rich-text']),
    });

    const screen = await render(TextEditor, props);

    const root = await vi.waitFor(() => {
      const found = screen.container.querySelector('[contenteditable="true"]');

      expect(found?.textContent).toContain('x();');

      return /** @type {any} */ (found);
    });

    const clipboardData = new DataTransfer();

    /**
     * Dispatch a clipboard event.
     * @param {string} type Event type.
     */
    const dispatch = (type) => {
      const event = new ClipboardEvent(type, { bubbles: true, cancelable: true });

      Object.defineProperty(event, 'clipboardData', { value: clipboardData });
      root.dispatchEvent(event);
    };

    await userEvent.click(root);
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}{ArrowRight}');
    await userEvent.keyboard(`{Shift>}${'{ArrowLeft}'.repeat(13)}{/Shift}`);
    dispatch('copy');
    await userEvent.keyboard('{ArrowRight}');
    dispatch('paste');

    // The user has to agree to a change to a script, but its text is kept as it is
    await vi.waitFor(() => {
      expect(props.heldValue).toBeDefined();
    });
    expect(props.value).toBe(script);
    expect(screen.container.querySelector('textarea')?.value).toBe(`${script}if (a<b) x();`);
  });
});
