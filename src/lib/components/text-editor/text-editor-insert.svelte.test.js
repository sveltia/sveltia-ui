import { $getRoot as getRoot, $setSelection as setSelection } from 'lexical';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TextEditor from './text-editor.svelte';
import { createTestComponent } from '../../test-utils/editor.js';

/**
 * @import { LexicalEditor, TextNode } from 'lexical';
 */

/**
 * An inline component exported as a Markdown image.
 */
const image = createTestComponent({
  id: 'image',
  label: 'Image',
  markdown: '![](a.png)',
  inline: true,
});

/**
 * Render the editor with the image component, and wait for the value to be shown.
 * @param {Record<string, any>} [props] Props to add.
 * @returns {Promise<{ screen: any, props: Record<string, any> }>} Rendered editor and its props.
 */
const renderEditor = async (props = {}) => {
  /** @type {Record<string, any>} */
  const editorProps = $state({ value: 'Hello', components: [image], ...props });
  const screen = await render(TextEditor, editorProps);

  await vi.waitFor(() => {
    expect(screen.container.querySelector('.lexical-root')?.textContent).not.toBe('');
  });

  return { screen, props: editorProps };
};

/**
 * Put the caret in the rich text editor at the given offset of a text node, then move the focus to
 * an input standing in for a dialog, which clears the editor’s selection, in the editor state and
 * in the previous one, which Lexical would otherwise fall back to.
 * @param {HTMLElement} container Container of the editor.
 * @param {number} offset Caret offset.
 * @param {number} [index] Index of the text node.
 * @returns {Promise<() => void>} Function to remove the input.
 */
const leaveForDialog = async (container, offset, index = 0) => {
  const root = /** @type {HTMLElement & { __lexicalEditor: LexicalEditor }} */ (
    container.querySelector('.lexical-root')
  );

  const editor = root.__lexicalEditor;

  root.focus();
  editor.update(() => {
    /** @type {TextNode} */ (getRoot().getAllTextNodes()[index]).select(offset, offset);
  });
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(root);
  });

  const input = document.createElement('input');

  document.body.append(input);
  input.focus();

  for (let count = 0; count < 2; count += 1) {
    editor.update(() => {
      setSelection(null);
    });
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }

  return () => {
    input.remove();
  };
};

