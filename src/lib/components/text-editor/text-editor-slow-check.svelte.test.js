import { sleep } from '@sveltia/utils/misc';
import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import TextEditor from './text-editor.svelte';

const loading = vi.hoisted(() => Promise.withResolvers());

vi.mock('./conversion/active-content/parsers.js', async (importOriginal) => {
  await loading.promise;

  return importOriginal();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Render an editor, and type in it while the parsers are loading.
 * @param {string} text Text to type.
 * @returns {Promise<{ props: Record<string, any>, screen: any, root: HTMLElement }>} Props, screen
 * and text box.
 */
const typeEarly = async (text) => {
  /** @type {Record<string, any>} */
  const props = $state({
    value: 'a [b](https://c.com)',
    heldValue: undefined,
    pending: false,
    modes: ['rich-text', 'plain-text'],
  });

  const screen = await render(TextEditor, props);

  const root = await vi.waitFor(() => {
    const found = screen.container.querySelector('.lexical-root');

    expect(found?.textContent).toBe('a b');

    return /** @type {HTMLElement} */ (found);
  });

  await userEvent.click(root);
  await userEvent.keyboard(`{End}${text}`);

  return { props, screen, root };
};

// The parsers are only there at the end of the last test
it('waits for the parsers once the focus has left the editor', async () => {
  const { props, root, screen } = await typeEarly(' d');

  root.blur();
  await sleep(500);
  expect(props).toMatchObject({
    value: 'a [b](https://c.com)',
    heldValue: undefined,
    pending: true,
  });

  // The source has what was just typed, and can be changed further
  await userEvent.click(screen.getByRole('button', { name: 'Edit in Markdown' }));

  const textArea = /** @type {HTMLTextAreaElement} */ (screen.container.querySelector('textarea'));

  await vi.waitFor(() => {
    expect(textArea.value).toBe('a [b](https://c.com) d');
  });
  await userEvent.fill(textArea, 'a [b](https://c.com) d e');
  expect(props).toMatchObject({
    value: 'a [b](https://c.com)',
    heldValue: undefined,
    pending: true,
  });
});

it('holds back what couldn’t be checked before the editor is removed', async () => {
  const { props, screen } = await typeEarly(' d');

  await screen.unmount();
  await vi.waitFor(() => {
    expect(props.heldValue).toBe('a [b](https://c.com) d');
  });
  expect(props.value).toBe('a [b](https://c.com)');
  expect(props.pending).toBe(false);
});

it('keeps what’s typed before the changes can be checked', async () => {
  const props = $state({ value: 'a', pending: false });
  const screen = await render(TextEditor, props);

  const root = await vi.waitFor(() => {
    const found = screen.container.querySelector('[contenteditable="true"]');

    // The value is there right away
    expect(found?.textContent).toBe('a');

    return /** @type {HTMLElement} */ (found);
  });

  await userEvent.click(root);
  await userEvent.keyboard('{End}bc <');
  await vi.waitFor(() => {
    expect(root.textContent).toBe('abc <');
    expect(props.pending).toBe(true);
  });
  expect(props.value).toBe('a');

  loading.resolve(undefined);
  await vi.waitFor(() => {
    expect(props.value).toBe('abc <');
    expect(props.pending).toBe(false);
  });
  expect(root.textContent).toBe('abc <');
});
