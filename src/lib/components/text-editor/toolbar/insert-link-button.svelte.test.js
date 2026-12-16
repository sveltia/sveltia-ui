import { $getRoot as getRoot, $setSelection as setSelection } from 'lexical';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import EditorFixture from '../editor-fixture.test.svelte';
import InsertLinkButton from './insert-link-button.svelte';
import { getDialog, waitForOpen } from '../../../test-utils/dialog.js';
import { getEditorStore } from '../../../test-utils/editor.js';

/**
 * @import { ComponentProps } from 'svelte';
 * @import { Locator } from 'vitest/browser';
 * @import { LinkSuggestion, TextEditorStore } from '#lib/typedefs.js';
 */

/**
 * Render the button with the given content in the editor.
 * @param {string} [value] Markdown or HTML.
 * @param {object} [options] Options.
 * @param {'markdown' | 'html'} [options.format] Value format.
 * @param {(query: string) => LinkSuggestion[]} [options.getLinkSuggestions] Function to get the
 * link suggestions.
 * @returns {Promise<{ screen: Awaited<ReturnType<typeof render<typeof EditorFixture>>>,
 * store: TextEditorStore, root: HTMLElement }>} Rendered fixture, the store and the editor root.
 */
const renderButton = async (value = '', { format = 'markdown', getLinkSuggestions } = {}) => {
  /** @type {ComponentProps<typeof EditorFixture>} */
  const props = $state({
    store: undefined,
    config: { format, getLinkSuggestions },
    component: InsertLinkButton,
  });

  const screen = await render(EditorFixture, props);
  const store = getEditorStore(props);
  const root = /** @type {HTMLElement} */ (screen.container.querySelector('.lexical-root'));

  await vi.waitFor(() => {
    expect(store.initialized).toBe(true);
  });

  if (value) {
    store.inputValue = value;
    await vi.waitFor(() => {
      expect(root.textContent).not.toBe('');
    });
  }

  return { screen, store, root };
};

/**
 * Render the button in an empty editor that suggests the given pages for any link, and open the
 * dialog.
 * @param {LinkSuggestion[]} suggestions Pages.
 * @returns {Promise<Awaited<ReturnType<typeof renderButton>> & { url: Locator }>} Rendered fixture,
 * the store, the editor root and the URL field, which has the focus.
 */
const openDialogWithSuggestions = async (suggestions) => {
  const result = await renderButton('', {
    /**
     * Suggest the pages.
     * @returns {LinkSuggestion[]} Pages.
     */
    getLinkSuggestions: () => suggestions,
  });

  result.root.focus();
  await result.screen.getByRole('button', { name: 'Link' }).click();
  await waitForOpen();

  const url = result.screen.getByRole('combobox', { name: 'URL' });

  await expect.element(url).toHaveFocus();

  return { ...result, url };
};

