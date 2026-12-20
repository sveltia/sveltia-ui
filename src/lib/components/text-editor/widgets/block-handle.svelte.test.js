import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import TextEditor from '../text-editor.svelte';
import { createTestComponent } from '../../../test-utils/editor.js';

const VALUE = 'Alpha\n\nBravo\n\nCharlie';

/**
 * Render the editor, and wait for the value to be shown.
 * @param {Record<string, any>} [props] Props to add.
 * @returns {Promise<{ screen: any, props: Record<string, any>, root: HTMLElement,
 * handle: () => HTMLElement }>}
 * Props, editor root and a function getting the handle.
 */
const renderEditor = async (props = {}) => {
  /** @type {Record<string, any>} */
  const editorProps = $state({ value: VALUE, ...props });
  const screen = await render(TextEditor, editorProps);
  const root = /** @type {HTMLElement} */ (screen.container.querySelector('.lexical-root'));

  await vi.waitFor(() => {
    expect(root.textContent).toContain('Alpha');
  });

  return {
    screen,
    props: editorProps,
    root,
    /**
     * Get the handle.
     * @returns {HTMLElement} Element positioning the handle.
     */
    handle: () => /** @type {HTMLElement} */ (screen.container.querySelector('.block-handle')),
  };
};

/**
 * Get the paragraph with the given text.
 * @param {HTMLElement} root Editor root.
 * @param {string} text Text.
 * @returns {HTMLElement} Paragraph.
 */
const getBlock = (root, text) =>
  /** @type {HTMLElement} */ ([...root.children].find((element) => element.textContent === text));

/**
 * Dispatch a pointer event at the middle of the given element, or at the given position.
 * @param {Element} target Element.
 * @param {string} type Event type.
 * @param {PointerEventInit} [init] Event options.
 */
const firePointer = (target, type, init = {}) => {
  const { left, top, width, height } = target.getBoundingClientRect();

  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      composed: true,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: left + width / 2,
      clientY: top + height / 2,
      ...init,
    }),
  );
};

/**
 * Hover the given block, and wait for the handle.
 * @param {HTMLElement} root Editor root.
 * @param {string} text Text of the block.
 * @param {HTMLElement} handle Handle element.
 * @returns {Promise<HTMLButtonElement>} Button of the handle.
 */
const hover = async (root, text, handle) => {
  firePointer(getBlock(root, text), 'pointermove', { buttons: 0 });
  await vi.waitFor(() => {
    expect(handle.hidden).toBe(false);
  });

  return /** @type {HTMLButtonElement} */ (handle.querySelector('button'));
};

/**
 * Drag the handle of a block to the given position.
 * @param {HTMLButtonElement} button Button of the handle.
 * @param {number} clientY Vertical position to drag to.
 * @param {string} [end] Type of the event ending the drag.
 */
const drag = (button, clientY, end = 'pointerup') => {
  firePointer(button, 'pointerdown');
  firePointer(button, 'pointermove', { clientY });
  firePointer(button, end, { clientY });
};

