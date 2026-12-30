import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import TextEditor from './text-editor.svelte';

/**
 * Render an editor for Markdown with math.
 * @param {string} value Markdown.
 * @returns {Promise<{ value: string }>} Props.
 */
const renderEditor = async (value) => {
  const props = $state({ math: true, value, ariaLabel: 'Body' });

  await render(TextEditor, props);

  return props;
};

/**
 * Get the text of the locked math in the editor.
 * @returns {(string | null)[]} Sources.
 */
const getSources = () =>
  [...page.getByRole('textbox', { name: 'Body' }).element().querySelectorAll('.syntax-node')].map(
    (element) => element.textContent,
  );

describe('TextEditor math', () => {
  test('shows math as source that can only be removed as a whole', async () => {
    const props = await renderEditor('Let $a_1 * b_2$ be');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await expect.poll(getSources).toEqual(['$a_1 * b_2$']);

    await textbox.click();
    await userEvent.keyboard('{End}!{ArrowLeft>4/}{Backspace}');

    await expect.poll(() => props.value).toBe('Let  be!');
  });

  test('locks math as it’s typed', async () => {
    const props = await renderEditor('a');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await textbox.click();
    await userEvent.keyboard('{End} $x_1$ and $$y$$ end');

    await expect.poll(() => props.value).toBe('a $x_1$ and $$y$$ end');
    expect(getSources()).toEqual(['$x_1$', '$$y$$']);
  });

  test('leaves typed amounts of money as text', async () => {
    const props = await renderEditor('a');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await textbox.click();
    await userEvent.keyboard('{End} $5 and $10, or $ 20 $ here');

    await expect.poll(() => props.value).toBe('a $5 and $10, or $ 20 $ here');
    expect(getSources()).toEqual([]);
  });

  test('unlocks a price range once its second amount is typed', async () => {
    const props = await renderEditor('a');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await textbox.click();
    await userEvent.keyboard('{End} $10-$20 each');

    await expect.poll(() => props.value).toBe('a $10-$20 each');
    expect(getSources()).toEqual([]);
  });

  test('leaves it to another syntax to read its own `$` tags', async () => {
    const props = $state({
      math: true,
      value: 'a',
      heldValue: undefined,
      ariaLabel: 'Body',
      syntax: {
        name: 'dollar',
        startCharacters: '$',
        /**
         * Read a `${…}` tag.
         * @param {string} text Text.
         * @param {number} start Index.
         * @returns {{ type: 'expression', start: number, end: number } | null} Token.
         */
        readToken: (/** @type {string} */ text, /** @type {number} */ start) => {
          const match = /^\$\{\w+\}/.exec(text.slice(start));

          return match
            ? { type: /** @type {const} */ ('expression'), start, end: start + match[0].length }
            : null;
        },
      },
    });

    const screen = await render(TextEditor, props);

    await page.getByRole('textbox', { name: 'Body' }).click();
    // eslint-disable-next-line no-template-curly-in-string -- the typed text
    await userEvent.keyboard('{End} ${{a}-$ b');

    // The syntax has no way to escape the tag, so it’s for the user to decide
    // eslint-disable-next-line no-template-curly-in-string -- the typed text
    await expect.poll(() => props.heldValue).toBe('a ${a}-$ b');
    expect(props.value).toBe('a');
    // eslint-disable-next-line no-template-curly-in-string -- the typed text
    expect(screen.container.querySelector('textarea')?.value).toBe('a ${a}-$ b');
    expect(getSources()).toEqual([]);
  });

  test.each(['$f^*(x) + g^*$', '$a*b*c$', '$L[f](s)$', '$a~~b~~c$', '$2^*(x) + y^*$'])(
    'keeps the formatting shortcuts out of %s',
    async (math) => {
      const props = await renderEditor('a');

      await page.getByRole('textbox', { name: 'Body' }).click();
      // A `[` is doubled, as it otherwise starts the name of a key
      await userEvent.keyboard(`{End} ${math.replace('[', '[[')}`);

      await expect.poll(() => props.value).toBe(`a ${math}`);
      expect(getSources()).toEqual([math]);
    },
  );

  test.each(['$5 and **more**', 'US$) and **more**', '`$PATH` and **more**'])(
    'still runs the formatting shortcuts after %s',
    async (text) => {
      const props = await renderEditor('a');

      await page.getByRole('textbox', { name: 'Body' }).click();
      await userEvent.keyboard(`{End} ${text}`);

      await expect.poll(() => props.value).toBe(`a ${text}`);
      expect(
        page.getByRole('textbox', { name: 'Body' }).element().querySelector('strong')?.textContent,
      ).toBe('more');
    },
  );

  test('doesn’t lock math typed right before a digit', async () => {
    const props = await renderEditor('a 2');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await textbox.click();
    await userEvent.keyboard('{End}{ArrowLeft}$x$');

    await expect.poll(() => props.value).toBe('a $x$2');
    expect(getSources()).toEqual([]);
  });

  test('doesn’t lock math typed after an escaped dollar sign', async () => {
    const props = await renderEditor('a \\$');
    const textbox = page.getByRole('textbox', { name: 'Body' });

    await textbox.click();
    await userEvent.keyboard('{End}x$');

    await expect.poll(() => props.value).toBe('a \\$x$');
    expect(getSources()).toEqual([]);
  });
});
