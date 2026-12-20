import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import TextEditor from './text-editor.svelte';

/**
 * Render an editor for Markdown with math and a dialog for equations.
 * @param {string} value Markdown.
 * @param {(string | undefined)[]} [results] What the dialog returns, one item per call.
 * @param {Record<string, any>} [options] Other props.
 * @returns {Promise<{ props: any, editMath: any, screen: any }>} Props and dialog function.
 */
const renderEditor = async (value, results = [], options = {}) => {
  const editMath = vi.fn(async () => results.shift());
  const props = $state({ math: true, value, editMath, ariaLabel: 'Body', ...options });
  const screen = await render(TextEditor, props);

  return { props, editMath, screen };
};

/**
 * Get the editor.
 * @returns {import('vitest/browser').Locator} Locator.
 */
const textbox = () => page.getByRole('textbox', { name: 'Body' });
/**
 * Get the toolbar button.
 * @returns {import('vitest/browser').Locator} Locator.
 */
const button = () => page.getByRole('button', { name: 'Insert Equation' });

/**
 * Get the equations in the editor.
 * @returns {HTMLElement[]} Elements.
 */
const getEquations = () =>
  /** @type {HTMLElement[]} */ ([...textbox().element().querySelectorAll('.syntax-node')]);

/**
 * Get the sources of the equations in the editor.
 * @returns {(string | null)[]} Sources.
 */
const getSources = () => getEquations().map((element) => element.textContent);

