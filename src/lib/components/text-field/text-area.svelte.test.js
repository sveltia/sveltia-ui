import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import SpreadPropsFixture from '../../test-utils/spread-props-fixture.test.svelte';
import TextArea from './text-area.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

describe('TextArea', () => {
  it('renders a text area with the given attributes', async () => {
    const screen = await render(TextArea, {
      'aria-label': 'Notes',
      class: 'custom',
      name: 'notes',
      dir: 'auto',
      flex: true,
      'data-x': '1',
    });

    const textarea = screen.getByRole('textbox', { name: 'Notes' });
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));

    expect(textarea.element().tagName).toBe('TEXTAREA');
    await expect.element(textarea).toHaveAttribute('name', 'notes');
    await expect.element(textarea).toHaveAttribute('dir', 'auto');
    await expect.element(textarea).toHaveAttribute('data-x', '1');
    await expect.element(textarea).toHaveAttribute('aria-hidden', 'false');
    await expect.element(textarea).toHaveAttribute('aria-disabled', 'false');
    await expect.element(textarea).toHaveAttribute('aria-readonly', 'false');
    await expect.element(textarea).toHaveAttribute('aria-required', 'false');
    await expect.element(textarea).toHaveAttribute('aria-invalid', 'false');
    expect(wrapper.classList.contains('custom')).toBe(true);
    expect(wrapper.classList.contains('flex')).toBe(true);
    expect(wrapper.querySelector('.clone')).toBeNull();
  });

  it('reflects the state props', async () => {
    const screen = await render(TextArea, {
      hidden: true,
      disabled: true,
      readonly: true,
      required: true,
      invalid: true,
    });

    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));
    const textarea = /** @type {HTMLTextAreaElement} */ (wrapper.querySelector('textarea'));

    expect(wrapper.hidden).toBe(true);
    expect(wrapper.classList.contains('disabled')).toBe(true);
    expect(wrapper.classList.contains('readonly')).toBe(true);
    expect(textarea.disabled).toBe(true);
    expect(textarea.readOnly).toBe(true);
    expect(textarea.getAttribute('aria-hidden')).toBe('true');
    expect(textarea.getAttribute('aria-disabled')).toBe('true');
    expect(textarea.getAttribute('aria-readonly')).toBe('true');
    expect(textarea.getAttribute('aria-required')).toBe('true');
    expect(textarea.getAttribute('aria-invalid')).toBe('true');
  });

  it('binds the value and element', async () => {
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({ value: 'Hi', element: undefined });
    const screen = await render(TextArea, props);
    const textarea = screen.getByRole('textbox');

    await expect.element(textarea).toHaveValue('Hi');
    expect(props.element).toBe(textarea.element());
    await textarea.fill('Hello\nWorld');
    expect(props.value).toBe('Hello\nWorld');
    props.value = 'Reset';
    await expect.element(textarea).toHaveValue('Reset');
  });

  it('mirrors the value in a clone for auto-resizing', async () => {
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({ value: 'One', autoResize: true, dir: 'rtl' });
    const screen = await render(TextArea, props);
    const clone = /** @type {HTMLElement} */ (screen.container.querySelector('.clone'));

    expect(screen.container.querySelector('textarea')?.classList.contains('auto-resize')).toBe(
      true,
    );
    expect(clone.getAttribute('aria-hidden')).toBe('true');
    expect(clone.getAttribute('dir')).toBe('rtl');
    // A trailing line break keeps the clone as tall as the text area
    expect(clone.textContent).toBe('One\n');
    props.value = 'One\nTwo';
    await vi.waitFor(() => {
      expect(clone.textContent).toBe('One\nTwo\n');
    });
  });

  it('fits a placeholder while the value is empty when auto-resized', async () => {
    const placeholder = Array.from({ length: 12 }, (_, index) => `Line ${index + 1}`).join('\n');
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({ value: '', autoResize: true, placeholder });
    const screen = await render(TextArea, props);

    const textarea = /** @type {HTMLTextAreaElement} */ (
      screen.container.querySelector('textarea')
    );

    const clone = /** @type {HTMLElement} */ (screen.container.querySelector('.clone'));

    expect(clone.textContent).toBe(`${placeholder}\n`);

    const height = textarea.clientHeight;

    // The text area is as tall as it is with the same text as its value, rather than the minimum
    // height of a few lines
    props.value = placeholder;
    await vi.waitFor(() => {
      expect(textarea.clientHeight).toBe(height);
    });

    // The value takes over once there is one
    props.value = 'One';
    await vi.waitFor(() => {
      expect(clone.textContent).toBe('One\n');
      expect(textarea.clientHeight).toBeLessThan(height);
    });
  });

  /**
   * Tokenize the value by painting each `#` heading line, and emboldening `**` runs.
   * @param {string} value Value.
   * @returns {import('#lib/typedefs.js').HighlightedToken[][]} Tokens.
   */
  const highlight = (value) =>
    value
      .split('\n')
      .map((line) =>
        line.startsWith('#')
          ? [{ content: line, color: 'rgb(0, 0, 255)' }]
          : [{ content: line, bold: line.includes('**'), underline: true, strikethrough: true }],
      );

  it('measures an empty highlighted text area by its placeholder when auto-resized', async () => {
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({
      value: '',
      autoResize: true,
      placeholder: 'A\nB',
      highlight,
    });

    const screen = await render(TextArea, props);
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));

    // There’s nothing to highlight, so the plain clone holds the placeholder
    expect(wrapper.classList.contains('highlighted')).toBe(false);
    expect(screen.container.querySelector('.clone')?.textContent).toBe('A\nB\n');

    props.value = 'C';
    await vi.waitFor(() => {
      expect(wrapper.classList.contains('highlighted')).toBe(true);
    });
  });

  it('paints the highlighted value behind the transparent text', async () => {
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({ value: '# Title\nSome **bold**', autoResize: true, highlight });
    const screen = await render(TextArea, props);
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));
    const textarea = /** @type {HTMLTextAreaElement} */ (wrapper.querySelector('textarea'));
    const clone = /** @type {HTMLElement} */ (wrapper.querySelector('.clone'));

    expect(wrapper.classList.contains('highlighted')).toBe(true);
    expect(clone.classList.contains('auto-resize')).toBe(true);
    expect(clone.textContent).toBe('# Title\nSome **bold**\n');
    expect(getComputedStyle(clone).visibility).toBe('visible');
    expect(getComputedStyle(textarea).color).toBe('rgba(0, 0, 0, 0)');

    // The one in between is the line break
    const [heading, , body] = clone.querySelectorAll('span');

    expect(heading.style.color).toBe('rgb(0, 0, 255)');
    expect(body.classList.contains('bold')).toBe(true);
    expect(getComputedStyle(body).textDecorationLine).toBe('underline line-through');

    await screen.getByRole('textbox').click();
    await userEvent.keyboard('{Control>}{End}{/Control}!');
    await vi.waitFor(() => {
      expect(clone.textContent).toBe('# Title\nSome **bold**!\n');
    });
  });

  it('shows the text as is when the tokens are unavailable or out of date', async () => {
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({
      value: 'One',
      autoResize: true,
      /**
       * Return tokens for another value.
       * @returns {import('#lib/typedefs.js').HighlightedToken[][]} Tokens.
       */
      highlight: () => [[{ content: 'Stale', color: 'red' }]],
    });

    const screen = await render(TextArea, props);
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));

    expect(wrapper.classList.contains('highlighted')).toBe(false);
    expect(wrapper.querySelector('.clone')?.textContent).toBe('One\n');
    /**
     * Return no tokens, as if the grammar is still loading.
     * @returns {undefined} Nothing.
     */
    props.highlight = () => undefined;
    await vi.waitFor(() => {
      expect(wrapper.querySelector('.clone span')).toBeNull();
    });
    expect(wrapper.classList.contains('highlighted')).toBe(false);
  });

  it('scrolls the highlighted text along with a text area that is not auto-resized', async () => {
    const value = Array.from({ length: 50 }, (_, index) => `# Line ${index}`).join('\n');
    const screen = await render(TextArea, { value, highlight });
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));
    const textarea = /** @type {HTMLTextAreaElement} */ (wrapper.querySelector('textarea'));
    const clone = /** @type {HTMLElement} */ (wrapper.querySelector('.clone'));

    expect(clone.classList.contains('auto-resize')).toBe(false);
    expect(getComputedStyle(clone).position).toBe('absolute');
    textarea.scrollTop = 100;
    await vi.waitFor(() => {
      expect(clone.scrollTop).toBe(100);
    });
  });

  it('still scrolls the highlighted text after the props spread onto it have changed', async () => {
    const value = Array.from({ length: 50 }, (_, index) => `# Line ${index}`).join('\n');
    const fixture = $state({ component: TextArea, attrs: { highlight, placeholder: 'A' }, value });
    const screen = await render(SpreadPropsFixture, fixture);
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));
    const textarea = /** @type {HTMLTextAreaElement} */ (wrapper.querySelector('textarea'));
    const clone = /** @type {HTMLElement} */ (wrapper.querySelector('.clone'));

    // The scroll position is synced from the `<textarea>` element, which a new spread must not take
    // away
    fixture.attrs = { ...fixture.attrs, placeholder: 'B' };
    await vi.waitFor(() => {
      expect(textarea.placeholder).toBe('B');
    });
    textarea.scrollTop = 100;
    await vi.waitFor(() => {
      expect(clone.scrollTop).toBe(100);
    });
  });

  it('scrolls the highlighted text along with an auto-resized text area with a capped height', async () => {
    const value = Array.from({ length: 50 }, (_, index) => `# Line ${index}`).join('\n');
    const screen = await render(TextArea, { value, highlight, autoResize: true });
    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.text-area'));
    const textarea = /** @type {HTMLTextAreaElement} */ (wrapper.querySelector('textarea'));

    // The plain clone is replaced with the highlighted one
    await vi.waitFor(() => {
      expect(wrapper.querySelector('.clone span')).not.toBeNull();
    });

    const clone = /** @type {HTMLElement} */ (wrapper.querySelector('.clone'));

    // Cap both, like a compact text editor does, and scroll instantly
    Object.assign(textarea.style, { maxHeight: '100px', overflow: 'auto', scrollBehavior: 'auto' });
    Object.assign(clone.style, { maxHeight: '100px', scrollBehavior: 'auto' });
    expect(clone.classList.contains('auto-resize')).toBe(true);
    textarea.scrollTop = 100;
    await vi.waitFor(() => {
      expect(clone.scrollTop).toBe(100);
    });
  });

  it('suggests emojis while typing a shortcode', async () => {
    /** @type {ComponentProps<typeof TextArea>} */
    const props = $state({ value: '', useEmojiAutocomplete: true });
    const screen = await render(TextArea, props);

    await screen.getByRole('textbox').click();
    await userEvent.keyboard(':tada');
    await expect.element(screen.getByRole('listbox', { name: 'Emoji Suggestions' })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => {
      expect(props.value).toMatch(/^🎉 $/u);
    });
  });

  it('does not suggest emojis while disabled', async () => {
    const screen = await render(TextArea, { disabled: true, useEmojiAutocomplete: true });

    expect(screen.container.querySelectorAll('*').length).toBe(2);
  });

  it('shows the label above the field', async () => {
    const screen = await render(TextArea, { 'aria-label': 'Notes', showLabelAbove: true });
    const label = screen.getByText('Notes', { exact: true });
    const textarea = screen.getByRole('textbox', { name: 'Notes' });

    expect(label.element().tagName).toBe('LABEL');
    expect(label.element().getAttribute('for')).toBe(textarea.element().id);
    expect(label.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      textarea.element().getBoundingClientRect().top,
    );
    await label.click();
    await expect.element(textarea).toHaveFocus();
  });

  it('keeps the highlighting clone on the field below the label', async () => {
    const screen = await render(TextArea, {
      'aria-label': 'Notes',
      showLabelAbove: true,
      autoResize: true,
      id: 'notes',
    });

    const textarea = screen.getByRole('textbox').element();
    const clone = /** @type {HTMLElement} */ (screen.container.querySelector('.clone'));

    expect(textarea.id).toBe('notes');
    expect(clone.getBoundingClientRect().top).toBeCloseTo(textarea.getBoundingClientRect().top, 0);
  });

  it('shows no label above without the option', async () => {
    const screen = await render(TextArea, { 'aria-label': 'Notes' });

    expect(screen.container.querySelector('label')).toBeNull();
  });
});
