import { sleep } from '@sveltia/utils/misc';
import { UNDO_COMMAND } from 'lexical';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import TextEditor from './text-editor.svelte';
import { getScrollParent } from './widgets/auto-scroll.js';
import { createTestComponent, disableCodeHighlighter } from '../../test-utils/editor.js';
import { firePointer } from '../../test-utils/pointer.js';

/**
 * Get the editor element.
 * @param {HTMLElement} container Container.
 * @returns {HTMLDialogElement} Element.
 */
const getEditor = (container) =>
  /** @type {HTMLDialogElement} */ (container.querySelector('.sui.text-editor'));

/**
 * Wait until the rich text editor has rendered the given text.
 * @param {HTMLElement} container Container.
 * @param {string} text Text.
 * @returns {Promise<HTMLElement>} Editor root.
 */
const waitForText = async (container, text) => {
  const root = /** @type {HTMLElement} */ (container.querySelector('.lexical-root'));

  await vi.waitFor(() => {
    expect(root.textContent).toContain(text);
  });

  return root;
};

/**
 * Click the fullscreen button and wait for the editor to be switched.
 * @param {any} screen Render result.
 * @param {string} name Button label.
 */
const toggle = async (screen, name) => {
  await screen.getByRole('button', { name }).first().click();

  await vi.waitFor(() => {
    expect(getEditor(screen.container).matches(':modal')).toBe(name === 'Enter Fullscreen');
  });
};

/**
 * Make the container of an editor scroll, as a page does.
 * @param {HTMLElement} container Container.
 */
const makeScrollable = (container) => {
  container.style.cssText = 'height: 500px; overflow: auto';
};

/**
 * Render the editor in the plain text mode only, and wait for the value to be shown.
 * @param {string} value Value.
 * @returns {Promise<{ screen: any, textarea: HTMLTextAreaElement }>} Render result and text area.
 */
const renderPlainText = async (value) => {
  const screen = await render(TextEditor, { value, modes: ['plain-text'] });
  const textarea = /** @type {HTMLTextAreaElement} */ (screen.container.querySelector('textarea'));

  await vi.waitFor(() => expect(textarea.value).toBe(value));

  return { screen, textarea };
};

/**
 * Put the caret in the given text of the rich text editor.
 * @param {Element} root Editor root.
 * @param {number} offset Position in the text.
 * @param {number} [index] Index of the text.
 * @returns {Text} Text node.
 */
const placeCaret = (root, offset, index = 0) => {
  const text = /** @type {Text} */ (root.querySelectorAll('[data-lexical-text]')[index].firstChild);

  /** @type {Selection} */ (window.getSelection()).collapse(text, offset);

  return text;
};

/**
 * Create an inline component with a text field, like an editor component with a String field.
 * @returns {ReturnType<typeof createTestComponent>} Component.
 */
const createFieldComponent = () =>
  createTestComponent({
    id: 'field',
    label: 'Field',
    markdown: '[field]',
    inline: true,
    pattern: /\[field\]/,
    /**
     * Render a text field in the node.
     * @param {HTMLElement} element Element created for the node.
     */
    onCreateDOM: (element) => {
      const input = document.createElement('input');

      input.setAttribute('aria-label', 'Field Input');
      element.append(input);
    },
  });

/**
 * Wait for the block handle to be shown.
 * @param {HTMLElement} container Container.
 * @returns {Promise<{ handle: HTMLElement, button: HTMLElement }>} Handle and its button.
 */
const waitForHandle = async (container) => {
  const handle = /** @type {HTMLElement} */ (container.querySelector('.block-handle'));

  await vi.waitFor(() => expect(handle.hidden).toBe(false));

  return { handle, button: /** @type {HTMLElement} */ (handle.querySelector('button')) };
};

/**
 * Choose an item of the block handle’s menu with the keyboard, so the focus is to go back to the
 * handle, and wait for the menu to close.
 * @param {HTMLElement} container Container.
 * @param {HTMLElement} button Button of the handle.
 * @param {string} name Label of the item.
 */