describe('TextEditor math dialog', () => {
  test('has no button without the dialog or without math', async () => {
    await renderEditor('a', [], { editMath: undefined });
    await expect.element(textbox()).toBeVisible();
    expect(button().query()).toBeNull();
  });

  test('inserts an equation at the caret', async () => {
    const { props, editMath } = await renderEditor('Let be', ['$x^2$', '$y$']);

    await textbox().click();
    await userEvent.keyboard('{End}{ArrowLeft>2/}');
    await button().click();

    await expect.poll(() => props.value).toBe('Let $x^2$be');
    expect(editMath).toHaveBeenLastCalledWith({ source: '', selectedText: '' });

    // Right after an equation, another one is inserted
    await button().click();
    await expect.poll(() => props.value).toBe('Let $x^2$$y$be');
    expect(editMath).toHaveBeenLastCalledWith({ source: '', selectedText: '' });
  });

  test('replaces the selected text', async () => {
    const { props, editMath } = await renderEditor('abc', ['$abc$']);

    await textbox().click();
    await userEvent.keyboard('{End}{Shift>}{Home}{/Shift}');
    await button().click();

    await expect.poll(() => props.value).toBe('$abc$');
    expect(editMath).toHaveBeenLastCalledWith({ source: '', selectedText: 'abc' });
  });

  test('changes, keeps and removes a clicked equation', async () => {
    const { props, editMath } = await renderEditor('Let **$a$** be', ['$b$', undefined, '']);

    await expect.poll(getSources).toEqual(['$a$']);
    await userEvent.click(getEquations()[0]);
    await expect.poll(() => props.value).toBe('Let **$b$** be');
    expect(editMath).toHaveBeenLastCalledWith({ source: '$a$', selectedText: '' });

    await userEvent.click(getEquations()[0]);
    await expect.poll(() => editMath.mock.calls.length).toBe(2);
    expect(props.value).toBe('Let **$b$** be');

    await userEvent.click(getEquations()[0]);
    await expect.poll(() => props.value).toBe('Let  be');
  });

  test('changes the equation the caret is in with the button', async () => {
    const { props, editMath } = await renderEditor('a $xyz$', ['$w$']);

    await expect.poll(getSources).toEqual(['$xyz$']);
    await textbox().click();
    await userEvent.keyboard('{End}{ArrowLeft>2/}');
    await button().click();

    await expect.poll(() => props.value).toBe('a $w$');
    expect(editMath).toHaveBeenLastCalledWith({ source: '$xyz$', selectedText: '' });
  });

  test('inserts nothing once canceled or left empty', async () => {
    const { props, editMath } = await renderEditor('a', [undefined, '']);

    await textbox().click();
    await userEvent.keyboard('{End}');
    await button().click();
    await expect.poll(() => editMath.mock.calls.length).toBe(1);
    await button().click();
    await expect.poll(() => editMath.mock.calls.length).toBe(2);
    await userEvent.keyboard('b');
    await expect.poll(() => props.value).toBe('ab');
  });

  test('inserts a block equation on lines of its own', async () => {
    const { props } = await renderEditor('ab', ['$$\nx\n$$']);

    await textbox().click();
    await userEvent.keyboard('{End}{ArrowLeft}');
    await button().click();

    await expect.poll(() => props.value).toBe('a\n$$\nx\n$$\nb');
  });

  test.each([false, true])(
    'gives lines of its own to an equation made a block (plain text: %s)',
    async (isRaw) => {
      const { props } = await renderEditor('Let $x$ be', ['$$\nx\n$$'], {
        modes: isRaw ? ['plain-text'] : ['rich-text'],
      });

      if (isRaw) {
        const textArea = /** @type {HTMLTextAreaElement} */ (textbox().element());

        textArea.focus();
        textArea.setSelectionRange(5, 5);
        await button().click();
      } else {
        await expect.poll(getSources).toEqual(['$x$']);
        await userEvent.click(getEquations()[0]);
      }

      // Text is left on neither side of the block
      await expect.poll(() => props.value).toMatch(/^Let ?\\?\n+\$\$\nx\n\$\$\\?\n+ ?be\n?$/);
    },
  );

  test('takes the bold off an equation made a block', async () => {
    const { props } = await renderEditor('Let **$x$** be', ['$$\nx\n$$']);

    await expect.poll(getSources).toEqual(['$x$']);
    await userEvent.click(getEquations()[0]);

    await expect.poll(() => props.value).toContain('$$\nx\n$$');
    expect(props.value).not.toContain('**');
  });

  test.each([
    ['rich-text', 'ab $$ x $$ c'],
    ['plain-text', 'ab$$ x $$c'],
  ])('writes a block equation on one line in a single-line editor (%s)', async (mode, expected) => {
    const { props } = await renderEditor('abc', ['$$\nx\n$$'], {
      multiline: false,
      modes: [mode],
    });

    await textbox().click();
    await userEvent.keyboard('{End}{ArrowLeft}');
    await button().click();

    await expect
      .poll(() => props.value.replace(/ ?(\$\$ x \$\$) ?/, '$1'))
      .toBe(expected.replace(/ ?(\$\$ x \$\$) ?/, '$1'));
  });

  test.each([
    ['> ab', '> a\n> $$\n> x\n> $$\n> b'],
    ['- ab', '- a\n  $$\n  x\n  $$\n  b'],
  ])('keeps a block equation within %s in the plain text mode', async (value, expected) => {
    const { props } = await renderEditor(value, ['$$\nx\n$$'], { modes: ['plain-text'] });
    const textArea = /** @type {HTMLTextAreaElement} */ (textbox().element());

    textArea.focus();
    textArea.setSelectionRange(3, 3);
    await button().click();

    await expect.poll(() => props.value).toBe(expected);
  });

  test('leaves content that was replaced while the dialog was open', async () => {
    /**
     * Close the dialog.
     * @type {(value: string) => void}
     */
    let close = () => {};

    const editMath = vi.fn(
      () =>
        new Promise((resolve) => {
          close = resolve;
        }),
    );

    const { props } = await renderEditor('abc', [], { editMath, modes: ['plain-text'] });

    await button().click();
    await expect.poll(() => editMath.mock.calls.length).toBe(1);
    props.value = 'other';
    await expect.poll(() => /** @type {any} */ (textbox().element()).value).toBe('other');
    close('$x$');
    await expect.element(textbox()).toHaveFocus();

    expect(props.value).toBe('other');
  });

  test('keeps an equation in a table cell on one line', async () => {
    const { props, editMath } = await renderEditor('| a |\n| --- |\n| b |', ['$$\n|x|\n$$']);

    await userEvent.click(
      /** @type {Element} */ (textbox().element().querySelector('tr + tr > *')),
    );
    await userEvent.keyboard('{End}c');
    await expect.poll(() => textbox().element().textContent).toContain('bc');
    // The toolbar learns that the caret is in a table a moment after typing, which moves the button
    await expect
      .poll(() => document.querySelector('[role="toolbar"]')?.textContent)
      .not.toContain('format_paragraph');
    await button().click();
    await expect.poll(() => editMath.mock.calls.length).toBe(1);

    await expect.poll(() => props.value).toContain('| bc$$ \\|x\\| $$ |');
  });

  test.each([
    ['> $$\n> x\n> $$', '> $$\n> y\n> $$'],
    ['- a\n\n  $$\n  x\n  $$', '- a\n\n  $$\n  y\n  $$'],
    ['$$\nx\n$$', '$$\ny\n$$'],
  ])('changes the multiline equation in %j', async (value, expected) => {
    const { props } = await renderEditor(value, ['$$\ny\n$$']);

    await expect.poll(() => getEquations().length).toBe(1);
    await userEvent.click(getEquations()[0]);
    await expect.poll(() => props.value).toBe(expected);
  });

  test('does nothing on a click when read-only', async () => {
    const { editMath } = await renderEditor('$a$', [], { readonly: true });

    await expect.poll(getSources).toEqual(['$a$']);
    await userEvent.click(getEquations()[0], { force: true });
    expect(editMath).not.toHaveBeenCalled();
  });

  test('edits the source in the plain text mode', async () => {
    const { props, editMath } = await renderEditor('a $x$ b', ['$y$', '$z$', undefined]);

    await page.getByRole('button', { name: 'Edit in Markdown' }).click();

    const textArea = /** @type {HTMLTextAreaElement} */ (textbox().element());

    textArea.focus();
    textArea.setSelectionRange(3, 3);
    await button().click();
    await expect.poll(() => props.value).toBe('a $y$ b');
    expect(editMath).toHaveBeenLastCalledWith({ source: '$x$', selectedText: '' });

    textArea.setSelectionRange(0, 1);
    await button().click();
    await expect.poll(() => props.value).toBe('$z$ $y$ b');
    expect(editMath).toHaveBeenLastCalledWith({ source: '', selectedText: 'a' });

    await button().click();
    await expect.poll(() => editMath.mock.calls.length).toBe(3);
    expect(props.value).toBe('$z$ $y$ b');
  });

  test('writes a block equation on one line in a heading', async () => {
    const { props } = await renderEditor('# Title', ['$$\nx\n$$', '$$\ny\n$$']);

    await textbox().click();
    await userEvent.keyboard('{End}');
    await button().click();
    await expect.poll(() => props.value).toBe('# Title$$ x $$');

    await userEvent.click(getEquations()[0]);
    await expect.poll(() => props.value).toBe('# Title$$ y $$');
  });

  test.each([
    ['> $$\n> x\n> $$', '$$\nx\n$$', '$$\ny\nz\n$$', '> $$\n> y\n> z\n> $$'],
    ['- $$\n  x\n  $$', '$$\nx\n$$', '$$\ny\n$$', '- $$\n  y\n  $$'],
    ['| $\\|x\\|$ |\n| --- |', '$|x|$', '$$\n|y|\n$$', '| $$ \\|y\\| $$ |\n| --- |'],
    ['## $x$', '$x$', '$$\ny\n$$', '## $$ y $$'],
  ])('keeps the Markdown around %j in the plain text mode', async (value, source, next, result) => {
    const { props, editMath } = await renderEditor(value, [next]);

    await page.getByRole('button', { name: 'Edit in Markdown' }).click();

    const textArea = /** @type {HTMLTextAreaElement} */ (textbox().element());
    const caret = value.indexOf('x');

    textArea.focus();
    textArea.setSelectionRange(caret, caret);
    await button().click();

    await expect.poll(() => props.value).toBe(result);
    expect(editMath).toHaveBeenLastCalledWith({ source, selectedText: '' });
  });

  test.each([
    ['> a', '> a\n> $$\n> y\n> $$'],
    ['# a', '# a$$ y $$'],
    ['a', 'a\n\n$$\ny\n$$'],
  ])('inserts a block equation after %j in the plain text mode', async (value, result) => {
    const { props } = await renderEditor(value, ['$$\ny\n$$']);

    await page.getByRole('button', { name: 'Edit in Markdown' }).click();

    const textArea = /** @type {HTMLTextAreaElement} */ (textbox().element());

    textArea.focus();
    textArea.setSelectionRange(value.length, value.length);
    await button().click();

    await expect.poll(() => props.value.trimEnd()).toBe(result);
  });

  test('opens one dialog at a time', async () => {
    /**
     * Close the dialog.
     * @type {(value?: string) => void}
     */
    let close = () => {};

    const editMath = vi.fn(
      () =>
        new Promise((resolve) => {
          close = resolve;
        }),
    );

    await renderEditor('a', [], { editMath });
    await textbox().click();
    await button().click();
    await button().click();

    expect(editMath).toHaveBeenCalledTimes(1);
    close();
  });

  test('takes the button into a toolbar menu', async () => {
    const { props } = await renderEditor('a', ['$x$'], {
      menus: [{ label: 'More', items: ['math'] }],
    });

    expect(button().query()).toBeNull();
    await textbox().click();
    await userEvent.keyboard('{End}');
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Insert Equation' }).click();

    await expect.poll(() => props.value).toBe('a$x$');
  });
});