describe('BlockHandle', () => {
  it('shows the handle beside the block under the mouse pointer', async () => {
    const { root, handle } = await renderEditor();

    expect(handle().hidden).toBe(true);

    await hover(root, 'Bravo', handle());

    const { top, bottom } = getBlock(root, 'Bravo').getBoundingClientRect();
    const rect = handle().getBoundingClientRect();

    expect(rect.top + rect.height / 2).toBeGreaterThan(top);
    expect(rect.top + rect.height / 2).toBeLessThan(bottom);

    handle().parentElement?.dispatchEvent(new PointerEvent('pointerleave'));
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(true);
    });
  });

  it('ignores a touch pointer, and one above the editor', async () => {
    const { root, handle } = await renderEditor();

    firePointer(getBlock(root, 'Alpha'), 'pointermove', { pointerType: 'touch' });
    firePointer(root, 'pointermove', { clientY: 0 });
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    expect(handle().hidden).toBe(true);
  });

  it('follows the caret while the editor has the focus', async () => {
    const { root, handle } = await renderEditor();

    await userEvent.click(page.getByText('Charlie'));
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(false);
    });

    const { top } = getBlock(root, 'Charlie').getBoundingClientRect();

    expect(Math.abs(handle().getBoundingClientRect().top - top)).toBeLessThan(10);
    // The mouse pointer is still over the block after the click
    handle().parentElement?.dispatchEvent(new PointerEvent('pointerleave'));
    root.blur();
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(true);
    });
  });

  it('puts the handle beside a table when the caret is in one of its cells', async () => {
    const { root, handle } = await renderEditor({
      value: 'Alpha\n\n| Name |\n| --- |\n| Bravo |',
      buttons: ['table'],
    });

    await userEvent.click(page.getByText('Bravo'));
    handle().parentElement?.dispatchEvent(new PointerEvent('pointerleave'));
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(false);
    });

    const table = /** @type {HTMLElement} */ (root.querySelector('table'));

    expect(
      Math.abs(handle().getBoundingClientRect().top - table.getBoundingClientRect().top),
    ).toBeLessThan(10);
  });

  it('moves a block by dragging the handle, as a step of its own to undo', async () => {
    const { props, root, handle } = await renderEditor();
    const button = await hover(root, 'Alpha', handle());

    drag(button, getBlock(root, 'Charlie').getBoundingClientRect().bottom + 5);
    await vi.waitFor(() => {
      expect(props.value).toBe('Bravo\n\nCharlie\n\nAlpha');
    });

    root.focus();
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
    await vi.waitFor(() => {
      expect(props.value).toBe(VALUE);
    });
  });

  it('shows where the block would land, only where it would move', async () => {
    const { root, handle } = await renderEditor();
    const button = await hover(root, 'Bravo', handle());
    const { top, height } = getBlock(root, 'Bravo').getBoundingClientRect();

    firePointer(button, 'pointerdown');
    firePointer(button, 'pointermove', { clientY: top + height / 4 });
    expect(document.querySelector('.block-drop-line')).toBeNull();

    firePointer(button, 'pointermove', {
      clientY: getBlock(root, 'Alpha').getBoundingClientRect().top,
    });
    await vi.waitFor(() => {
      expect(document.querySelector('.block-drop-line')).not.toBeNull();
    });
    firePointer(button, 'pointerup');
  });

  it('cancels a drag with the Escape key or a cancelled pointer', async () => {
    const { props, root, handle } = await renderEditor();
    const button = await hover(root, 'Alpha', handle());
    const clientY = getBlock(root, 'Charlie').getBoundingClientRect().bottom;

    firePointer(button, 'pointerdown');
    firePointer(button, 'pointermove', { clientY });

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    firePointer(button, 'pointerup', { clientY });

    await hover(root, 'Alpha', handle());
    drag(button, clientY, 'pointercancel');
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(props.value).toBe(VALUE);
  });

  it('leaves a press on the handle without a drag as a click, which opens the menu', async () => {
    const { props, root, handle } = await renderEditor();

    await hover(root, 'Bravo', handle());
    await userEvent.click(page.getByRole('button', { name: 'Show Block Options' }));
    await userEvent.click(page.getByRole('menuitem', { name: 'Move Up' }));
    await vi.waitFor(() => {
      expect(props.value).toBe('Bravo\n\nAlpha\n\nCharlie');
    });
  });

  it('moves a block with the keyboard, keeping the handle on it', async () => {
    const { props, root, handle } = await renderEditor();

    await userEvent.click(page.getByText('Alpha'));
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(false);
    });

    const button = /** @type {HTMLButtonElement} */ (handle().querySelector('button'));

    button.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(page.getByRole('menuitem', { name: 'Move Down' }));
    await vi.waitFor(() => {
      expect(props.value).toBe('Bravo\n\nAlpha\n\nCharlie');
    });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
    expect(
      Math.abs(
        button.getBoundingClientRect().top - getBlock(root, 'Alpha').getBoundingClientRect().top,
      ),
    ).toBeLessThan(10);
  });

  it('disables the items that can’t move the block', async () => {
    const { root, handle } = await renderEditor();

    await hover(root, 'Alpha', handle());
    await userEvent.click(page.getByRole('button', { name: 'Show Block Options' }));
    await expect.element(page.getByRole('menuitem', { name: 'Move Up' })).toBeDisabled();
    await expect.element(page.getByRole('menuitem', { name: 'Move Down' })).toBeEnabled();
  });

  it('puts the handle on the right in a right-to-left editor', async () => {
    const { root, handle } = await renderEditor({ dir: 'rtl' });

    await hover(root, 'Alpha', handle());
    await vi.waitFor(() => {
      expect(handle().getBoundingClientRect().left).toBeGreaterThan(
        root.getBoundingClientRect().left + root.getBoundingClientRect().width / 2,
      );
    });
  });

  it('scrolls the pane while a block is dragged near its edge', async () => {
    const { root, handle } = await renderEditor({
      value: Array.from({ length: 30 }, (_, index) => `Line ${index}`)
        .join('\n\n')
        .replace('Line 0', 'Alpha'),
    });

    const wrapper = /** @type {HTMLElement} */ (root.closest('.text-editor'));
    const pane = /** @type {HTMLElement} */ (wrapper.parentElement);

    pane.style.cssText = 'height: 200px; overflow: auto';

    const button = await hover(root, 'Alpha', handle());
    const clientY = pane.getBoundingClientRect().bottom - 5;

    firePointer(button, 'pointerdown');
    firePointer(button, 'pointermove', { clientY });
    await vi.waitFor(() => {
      expect(pane.scrollTop).toBeGreaterThan(20);
    });
    firePointer(button, 'pointermove', { clientY: pane.getBoundingClientRect().top + 5 });

    const scrolled = pane.scrollTop;

    await vi.waitFor(() => {
      expect(pane.scrollTop).toBeLessThan(scrolled);
    });
    firePointer(button, 'pointercancel');
  });

  it('leaves the handles of other editors alone while its menu is open', async () => {
    const first = await renderEditor();
    const second = await renderEditor();

    // Give the second editor a caret, then leave it
    second.root.focus();
    await vi.waitFor(() => {
      expect(second.handle().hidden).toBe(false);
    });
    second.root.blur();
    await vi.waitFor(() => {
      expect(second.handle().hidden).toBe(true);
    });

    await hover(first.root, 'Alpha', first.handle());
    /** @type {HTMLButtonElement} */ (first.handle().querySelector('button')).click();
    await expect.element(page.getByRole('menuitem', { name: 'Move Down' })).toBeVisible();
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(second.handle().hidden).toBe(true);
  });

  it('opens no menu when the pointer is released after a drag cancelled with Escape', async () => {
    const { root, handle } = await renderEditor();
    const button = await hover(root, 'Alpha', handle());

    firePointer(button, 'pointerdown');
    firePointer(button, 'pointermove', {
      clientY: getBlock(root, 'Charlie').getBoundingClientRect().bottom,
    });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // The button is released later, back over the handle
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    firePointer(button, 'pointerup');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(button.getAttribute('aria-expanded')).not.toBe('true');
  });

  it('lets go of the block when a press is cancelled', async () => {
    const { root, handle } = await renderEditor();
    const button = await hover(root, 'Alpha', handle());

    firePointer(button, 'pointerdown');
    firePointer(button, 'pointercancel');
    handle().parentElement?.dispatchEvent(new PointerEvent('pointerleave'));
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(true);
    });
  });

  it('keeps the element of an editor component it moves', async () => {
    const onCreateDOM = vi.fn();

    const callout = createTestComponent({
      id: 'callout',
      label: 'Callout',
      markdown: '::callout::',
      onCreateDOM,
    });

    const screenProps = await renderEditor({ components: [callout] });
    const { root, handle } = screenProps;

    await screenProps.screen.component.insertComponent(callout, [{}]);
    await vi.waitFor(() => {
      expect(root.querySelector('[data-lexical-decorator]')).not.toBeNull();
    });

    const element = /** @type {HTMLElement} */ (root.querySelector('[data-lexical-decorator]'));

    /**
     * Get the block elements, without those Lexical adds beside a decorator for the caret.
     * @returns {Element[]} Elements.
     */
    const getBlocks = () =>
      [...root.children].filter((child) => !child.hasAttribute('data-lexical-decorator-boundary'));

    const toEnd = getBlocks()[0] === element;

    firePointer(element, 'pointermove', { buttons: 0 });
    await vi.waitFor(() => {
      expect(handle().hidden).toBe(false);
    });

    const button = /** @type {HTMLButtonElement} */ (handle().querySelector('button'));
    const { top, bottom } = root.getBoundingClientRect();

    drag(button, toEnd ? bottom : top);
    await vi.waitFor(() => {
      expect(getBlocks().at(toEnd ? -1 : 0)).toBe(element);
    });
    expect(onCreateDOM).toHaveBeenCalledTimes(1);
  });

  it('moves the block at the caret with Alt+Up and Alt+Down, even a list item', async () => {
    const { props, root } = await renderEditor({ value: 'Alpha\n\n- One\n- Two' });

    await userEvent.click(page.getByText('Two'));
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await vi.waitFor(() => {
      expect(props.value).toBe('- One\n- Two\n\nAlpha');
    });
    expect(document.activeElement).toBe(root);

    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await vi.waitFor(() => {
      expect(props.value).toBe('Alpha\n\n- One\n- Two');
    });
  });

  it('keeps a block moved with the keyboard below the sticky toolbar', async () => {
    const { root } = await renderEditor({
      value: ['Alpha', ...Array.from({ length: 30 }, (_, index) => `Line ${index}`)].join('\n\n'),
    });

    const wrapper = /** @type {HTMLElement} */ (root.closest('.text-editor'));
    const pane = /** @type {HTMLElement} */ (wrapper.parentElement);
    const toolbar = /** @type {HTMLElement} */ (wrapper.querySelector('[role="toolbar"]'));

    pane.style.cssText = 'height: 300px; overflow: auto';

    await userEvent.click(page.getByText('Line 20', { exact: true }));

    const block = getBlock(root, 'Line 20');

    // Scroll the block right below the toolbar, then move it up
    pane.scrollTop += block.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom;
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await vi.waitFor(() => {
      expect(block.nextElementSibling?.textContent).toBe('Line 19');
      expect(block.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        toolbar.getBoundingClientRect().bottom - 1,
      );
    });
  });

  it('leaves Alt+Up to move lines within a code block', async () => {
    const { props } = await renderEditor({ value: 'Alpha\n\n```js\none\ntwo\n```' });

    await vi.waitFor(() => {
      expect(page.getByText('two').query()).not.toBeNull();
    });
    await userEvent.click(page.getByText('two'));
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await vi.waitFor(() => {
      expect(props.value).toBe('Alpha\n\n```js\ntwo\none\n```');
    });
  });

  it.each(['ArrowUp', 'ArrowDown'])(
    'keeps the same blocks selected after %s past a divider',
    async (arrow) => {
      const { props, root } = await renderEditor({
        value: 'Alpha\n\nBravo\n\n---\n\nCharlie\n\nDelta\n\nEcho',
      });

      /**
       * Get the text node of a paragraph.
       * @param {string} text Text.
       * @returns {Node} Text node.
       */
      const textNode = (text) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = /** @type {Node} */ (walker.nextNode());

        while (node.textContent !== text) {
          node = /** @type {Node} */ (walker.nextNode());
        }

        return node;
      };

      await vi.waitFor(() => {
        expect(root.textContent).toContain('Echo');
      });
      await userEvent.click(page.getByText('Bravo'));
      // From the start of Bravo to the start of Charlie, over the divider
      window.getSelection()?.setBaseAndExtent(textNode('Bravo'), 0, textNode('Charlie'), 0);
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });

      /**
       * Press Alt and the arrow key, and wait for the value.
       * @param {string} value Expected value.
       */
      const press = async (value) => {
        await userEvent.keyboard(`{Alt>}{${arrow}}{/Alt}`);
        await vi.waitFor(() => {
          expect(props.value).toBe(value);
        });
      };

      if (arrow === 'ArrowDown') {
        await press('Alpha\n\nCharlie\n\nBravo\n\n***\n\nDelta\n\nEcho');
        await press('Alpha\n\nCharlie\n\nDelta\n\nBravo\n\n***\n\nEcho');
      } else {
        await press('Bravo\n\n***\n\nAlpha\n\nCharlie\n\nDelta\n\nEcho');
        // Already at the top, so only the next press the other way shows the selection
        await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
        await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
        // Back in the original order, the value is the original text
        await vi.waitFor(() => {
          expect(props.value).toBe('Alpha\n\nBravo\n\n---\n\nCharlie\n\nDelta\n\nEcho');
        });
      }
    },
  );

  it('drops nothing when another pointer presses the handle during a drag', async () => {
    const { props, root, handle } = await renderEditor();

    await hover(root, 'Alpha', handle());

    const button = /** @type {HTMLButtonElement} */ (handle().querySelector('button'));
    const { bottom } = getBlock(root, 'Charlie').getBoundingClientRect();
    const second = { pointerId: 2, pointerType: 'touch' };

    /**
     * Do nothing, as this pointer can’t be captured.
     */
    button.setPointerCapture = () => {};

    firePointer(button, 'pointerdown');
    firePointer(document.body, 'pointermove', { clientY: bottom + 10 });
    firePointer(button, 'pointerdown', second);
    firePointer(button, 'pointerup', second);
    await expect.poll(() => handle().classList.contains('dragging')).toBe(false);
    expect(document.querySelector('.block-drop-line')).toBeNull();
    expect(props.value).toBe(VALUE);
  });

  it('follows its block when hovered again after a shift', async () => {
    const { root, handle } = await renderEditor();

    await hover(root, 'Bravo', handle());

    const { top } = handle().getBoundingClientRect();

    // Moves the editor without resizing it
    root.style.marginTop = '40px';
    firePointer(getBlock(root, 'Bravo'), 'pointermove', { buttons: 0 });
    await expect.poll(() => handle().getBoundingClientRect().top).toBeCloseTo(top + 40, 0);
  });

  it('has no shortcut in a minimal editor', async () => {
    const { props } = await renderEditor({ minimal: true });

    await userEvent.click(page.getByText('Charlie'));
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    expect(props.value).toBe(VALUE);
  });

  it('has no handle in a minimal, single-line or read-only editor', async () => {
    const { handle } = await renderEditor({ minimal: true });

    expect(handle()).toBeNull();

    const single = await renderEditor({ value: 'Alpha', multiline: false });

    expect(single.handle()).toBeNull();

    const readonly = await renderEditor({ readonly: true });

    expect(readonly.handle()).toBeNull();
  });
});