const chooseFromHandleMenu = async (container, button, name) => {
  // The handle follows the mouse pointer, which WebKit reports moving as the content is scrolled
  // under it, even while the keyboard is used
  container.addEventListener('pointermove', (event) => event.stopPropagation(), true);
  button.focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByRole('menuitem', { name })).toBeVisible();
  /** @type {HTMLElement} */ (page.getByRole('menuitem', { name }).element()).focus();
  await userEvent.keyboard('{Enter}');
  // Long enough for the menu to close and give the focus back
  await sleep(600);
};

describe('TextEditor fullscreen', () => {
  beforeAll(() => {
    disableCodeHighlighter();
  });

  it('fills the page and goes back, keeping the content and caret', async () => {
    const screen = await render(TextEditor, { value: 'Hello world' });
    const editor = getEditor(screen.container);
    const root = await waitForText(screen.container, 'Hello');
    const before = editor.getBoundingClientRect().width;

    expect(editor.open).toBe(true);
    // Chromium would announce a dialog with `none` or `presentation` as a dialog all the same
    expect(editor.getAttribute('role')).toBe('group');
    expect(screen.getByRole('dialog').query()).toBeNull();
    // Place the caret between the two words, to check it’s not just put at either end
    root.focus();
    placeCaret(root, 5);
    await toggle(screen, 'Enter Fullscreen');

    await expect.element(screen.getByRole('dialog', { name: 'Text Editor' })).toBeVisible();
    expect(editor.getBoundingClientRect().width).toBe(window.innerWidth);
    expect(editor.getBoundingClientRect().height).toBe(window.innerHeight);
    await vi.waitFor(() => expect(document.activeElement).toBe(root));
    await userEvent.keyboard('!');
    await waitForText(screen.container, 'Hello! world');
    await toggle(screen, 'Exit Fullscreen');

    expect(editor.open).toBe(true);
    expect(editor.getBoundingClientRect().width).toBe(before);
    await vi.waitFor(() => expect(document.activeElement).toBe(root));
    await userEvent.keyboard('?');
    await waitForText(screen.container, 'Hello!? world');
    expect(root.textContent).toBe('Hello!? world');
    // The undo history is kept
    /** @type {any} */ (root).__lexicalEditor.dispatchCommand(UNDO_COMMAND, undefined);
    await vi.waitFor(() => expect(root.textContent).not.toBe('Hello!? world'));
  });

  it('keeps the plain text mode in fullscreen, and switches modes there', async () => {
    const screen = await render(TextEditor, { value: 'Some text' });

    const textarea = /** @type {HTMLTextAreaElement} */ (
      screen.container.querySelector('textarea')
    );

    await waitForText(screen.container, 'Some');
    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(textarea));
    expect(textarea.getBoundingClientRect().height).toBeGreaterThan(window.innerHeight / 2);
    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    await waitForText(screen.container, 'Some text');
    expect(getEditor(screen.container).matches(':modal')).toBe(true);
  });

  it('scrolls only the content in fullscreen', async () => {
    const value = Array.from({ length: 100 }, (_, i) => `Line ${i}`).join('\n\n');
    const screen = await render(TextEditor, { value });
    const editor = getEditor(screen.container);
    const root = await waitForText(screen.container, 'Line 99');

    await toggle(screen, 'Enter Fullscreen');
    expect(root.scrollHeight).toBeGreaterThan(root.clientHeight);
    expect(editor.scrollHeight).toBeLessThanOrEqual(editor.clientHeight + 1);
  });

  it('leaves fullscreen with the Escape key', async () => {
    const screen = await render(TextEditor, { value: 'Hello' });
    const root = await waitForText(screen.container, 'Hello');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(getEditor(screen.container).matches(':modal')).toBe(false));
    expect(getEditor(screen.container).open).toBe(true);
  });

  it('stays in fullscreen if something else takes the Escape key', async () => {
    const screen = await render(TextEditor, { value: 'Hello' });
    const root = await waitForText(screen.container, 'Hello');

    await toggle(screen, 'Enter Fullscreen');
    root.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    await root.focus();
    await userEvent.keyboard('{Escape}');
    expect(getEditor(screen.container).matches(':modal')).toBe(true);
  });

  it('closes only the menu with the Escape key', async () => {
    const screen = await render(TextEditor, { value: 'Hello' });

    await waitForText(screen.container, 'Hello');
    await toggle(screen, 'Enter Fullscreen');
    await screen.getByRole('button', { name: 'Show Text Style Options' }).click();
    await expect.element(screen.getByRole('menu')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
    expect(getEditor(screen.container).matches(':modal')).toBe(true);
  });

  it('follows the browser closing the dialog', async () => {
    const screen = await render(TextEditor, { value: 'Hello' });
    const editor = getEditor(screen.container);

    await waitForText(screen.container, 'Hello');
    await toggle(screen, 'Enter Fullscreen');
    editor.close();
    await expect.element(screen.getByRole('button', { name: 'Enter Fullscreen' })).toBeVisible();
    expect(editor.open).toBe(true);
    expect(editor.matches(':modal')).toBe(false);
  });

  it('keeps the button usable in a read-only editor', async () => {
    const screen = await render(TextEditor, { value: 'Hello', readonly: true });

    await waitForText(screen.container, 'Hello');
    await toggle(screen, 'Enter Fullscreen');
    await toggle(screen, 'Exit Fullscreen');
  });

  it('disables the button along with a disabled editor', async () => {
    const screen = await render(TextEditor, { value: 'Hello', disabled: true });

    await expect.element(screen.getByRole('button', { name: 'Enter Fullscreen' })).toBeDisabled();
  });

  it.each([{ multiline: false }, { minimal: true }])('has no button with %o', async (props) => {
    const screen = await render(TextEditor, { value: 'Hello', ...props });

    await waitForText(screen.container, 'Hello');
    expect(screen.container.querySelector('.fullscreen-toggle')).toBeNull();
  });

  it('leaves fullscreen when hidden', async () => {
    const screen = await render(TextEditor, { value: 'Hello' });
    const editor = getEditor(screen.container);

    await waitForText(screen.container, 'Hello');
    await toggle(screen, 'Enter Fullscreen');
    await screen.rerender({ value: 'Hello', hidden: true });
    await vi.waitFor(() => expect(editor.matches(':modal')).toBe(false));
    expect(editor.checkVisibility()).toBe(false);
  });

  it('keeps the focus state of another editor on the page', async () => {
    const first = await render(TextEditor, { value: 'First' });
    const second = await render(TextEditor, { value: 'Second' });
    const firstRoot = await waitForText(first.container, 'First');
    const secondRoot = await waitForText(second.container, 'Second');

    await firstRoot.focus();
    await secondRoot.focus();
    await expect.poll(() => document.activeElement).toBe(secondRoot);
  });

  it('keeps the table cell menu button above the content', async () => {
    const screen = await render(TextEditor, {
      value: '| Name |\n| --- |\n| Alice |',
      buttons: ['table'],
    });

    await waitForText(screen.container, 'Alice');
    await toggle(screen, 'Enter Fullscreen');
    await screen.getByRole('cell', { name: 'Alice' }).click();

    await expect
      .poll(() => {
        const button = screen.container.querySelector('.table-cell-menu-button button');

        if (!button) {
          return false;
        }

        const { x, y, width, height } = button.getBoundingClientRect();

        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })
      .toBe(true);
  });

  it('can be exited while the rest of the toolbar is disabled', async () => {
    const field = createFieldComponent();
    const screen = await render(TextEditor, { value: 'Hello [field]', components: [field] });

    await waitForText(screen.container, 'Hello');
    await toggle(screen, 'Enter Fullscreen');
    await screen.getByRole('textbox', { name: 'Field Input' }).click();
    await expect
      .element(screen.getByRole('toolbar', { name: 'Text Editor' }))
      .toHaveAttribute('aria-disabled', 'true');
    await toggle(screen, 'Exit Fullscreen');
  });

  const longText = Array.from({ length: 200 }, (_, i) => `Line ${i}`).join('\n\n');

  it('scrolls the page back to where it was', async () => {
    const screen = await render(TextEditor, { value: longText });
    const { container } = screen;

    makeScrollable(container);
    await waitForText(container, 'Line 199');
    container.scrollTo({ top: 3000, behavior: 'instant' });
    // Click in script, as a real click would scroll to the toolbar, which isn’t sticky here
    /** @type {HTMLElement} */ (container.querySelector('.fullscreen-toggle')).click();
    await vi.waitFor(() => expect(getEditor(container).matches(':modal')).toBe(true));
    getEditor(container).close();
    await vi.waitFor(() => expect(getEditor(container).matches(':modal')).toBe(false));
    await vi.waitFor(() => expect(container.scrollTop).toBeGreaterThan(0));
  });

  it.each(['never focused', 'the caret out of view'])(
    'goes back to where the page was with the button, with %s',
    async (state) => {
      const screen = await render(TextEditor, { value: longText });
      const { container } = screen;

      makeScrollable(container);

      const root = await waitForText(container, 'Line 199');
      const button = /** @type {HTMLElement} */ (container.querySelector('.fullscreen-toggle'));

      if (state !== 'never focused') {
        root.focus({ preventScroll: true });
        placeCaret(root, 2);
      }

      container.scrollTo({ top: 3000, behavior: 'instant' });
      button.click();
      await vi.waitFor(() => expect(getEditor(container).matches(':modal')).toBe(true));
      await vi.waitFor(() => expect(document.activeElement).toBe(root));
      button.click();
      await vi.waitFor(() => expect(getEditor(container).matches(':modal')).toBe(false));
      // Long enough for a smooth scroll to end
      await sleep(600);
      expect(container.scrollTop).toBeCloseTo(3000, -1);
    },
  );

  it('goes back to where the page was from the plain text mode', async () => {
    const { screen, textarea } = await renderPlainText(longText);
    const { container } = screen;

    makeScrollable(container);

    const button = /** @type {HTMLElement} */ (container.querySelector('.fullscreen-toggle'));

    // Long enough for the text box to grow to fit the text
    await vi.waitFor(() => expect(container.scrollHeight).toBeGreaterThan(3500));
    container.scrollTo({ top: 3000, behavior: 'instant' });
    button.click();
    await vi.waitFor(() => expect(document.activeElement).toBe(textarea));
    button.click();
    await vi.waitFor(() => expect(getEditor(container).matches(':modal')).toBe(false));
    // Long enough for a smooth scroll to end
    await sleep(600);
    expect(container.scrollTop).toBeCloseTo(3000, -1);
  });

  it('starts at the top if the text has never had the focus', async () => {
    const screen = await render(TextEditor, { value: longText });
    const root = await waitForText(screen.container, 'Line 199');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));
    await userEvent.keyboard('X');
    await waitForText(screen.container, 'XLine 0');
    expect(root.scrollTop).toBeLessThan(100);
  });

  it('starts at the top of the plain text too', async () => {
    const { screen, textarea } = await renderPlainText(longText);

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(textarea));
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.scrollTop).toBe(0);
  });

  it('scrolls to the caret', async () => {
    const screen = await render(TextEditor, { value: longText });
    const root = await waitForText(screen.container, 'Line 199');

    root.focus();

    const line = placeCaret(root, 2, 150);

    await toggle(screen, 'Enter Fullscreen');

    await expect
      .poll(() => {
        const rect = /** @type {Element} */ (line.parentElement).getBoundingClientRect();

        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      })
      .toBe(true);
  });

  it('scrolls to the caret in the plain text', async () => {
    const { screen, textarea } = await renderPlainText(longText);

    textarea.focus();
    textarea.setSelectionRange(longText.length / 2, longText.length / 2);
    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(textarea.scrollTop).toBeGreaterThan(0));
    expect(textarea.scrollTop).toBeLessThan(textarea.scrollHeight - textarea.clientHeight);
  });

  it('shows the suggestions for a link', async () => {
    const screen = await render(TextEditor, {
      value: 'Hello',
      /**
       * Suggest a page whatever is typed.
       * @returns {{ label: string, url: string }[]} Suggestions.
       */
      getLinkSuggestions: () => [{ label: 'Some Page', url: '/page' }],
    });

    const root = await waitForText(screen.container, 'Hello');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));
    /** @type {Selection} */ (window.getSelection()).selectAllChildren(
      /** @type {Element} */ (root.querySelector('p')),
    );
    await screen.getByRole('button', { name: 'Link' }).click();
    await userEvent.keyboard('So');

    await expect
      .poll(() => {
        let node = document.querySelector('[role="option"]');
        let opacity = node ? 1 : 0;

        for (; node; node = node.parentElement) {
          opacity *= Number(getComputedStyle(node).opacity);
        }

        return opacity;
      })
      .toBe(1);
  });

  it.each(
    /** @type {const} */ ([
      ['rich text', 'rich-text', '.lexical-root'],
      ['plain text', 'plain-text', 'textarea'],
    ]),
  )('has no focus ring around the %s', async (_name, mode, selector) => {
    const screen = await render(TextEditor, { value: 'Hello', modes: [mode] });
    const { container } = screen;
    const field = /** @type {HTMLElement} */ (container.querySelector(selector));

    await vi.waitFor(() =>
      expect(/** @type {HTMLTextAreaElement} */ (field).value ?? field.textContent).toBe('Hello'),
    );
    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(field));
    await userEvent.keyboard('!');

    const { outlineStyle, outlineWidth } = getComputedStyle(field);

    expect(outlineStyle === 'none' || outlineWidth === '0px').toBe(true);
  });

  it('keeps the block handle beside its block as the content is scrolled', async () => {
    const screen = await render(TextEditor, { value: longText });
    const { container } = screen;
    const root = await waitForText(container, 'Line 199');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));

    const { handle } = await waitForHandle(container);
    const block = /** @type {HTMLElement} */ (root.children[0]);
    /**
     * Get how far the handle is below the top of the first block.
     * @returns {number} Pixels.
     */
    const getOffset = () => handle.getBoundingClientRect().top - block.getBoundingClientRect().top;
    const offset = getOffset();
    const textStart = Number.parseFloat(getComputedStyle(root).paddingLeft);

    // Beside the text rather than at the edge of the page
    expect(handle.getBoundingClientRect().left).toBeCloseTo(textStart - 28, -1);
    root.scrollTo({ top: 10, behavior: 'instant' });
    await vi.waitFor(() => expect(getOffset()).toBeCloseTo(offset, 0));
    // Not over the toolbar once the block is out of view
    root.scrollTo({ top: 500, behavior: 'instant' });
    await vi.waitFor(() => expect(handle.hidden).toBe(true));
  });

  it('scrolls the content when a block is dragged to its edge', async () => {
    const screen = await render(TextEditor, { value: longText });
    const root = await waitForText(screen.container, 'Line 199');

    await toggle(screen, 'Enter Fullscreen');
    expect(getScrollParent(root)).toBe(root);
  });

  it('can scroll the content of an editor with the `flex` prop', async () => {
    const screen = await render(TextEditor, { value: longText, flex: true });
    const root = await waitForText(screen.container, 'Line 199');

    await toggle(screen, 'Enter Fullscreen');
    expect(root.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(root.scrollHeight).toBeGreaterThan(root.clientHeight);
  });

  it('starts at the top if only a field of a component has had the focus', async () => {
    const field = createFieldComponent();

    const screen = await render(TextEditor, {
      value: `[field]\n\n${longText}`,
      components: [field],
    });

    const root = await waitForText(screen.container, 'Line 199');

    await vi.waitFor(() => expect(root.querySelector('input')).not.toBeNull());
    /** @type {HTMLInputElement} */ (root.querySelector('input')).focus();
    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));
    expect(root.scrollTop).toBe(0);
  });

  it('starts at the top after switching to a mode that has never had the focus', async () => {
    const screen = await render(TextEditor, { value: longText });
    const { container } = screen;
    const root = await waitForText(container, 'Line 199');
    const textarea = /** @type {HTMLTextAreaElement} */ (container.querySelector('textarea'));

    root.focus();
    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    await vi.waitFor(() => expect(textarea.value).toContain('Line 199'));
    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(textarea));
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.scrollTop).toBe(0);
  });

  it('keeps the block handle and focus on a block moved out of view from the menu', async () => {
    const list = Array.from({ length: 60 }, (_, i) => `- item ${i}`).join('\n');
    const screen = await render(TextEditor, { value: `Top\n\n${list}` });
    const { container } = screen;
    const root = await waitForText(container, 'item 59');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));

    const { handle, button } = await waitForHandle(container);

    await chooseFromHandleMenu(container, button, 'Move Down');
    expect(root.lastElementChild?.textContent).toContain('Top');
    expect(handle.hidden).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('keeps the handle on a block taller than the view moved from the menu', async () => {
    const list = Array.from({ length: 80 }, (_, i) => `- item ${i}`).join('\n');
    const screen = await render(TextEditor, { value: `One\n\nTwo\n\nThree\n\n${list}` });
    const { container } = screen;
    const root = await waitForText(container, 'item 79');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));

    const block = /** @type {HTMLElement} */ (root.children[3]);

    block.scrollIntoView({ block: 'start', behavior: 'instant' });
    await userEvent.click(/** @type {Element} */ (block.querySelector('li')));

    const { handle, button } = await waitForHandle(container);

    await chooseFromHandleMenu(container, button, 'Move Up');
    expect(root.children[2].textContent).toContain('item 0');
    expect(handle.hidden).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('starts at the top of plain text replaced since it had the focus', async () => {
    const screen = await render(TextEditor, { value: longText });
    const { container } = screen;
    const textarea = /** @type {HTMLTextAreaElement} */ (container.querySelector('textarea'));

    await waitForText(container, 'Line 199');
    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    await vi.waitFor(() => expect(textarea.value).toContain('Line 199'));
    textarea.focus();
    textarea.blur();
    await screen.rerender({ value: longText.replaceAll('Line', 'Row') });
    await vi.waitFor(() => expect(textarea.value).toContain('Row 199'));
    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(textarea));
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.scrollTop).toBe(0);
  });

  it('moves the drop line as the content is scrolled during a drag', async () => {
    const screen = await render(TextEditor, { value: longText });
    const { container } = screen;
    const root = await waitForText(container, 'Line 199');

    await toggle(screen, 'Enter Fullscreen');
    await vi.waitFor(() => expect(document.activeElement).toBe(root));

    const { button } = await waitForHandle(container);

    /**
     * Press or move the pointer on the handle.
     * @param {string} type Event type.
     * @param {number} clientY Vertical position.
     */
    const fire = (type, clientY) => {
      firePointer(button, type, { clientY });
    };

    /**
     * Get the position of the drop line.
     * @returns {number | undefined} Pixels from the top of the window.
     */
    const getLineTop = () =>
      container.querySelector('.block-drop-line')?.getBoundingClientRect().top;

    fire('pointerdown', button.getBoundingClientRect().top + 12);
    fire('pointermove', 400);
    await vi.waitFor(() => expect(getLineTop()).toBeDefined());

    const before = /** @type {number} */ (getLineTop());

    root.scrollBy({ top: 13, behavior: 'instant' });
    await vi.waitFor(() => expect(getLineTop()).not.toBe(before));
    await userEvent.keyboard('{Escape}');
    // The drag is cancelled, not fullscreen mode
    expect(getEditor(container).matches(':modal')).toBe(true);
  });
});