describe('InsertLinkButton', () => {
  it('renders the link button', async () => {
    const { screen, store } = await renderButton();
    const button = screen.getByRole('button', { name: 'Link' });

    await expect.element(button).toHaveClass('iconic');
    await expect.element(button).toHaveAttribute('aria-pressed', 'false');
    await expect.element(button).toHaveAttribute('aria-controls', `${store.editorId}-lexical-root`);
    expect(button.element().querySelector('.icon')?.textContent?.trim()).toBe('link');
    expect(getDialog()).toBeNull();
  });

  it('takes the name of a suggested page as the link text', async () => {
    const { screen, store, url } = await openDialogWithSuggestions([
      { label: 'About Us', url: '/about-us' },
      { label: 'Contact', url: '/contact' },
    ]);

    const text = screen.getByRole('textbox', { name: 'Text' });

    /**
     * Pick a suggestion.
     * @param {RegExp} name Page title.
     */
    const pick = async (name) => {
      await url.fill('/');

      const option = screen.getByRole('option', { name });

      await option.click();
      await expect.element(option).not.toBeInTheDocument();
    };

    await pick(/^About Us/);
    await expect.element(url).toHaveValue('/about-us');
    await expect.element(text).toHaveValue('About Us');
    // Changing one’s mind updates the text
    await pick(/^Contact/);
    await expect.element(text).toHaveValue('Contact');
    // But not once it’s been edited
    await text.fill('Who we are');
    await pick(/^About Us/);
    await expect.element(text).toHaveValue('Who we are');
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('[Who we are](/about-us)');
    });
  });

  it.each([true, false])(
    'inserts the highlighted page with the Insert button (focus moved: %s)',
    async (moveFocus) => {
      const { screen, store, url } = await openDialogWithSuggestions([
        { label: 'Guide: Getting Started', url: '/start' },
      ]);

      const button = screen.getByRole('button', { name: 'Insert', exact: true });

      // The title looks like a URL with an unsafe scheme
      await url.fill('guide: get');
      await expect.element(screen.getByRole('option')).toHaveClass('focused');
      await expect.element(url).toHaveAttribute('aria-invalid', 'false');
      await expect.element(button).toBeEnabled();
      // It does once the suggestion is dismissed
      await userEvent.keyboard('{Escape}');
      await expect.element(url).toHaveAttribute('aria-invalid', 'true');
      await expect.element(button).toBeDisabled();
      await url.fill('guide: start');
      await expect.element(button).toBeEnabled();

      const element = /** @type {HTMLButtonElement} */ (button.element());

      // A click from a screen reader doesn’t move the focus
      if (moveFocus) {
        element.focus();
      }

      element.click();
      await vi.waitFor(() => {
        expect(store.inputValue).toBe('[Guide: Getting Started](/start)');
      });
    },
  );

  it('opens the dialog to insert a link with text where nothing is selected', async () => {
    const { screen, store, root } = await renderButton();

    root.focus();
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.querySelector('.title')?.textContent?.trim()).toBe('Insert Link');
    expect(dialog.querySelector('button.primary')?.textContent?.trim()).toBe('Insert');
    expect(/** @type {HTMLButtonElement} */ (dialog.querySelector('button.primary')).disabled).toBe(
      true,
    );

    const url = screen.getByRole('textbox', { name: 'URL' });
    const text = screen.getByRole('textbox', { name: 'Text' });

    await expect.element(url).toBeVisible();
    await expect.element(text).toBeVisible();
    // Wait for the dialog to move the focus to the URL field, which also selects its value, so it
    // doesn’t happen while the Text field below is being filled, sending the text to the URL field
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(url.element());
    });
    // An unsafe URL can’t be inserted
    await url.fill(['javascript', 'alert(1)'].join(':'));
    await expect.element(screen.getByRole('button', { name: 'Insert' })).toBeDisabled();
    await expect.element(url).toHaveAttribute('aria-invalid', 'true');
    await url.fill('https://example.com/');
    await expect.element(screen.getByRole('button', { name: 'Insert' })).toBeEnabled();
    await text.fill('Example');
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('[Example](https://example.com/)');
    });
    await vi.waitFor(() => {
      expect(getDialog()).toBeNull();
    });
  });

  it('uses the URL as the text when none is given, and submits with Enter', async () => {
    const { screen, store, root } = await renderButton();

    root.focus();
    await screen.getByRole('button', { name: 'Link' }).click();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'URL' }).element());
    });
    // Enter does nothing while the URL is empty
    await userEvent.keyboard('{Enter}');
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(getDialog()?.open).toBe(true);
    await screen.getByRole('textbox', { name: 'URL' }).fill('https://example.com/');
    await screen.getByRole('textbox', { name: 'Text' }).fill('  ');
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('[https://example.com/](https://example.com/)');
    });
  });

  it('inserts a link even when the editor has never had a selection', async () => {
    const { screen, store } = await renderButton();

    await screen.getByRole('button', { name: 'Link' }).click();
    await screen.getByRole('textbox', { name: 'URL' }).fill('https://example.com/');
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('[https://example.com/](https://example.com/)');
    });
  });

  it('links the selected text, prefilling the URL field with it', async () => {
    const { screen, store, root } = await renderButton('https://example.com/');

    root.focus();
    document.execCommand('selectAll');
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();
    await expect
      .element(screen.getByRole('textbox', { name: 'URL' }))
      .toHaveValue('https://example.com/');
    // The text field is left out, since the selection provides the text
    expect(getDialog()?.querySelector('[aria-label="Text"]')).toBeNull();
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('[https://example.com/](https://example.com/)');
    });
  });

  it('links the text selected before the dialog, even if the editor has lost the selection', async () => {
    const { screen, store, root } = await renderButton('Hello World');

    root.focus();
    store.editor?.update(() => {
      const text = /** @type {import('lexical').TextNode} */ (getRoot().getFirstDescendant());

      text.select(6, 11);
    });
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();
    // The editor clears its selection, and makes another change, so the previous selection is lost
    store.editor?.update(() => {
      setSelection(null);
    });
    store.editor?.update(() => {
      setSelection(null);
    });
    await userEvent.fill(screen.getByRole('textbox', { name: 'URL' }), 'https://example.com/');
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('Hello [World](https://example.com/)');
    });
  });

  it('links the selected text without prefilling the URL field when it’s not a URL', async () => {
    const { screen, store, root } = await renderButton('whatever');

    root.focus();
    document.execCommand('selectAll');
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();

    const url = screen.getByRole('textbox', { name: 'URL' });

    await expect.element(url).toHaveValue('');
    await expect.element(screen.getByRole('button', { name: 'Insert' })).toBeDisabled();
    // The text field is still left out, since the selection provides the text
    expect(getDialog()?.querySelector('[aria-label="Text"]')).toBeNull();
    await url.fill('https://example.com/');
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(store.inputValue).toBe('[whatever](https://example.com/)');
    });
  });

  it('does not prefill the URL field with a selected URL that can’t be linked to', async () => {
    const { screen, root } = await renderButton(['javascript', 'alert(1)'].join(':'));

    root.focus();
    document.execCommand('selectAll');
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();
    await expect.element(screen.getByRole('textbox', { name: 'URL' })).toHaveValue('');
  });

  it('does nothing when the dialog is cancelled', async () => {
    const { screen, store, root } = await renderButton('Hello');

    root.focus();
    document.execCommand('selectAll');
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();
    await screen.getByRole('textbox', { name: 'URL' }).fill('https://example.com/');
    await screen.getByRole('button', { name: 'Cancel' }).click();
    await vi.waitFor(() => {
      expect(getDialog()).toBeNull();
    });
    expect(store.inputValue).toBe('Hello');
  });

  it('shows the link as pressed while the selection is on one', async () => {
    const { screen, store, root } = await renderButton('[Example](https://example.com/)');
    const button = screen.getByRole('button', { name: 'Link' });

    root.focus();
    document.execCommand('selectAll');
    await vi.waitFor(() => {
      expect(store.selection.inlineTypes).toContain('link');
    });
    await expect.element(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens the dialog with the keyboard shortcut', async () => {
    const { screen, root } = await renderButton('Hello');
    const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';

    root.focus();
    // Other keys are left to the editor
    await userEvent.keyboard('x');
    expect(getDialog()).toBeNull();
    await userEvent.keyboard(`{${modifier}>}k{/${modifier}}`);
    await waitForOpen();
    expect(screen.container).toBeDefined();
  });

  it('inserts a Markdown link in plain text mode', async () => {
    /** @type {ComponentProps<typeof EditorFixture>} */
    const props = $state({ store: undefined, component: InsertLinkButton, withTextArea: true });
    const screen = await render(EditorFixture, props);
    const store = getEditorStore(props);
    const button = screen.getByRole('button', { name: 'Link' });

    const textarea = /** @type {HTMLTextAreaElement} */ (
      screen.container.querySelector('textarea')
    );

    store.useRichText = false;
    await expect.element(button).toHaveAttribute('aria-controls', `${store.editorId}-plain-text`);

    // With the selected text as the link text
    textarea.value = 'See the docs';
    textarea.focus();
    textarea.setSelectionRange(8, 12);
    await button.click();
    await expect.element(screen.getByRole('dialog')).toBeVisible();
    // The text field is only shown when nothing is selected
    expect(getDialog()?.querySelectorAll('input')).toHaveLength(1);
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'URL' }).element());
    });
    await userEvent.keyboard('https://example.com{Enter}');
    await vi.waitFor(() => {
      expect(textarea.value).toBe('See the [docs](https://example.com)');
    });
    expect(document.activeElement).toBe(textarea);

    // Without a selection, with the given link text, opened with the shortcut
    await userEvent.keyboard(
      navigator.platform.startsWith('Mac') ? '{Meta>}k{/Meta}' : '{Control>}k{/Control}',
    );
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'URL' }).element());
    });
    await userEvent.keyboard('https://sveltia.dev');
    await screen.getByRole('textbox', { name: 'Text' }).fill('Sveltia');
    await screen.getByRole('button', { name: 'Insert' }).click();
    await vi.waitFor(() => {
      expect(textarea.value).toBe(
        'See the [docs](https://example.com)[Sveltia](https://sveltia.dev)',
      );
    });

    // Cancelling leaves the text alone, and brings the focus back
    await button.click();
    await screen.getByRole('button', { name: 'Cancel' }).click();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(textarea);
    });
    expect(textarea.value).toBe(
      'See the [docs](https://example.com)[Sveltia](https://sveltia.dev)',
    );
  });

  it('inserts a link opening in a new tab in HTML', async () => {
    const { screen, store, root } = await renderButton('', { format: 'html' });

    root.focus();
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();

    const url = screen.getByRole('textbox', { name: 'URL' });
    const checkbox = screen.getByRole('checkbox', { name: 'Open in New Tab' });

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(url.element());
    });
    await url.fill('https://example.com/');
    await expect.element(checkbox).not.toBeChecked();
    await checkbox.click();
    await expect.element(checkbox).toBeChecked();
    await screen.getByRole('button', { name: 'Insert' }).click();

    await vi.waitFor(() => {
      expect(store.inputValue).toContain('target="_blank"');
    });
    expect(store.inputValue).toContain('href="https://example.com/"');

    // The checkbox starts unchecked next time
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();
    await expect
      .element(screen.getByRole('checkbox', { name: 'Open in New Tab' }))
      .not.toBeChecked();
  });

  it('offers no new tab option in Markdown, which can’t hold the target', async () => {
    const { screen, root } = await renderButton();

    root.focus();
    await screen.getByRole('button', { name: 'Link' }).click();
    await waitForOpen();
    await expect.element(screen.getByRole('textbox', { name: 'URL' })).toBeVisible();
    expect(document.querySelector('[role="checkbox"]')).toBeNull();
  });
});
