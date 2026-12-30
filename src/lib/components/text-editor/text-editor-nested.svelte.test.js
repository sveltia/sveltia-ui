import { sleep } from '@sveltia/utils/misc';
import { mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import TextEditor from './text-editor.svelte';
import { createTestComponent } from '../../test-utils/editor.js';
import { getEffectiveOpacity } from '../../test-utils/styles.js';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Editors mounted in the nested component, unmounted after each test.
 * @type {Record<string, any>[]}
 */
const innerEditors = [];

/**
 * Inline component rendering a text editor with enough lines to be taller than the scrolling
 * container, like an editor component with a rich text field of its own.
 */
const nested = createTestComponent({
  id: 'nested',
  label: 'Nested',
  markdown: '[nested]',
  inline: true,
  pattern: /\[nested\]/,
  /**
   * Render a text editor in the node.
   * @param {HTMLElement} element Element created for the node.
   */
  onCreateDOM: (element) => {
    innerEditors.push(
      mount(TextEditor, {
        target: element,
        props: {
          value: Array.from({ length: 40 }, (_, index) => `Inner ${index + 1}`).join('\n\n'),
          buttons: ['bold', 'heading-1'],
        },
      }),
    );
  },
});

/**
 * Inline component with a text field, like an editor component with a String field.
 */
const field = createTestComponent({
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

afterEach(() => {
  innerEditors.splice(0).forEach((editor) => unmount(editor));
});

it('keeps the message of the outer editor on a held change clear of a nested one', async () => {
  const { container } = await render(TextEditor, {
    value: '[nested] `<img src=x onerror=void(0)>`',
    heldValue: '[nested] <img src=x onerror=void(0)>',
    buttons: ['bold'],
    components: [nested],
    readonly: true,
  });

  container.style.height = '400px';
  container.style.overflow = 'auto';

  await vi.waitFor(() => {
    expect(container.querySelectorAll('[role="toolbar"]')).toHaveLength(2);
    expect(container.querySelector('.held-change')).not.toBeNull();
  });

  const message = /** @type {HTMLElement} */ (container.querySelector('.held-change'));
  const innerToolbar = [...container.querySelectorAll('[role="toolbar"]')][1];

  container.scrollTop = 600;

  await vi.waitFor(() => {
    expect(message.getBoundingClientRect().height).toBeGreaterThan(20);
    expect(innerToolbar.getBoundingClientRect().top).toBeCloseTo(
      message.getBoundingClientRect().bottom,
      0,
    );
  });
  expect(Number(getComputedStyle(innerToolbar).zIndex)).toBeLessThan(
    Number(getComputedStyle(message).zIndex),
  );
});

it('stacks the sticky toolbar of a nested editor below the outer one', async () => {
  const after = Array.from({ length: 40 }, (_, index) => `After ${index + 1}`).join('\n\n');

  const screen = await render(TextEditor, {
    value: `Outer\n\n[nested]\n\n${after}`,
    buttons: ['bold'],
    components: [nested],
    // The toolbar height set on the root is kept along with the given style
    style: 'color: inherit',
  });

  const { container } = screen;

  container.style.height = '400px';
  container.style.overflow = 'auto';

  await expect.element(screen.getByText('Inner 40')).toBeInTheDocument();

  const [outerEditor, innerEditor] = /** @type {HTMLElement[]} */ ([
    ...container.querySelectorAll('.sui.text-editor'),
  ]);

  const [outerToolbar, innerToolbar] = /** @type {HTMLElement[]} */ ([
    ...container.querySelectorAll('[role="toolbar"]'),
  ]);

  expect(outerEditor.contains(innerEditor)).toBe(true);

  /**
   * Get the position of an element relative to the top of the scrolling container.
   * @param {HTMLElement} element Element.
   * @returns {number} Position.
   */
  const getTop = (element) =>
    element.getBoundingClientRect().top - container.getBoundingClientRect().top;

  // Scroll to the middle of the nested editor
  container.scrollTop += getTop(innerEditor) + 200;

  await vi.waitFor(() => {
    expect(getTop(outerToolbar)).toBeCloseTo(0, 0);
    // The outer editor’s content used to be the scrolling container of the inner toolbar, which
    // then didn’t stick, and it would otherwise stick to the top, behind the outer toolbar
    expect(getTop(innerToolbar)).toBeCloseTo(outerToolbar.getBoundingClientRect().height, 0);
  });

  // The outer toolbar stays on top of the inner one once the nested editor is scrolled away
  expect(Number(getComputedStyle(innerToolbar).zIndex)).toBeLessThan(
    Number(getComputedStyle(outerToolbar).zIndex),
  );

  // Scroll past the nested editor
  container.scrollTop += innerEditor.getBoundingClientRect().height;

  await vi.waitFor(() => {
    expect(getTop(outerToolbar)).toBeCloseTo(0, 0);
    expect(innerToolbar.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      innerEditor.getBoundingClientRect().bottom,
    );
  });
});

it('hides the content scrolled under the rounded corners of the sticky toolbar', async () => {
  const { container } = await render(TextEditor, {
    value: Array.from({ length: 40 }, (_, index) => `Line ${index + 1}`).join('\n\n'),
    buttons: ['bold'],
  });

  container.style.height = '400px';
  container.style.overflow = 'auto';
  container.style.scrollBehavior = 'auto';
  container.style.backgroundColor = 'var(--sui-color-background)';
  // Make the side borders of the content stand out
  container.style.setProperty('--sui-textbox-border-color', 'rgb(255 0 0)');
  container.style.setProperty('--sui-textbox-border-radius', '8px');

  const toolbar = /** @type {HTMLElement} */ (container.querySelector('[role="toolbar"]'));

  /**
   * Get the colors drawn at the top corners of the toolbar, outside the curves.
   * @returns {Promise<number[][]>} RGBA values of the left and right corners.
   */
  const getCornerColors = async () => {
    const base64 = await page.screenshot({ element: toolbar, save: false });
    const image = new Image();

    image.src = `data:image/png;base64,${base64}`;
    await image.decode();

    const { naturalWidth: width, naturalHeight: height } = image;
    const canvas = new OffscreenCanvas(width, height);
    const context = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'));

    context.drawImage(image, 0, 0);

    return [1, width - 2].map((x) => [...context.getImageData(x, 1, 1, 1).data]);
  };

  await expect.element(page.getByText('Line 40')).toBeInTheDocument();

  const initialColors = await getCornerColors();

  container.scrollTop = 200;

  await vi.waitFor(() => {
    expect(toolbar.getBoundingClientRect().top).toBeCloseTo(
      container.getBoundingClientRect().top,
      0,
    );
  });

  expect(await getCornerColors()).toEqual(initialColors);
});

it('disables the outer toolbar while an editor component has focus', async () => {
  const screen = await render(TextEditor, {
    value: 'Outer\n\n[nested]\n\n[field]',
    buttons: ['bold'],
    components: [nested, field],
  });

  const [outerToolbar, innerToolbar] = screen.getByRole('toolbar', { name: 'Text Editor' }).all();
  const outerTextbox = screen.getByRole('textbox').first();

  await expect.element(screen.getByText('Inner 1', { exact: true })).toBeInTheDocument();
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');

  // In a nested editor, only its own toolbar applies
  await userEvent.click(screen.getByText('Inner 1', { exact: true }));
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
  await expect.element(innerToolbar).toHaveAttribute('aria-disabled', 'false');
  // The sticky toolbar keeps its background opaque, with only the buttons dimmed
  expect(getComputedStyle(outerToolbar.element()).filter).toBe('none');

  const [outerButton, innerButton] = [outerToolbar, innerToolbar].map(
    (toolbar) => /** @type {Element} */ (toolbar.element().querySelector('button')),
  );

  expect(getEffectiveOpacity(outerButton, outerToolbar.element())).toBeCloseTo(0.35);
  expect(getEffectiveOpacity(innerButton, outerToolbar.element())).toBe(1);

  // A tooltip tells why, for which the toolbar has to take the pointer
  await expect
    .element(outerToolbar)
    .toHaveAttribute(
      'title',
      'These buttons can’t be used while you’re editing a component in this editor',
    );
  expect(getComputedStyle(outerToolbar.element()).pointerEvents).toBe('auto');
  expect(getComputedStyle(outerButton).pointerEvents).toBe('none');
  await expect.element(innerToolbar).not.toHaveAttribute('title');

  // Including a menu opened from the nested editor’s toolbar
  await userEvent.click(innerToolbar.getByRole('button', { name: 'Show Text Style Options' }));
  await expect.element(screen.getByRole('menuitemcheckbox', { name: 'Heading 1' })).toBeVisible();
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
  await userEvent.keyboard('{Escape}');

  // In another field of a component
  await userEvent.click(screen.getByRole('textbox', { name: 'Field Input' }));
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');

  // Back in the outer editor itself
  await userEvent.click(outerTextbox.getByText('Outer', { exact: true }));
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');
  await expect.element(outerToolbar).not.toHaveAttribute('title');
  expect(getEffectiveOpacity(outerButton, outerToolbar.element())).toBe(1);

  // Out of the editor from a component
  await userEvent.click(screen.getByRole('textbox', { name: 'Field Input' }));
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
  /** @type {HTMLElement} */ (document.activeElement).blur();
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');
});

it('keeps the outer toolbar disabled when a press in a component moves the focus away', async () => {
  const screen = await render(TextEditor, {
    value: 'Outer\n\n[nested]',
    buttons: ['bold'],
    components: [nested],
  });

  const [outerToolbar, innerToolbar] = screen.getByRole('toolbar', { name: 'Text Editor' }).all();
  const outerRoot = /** @type {HTMLElement} */ (screen.getByRole('textbox').first().element());
  const boldButton = innerToolbar.getByRole('button', { name: 'Bold' }).element();

  /**
   * Press the Bold button of the nested editor the way Safari does: without focusing the button.
   */
  const press = () => {
    boldButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  };

  await userEvent.click(screen.getByText('Inner 1', { exact: true }));
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');

  // Safari moves the focus to the closest focusable ancestor, which is the outer editor
  press();
  outerRoot.focus();
  await sleep(50);
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');

  // Or to `<body>`
  press();
  outerRoot.blur();
  await sleep(50);
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');

  // Without a press, the focus moving to the outer editor does leave the component
  outerRoot.focus();
  await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');
});

it('enables the toolbar once the focus leaves the editor in a modal dialog', async () => {
  /** @type {ComponentProps<typeof TextEditor>} */
  const props = $state({ value: 'Outer\n\n[field]', buttons: ['bold'], components: [field] });
  const screen = await render(TextEditor, props);
  const dialog = document.createElement('dialog');
  const otherInput = document.createElement('input');
  const outerToolbar = screen.getByRole('toolbar', { name: 'Text Editor' });
  const fieldInput = screen.getByRole('textbox', { name: 'Field Input' });

  otherInput.setAttribute('aria-label', 'Other Input');
  document.body.append(dialog);
  dialog.append(screen.container, otherInput);
  dialog.showModal();

  try {
    // Another field of the dialog the editor is in
    await userEvent.click(fieldInput);
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('textbox', { name: 'Other Input' }));
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');

    // A component field losing focus as the component is removed, which only Chromium fires the
    // `focusout` event for
    await userEvent.click(fieldInput);
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
    props.value = 'Outer';
    await expect.element(fieldInput).not.toBeInTheDocument();
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');
  } finally {
    dialog.close();
    dialog.remove();
  }
});

it('treats a non-modal dialog around the editor or elsewhere as a box on the page', async () => {
  const screen = await render(TextEditor, {
    value: 'Outer\n\n[field]',
    buttons: ['bold'],
    components: [field],
  });

  const outerToolbar = screen.getByRole('toolbar', { name: 'Text Editor' });
  const fieldInput = screen.getByRole('textbox', { name: 'Field Input' });
  const otherInput = document.createElement('input');

  // Like two panes, each of which can be shown as a modal
  const [pane, otherPane] = [screen.container, otherInput].map((content) => {
    const dialog = document.createElement('dialog');

    dialog.setAttribute('open', '');
    dialog.setAttribute('role', 'group');
    dialog.style.position = 'static';
    dialog.append(content);
    document.body.append(dialog);

    return dialog;
  });

  otherInput.setAttribute('aria-label', 'Other Input');

  try {
    await userEvent.click(fieldInput);
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('textbox', { name: 'Other Input' }));
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'false');

    // A dialog of `<Modal>` counts even while it isn’t modal, like a popup being closed
    await userEvent.click(fieldInput);
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
    otherPane.classList.add('sui', 'modal');
    otherInput.focus();
    await sleep(50);
    await expect.element(outerToolbar).toHaveAttribute('aria-disabled', 'true');
  } finally {
    pane.remove();
    otherPane.remove();
  }
});

it('applies a keyboard shortcut in a nested editor only to that editor', async () => {
  const value = 'Outer\n\n[nested]';
  /** @type {ComponentProps<typeof TextEditor>} */
  const props = $state({ value, buttons: ['bold'], components: [nested] });
  const screen = await render(TextEditor, props);
  const innerLine = screen.getByText('Inner 1', { exact: true });

  await expect.element(innerLine).toBeInTheDocument();
  await userEvent.tripleClick(innerLine);
  await userEvent.keyboard('{ControlOrMeta>}b{/ControlOrMeta}');

  await vi.waitFor(() => {
    expect(innerLine.element().closest('strong')).not.toBeNull();
  });
  await sleep(200);
  expect(props.value).toBe(value);
});
