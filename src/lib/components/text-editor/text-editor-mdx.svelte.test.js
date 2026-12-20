import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import TextEditor from './text-editor.svelte';

/**
 * Render an editor with the given MDX.
 * @param {string} value MDX.
 * @returns {Promise<{ value: string }>} Props.
 */
const renderEditor = async (value) => {
  const props = $state({ format: /** @type {const} */ ('mdx'), value, ariaLabel: 'Body' });

  await render(TextEditor, props);

  return props;
};

describe('TextEditor MDX', () => {
  test('shows the syntax as source that can only be removed as a whole', async () => {
    const props = await renderEditor('Click <Icon name={a * b} /> now');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await expect
      .poll(() => textbox.element().querySelector('.syntax-node')?.textContent)
      .toBe('<Icon name={a * b} />');

    // Put the caret at the end, go back to the end of the source, and remove it
    await textbox.click();
    await userEvent.keyboard('{End}!{ArrowLeft>5/}{Backspace}');

    await expect.poll(() => props.value).toBe('Click  now!');
  });

  test('keeps the source untouched while the text around it is edited', async () => {
    const props = await renderEditor('a\n\n<Foo\n  b={[1, 2 * 3 * 4]}\n/>');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await expect.poll(() => textbox.element().querySelector('.syntax-node')).not.toBeNull();
    await userEvent.click(/** @type {Element} */ (textbox.element().querySelector('p')));
    await userEvent.keyboard('{End} < {{b}');

    await expect.poll(() => props.value).toBe('a < \\{b\\}\n\n<Foo\n  b={[1, 2 * 3 * 4]}\n/>');
  });

  test('falls back to the plain text mode if the syntax can’t be read', async () => {
    const props = await renderEditor('a {b');

    await expect.element(page.getByRole('alert')).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Body' })).toHaveValue('a {b');
    expect(props.value).toBe('a {b');
  });
});
