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

it('goes on with the source if the changes can’t be checked', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});

  vi.spyOn(console, 'warn').mockImplementation(() => {});

  const props = $state({ value: 'a', heldValue: undefined, pending: false });
  const screen = await render(TextEditor, props);

  const root = await vi.waitFor(() => {
    const found = screen.container.querySelector('[contenteditable="true"]');

    expect(found?.textContent).toBe('a');

    return /** @type {HTMLElement} */ (found);
  });

  await userEvent.click(root);
  await userEvent.keyboard('{End}b <');
  loading.reject(new Error('Failed to load'));

  await vi.waitFor(() => {
    const textArea = screen.container.querySelector('textarea');

    expect(textArea?.checkVisibility()).toBe(true);
    // Nothing that was typed is lost
    expect(textArea?.value).toBe('ab <');
    expect(props.pending).toBe(false);
  });
  expect(error).toHaveBeenCalled();
});