describe('TextEditor insertComponent()', () => {
  it('inserts inline instances within the text in the rich text mode', async () => {
    const { screen, props } = await renderEditor();

    await screen.component.insertComponent(image, [{}, {}]);
    await vi.waitFor(() => {
      expect(props.value).toBe('Hello![](a.png)![](a.png)');
    });
  });

  it('inserts instances as blocks in the rich text mode if asked', async () => {
    const { screen, props } = await renderEditor();

    await screen.component.insertComponent(image, [{}], { block: true });
    await vi.waitFor(() => {
      expect(props.value).toBe('Hello![](a.png)');
    });
    // A new paragraph follows the instance
    expect(screen.container.querySelectorAll('.lexical-root > p')).toHaveLength(2);
  });

  it('inserts the Markdown at the caret in the plain text mode, as blocks if asked', async () => {
    const { screen, props } = await renderEditor();

    await page.getByRole('button', { name: 'Edit in Markdown' }).click();

    const textArea = /** @type {HTMLTextAreaElement} */ (
      screen.container.querySelector('textarea')
    );

    await vi.waitFor(() => {
      expect(textArea.checkVisibility()).toBe(true);
    });
    textArea.setSelectionRange(5, 5);
    await screen.component.insertComponent(image, [{}]);
    expect(textArea.value).toBe('Hello![](a.png)');
    await screen.component.insertComponent(image, [{}, {}], { block: true });
    expect(textArea.value).toBe('Hello![](a.png)\n\n![](a.png)\n\n![](a.png)\n\n');
    await vi.waitFor(() => {
      expect(props.value).toBe(textArea.value);
    });

    // An empty list changes nothing, and leaves the focus alone
    textArea.blur();
    await screen.component.insertComponent(image, []);
    expect(textArea.value).toBe('Hello![](a.png)\n\n![](a.png)\n\n![](a.png)\n\n');
    expect(document.activeElement).not.toBe(textArea);
  });

  it('inserts nothing into HTML source in the plain text mode', async () => {
    const { screen, props } = await renderEditor({ value: '<p>Hello</p>', format: 'html' });

    await page.getByRole('button', { name: 'Edit in HTML' }).click();

    const textArea = /** @type {HTMLTextAreaElement} */ (
      screen.container.querySelector('textarea')
    );

    await vi.waitFor(() => {
      expect(textArea.checkVisibility()).toBe(true);
    });

    const { value } = textArea;

    textArea.setSelectionRange(value.length, value.length);
    // The source is HTML, which the component’s Markdown doesn’t belong in
    await screen.component.insertComponent(image, [{}]);
    expect(textArea.value).toBe(value);
    expect(props.value).toBe('<p>Hello</p>');
  });

  it('inserts nothing while the editor is read-only or disabled', async () => {
    const { screen, props } = await renderEditor({ readonly: true });

    await screen.component.insertComponent(image, [{}]);
    props.readonly = false;
    props.disabled = true;
    await screen.component.insertComponent(image, [{}]);
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    expect(props.value).toBe('Hello');
  });

  it('adds no paragraph after a block inserted into a table cell', async () => {
    const { screen, props } = await renderEditor({
      value: '| A |\n| --- |\n| B |',
      buttons: ['table'],
    });

    await vi.waitFor(() => {
      expect(screen.container.querySelectorAll('td, th')).toHaveLength(2);
    });

    const cell = /** @type {HTMLElement} */ (screen.container.querySelector('td'));

    cell.focus();
    document.getSelection()?.collapse(cell.querySelector('span')?.firstChild ?? cell, 1);
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(screen.container.querySelector('.lexical-root'));
    });
    await screen.component.insertComponent(image, [{}], { block: true });
    await vi.waitFor(() => {
      expect(props.value).toBe('| A |\n| --- |\n| B![](a.png) |');
    });
    expect(cell.querySelectorAll('p')).toHaveLength(1);
  });

  it('inserts where the caret was when the editor lost the focus, then focuses it', async () => {
    const { screen, props } = await renderEditor({ value: 'HelloWorld' });
    const removeInput = await leaveForDialog(screen.container, 5);

    await screen.component.insertComponent(image, [{}], { focus: true });
    await vi.waitFor(() => {
      expect(props.value).toBe('Hello![](a.png)World');
    });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(screen.container.querySelector('.lexical-root'));
    });
    removeInput();
  });

  it('inserts into the table cell the caret was in when the editor lost the focus', async () => {
    const { screen, props } = await renderEditor({
      value: '| A | B |\n| --- | --- |\n| C | D |',
      buttons: ['table'],
    });

    await vi.waitFor(() => {
      expect(screen.container.querySelectorAll('td, th')).toHaveLength(4);
    });

    const removeInput = await leaveForDialog(screen.container, 1, 2);

    await screen.component.insertComponent(image, [{}]);
    await vi.waitFor(() => {
      expect(props.value).toBe('| A | B |\n| --- | --- |\n| C![](a.png) | D |');
    });
    removeInput();
  });

  it('keeps a selection made since the editor lost the focus, like a drop point', async () => {
    const { screen, props } = await renderEditor({ value: 'HelloWorld' });
    const removeInput = await leaveForDialog(screen.container, 5);

    const root = /** @type {HTMLElement & { __lexicalEditor: LexicalEditor }} */ (
      screen.container.querySelector('.lexical-root')
    );

    // Lexical moves the selection to where files are dropped, without taking the focus
    root.__lexicalEditor.update(() => {
      /** @type {TextNode} */ (getRoot().getFirstDescendant()).select(2, 2);
    });
    await screen.component.insertComponent(image, [{}]);
    await vi.waitFor(() => {
      expect(props.value).toBe('He![](a.png)lloWorld');
    });
    removeInput();
  });

  it('skips the remembered caret once the content has been replaced', async () => {
    const { screen, props } = await renderEditor({ value: 'HelloWorld' });
    const removeInput = await leaveForDialog(screen.container, 5);

    // The content is imported again, like after a switch to the plain text mode and back, so the
    // nodes the caret was in are gone
    props.value = 'Goodbye';
    await vi.waitFor(() => {
      expect(screen.container.querySelector('.lexical-root')?.textContent).toBe('Goodbye');
    });
    await screen.component.insertComponent(image, [{}]);
    await vi.waitFor(() => {
      expect(props.value).toContain('![](a.png)');
    });
    expect(props.value.replace('![](a.png)', '')).toBe('Goodbye');
    removeInput();
  });
});

describe('TextEditor focus()', () => {
  it('moves the focus back to where the caret was in the rich text editor', async () => {
    const { screen, props } = await renderEditor({ value: 'HelloWorld' });
    const removeInput = await leaveForDialog(screen.container, 5);
    const root = screen.container.querySelector('.lexical-root');

    await screen.component.focus();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(root);
    });
    // The caret is back where it was, so content inserted now goes there
    await screen.component.insertComponent(image, [{}]);
    await vi.waitFor(() => {
      expect(props.value).toBe('Hello![](a.png)World');
    });
    removeInput();
  });

  it('focuses the `<textarea>` in the plain text mode', async () => {
    const { screen } = await renderEditor();

    await page.getByRole('button', { name: 'Edit in Markdown' }).click();

    const textArea = /** @type {HTMLTextAreaElement} */ (
      screen.container.querySelector('textarea')
    );

    await vi.waitFor(() => {
      expect(textArea.checkVisibility()).toBe(true);
    });
    textArea.blur();
    await screen.component.focus();
    expect(document.activeElement).toBe(textArea);
  });
});
