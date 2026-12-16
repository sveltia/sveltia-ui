import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import EditorFixture from '../editor-fixture.test.svelte';
import LinkURLField from './link-url-field.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 * @import { LinkSuggestion } from '#lib/typedefs.js';
 */

/** @type {LinkSuggestion[]} */
const PAGES = [
  { label: 'About Us', url: '/about-us' },
  { label: 'Our History', url: '/about-us/our-history' },
  { label: 'Contact', url: '/contact' },
  // The same page in another collection
  { label: 'Contact Form', url: '/contact' },
];

/**
 * Find the pages with a title or URL containing the given text.
 * @param {string} query Text.
 * @returns {LinkSuggestion[]} Pages.
 */
const findPages = (query) =>
  PAGES.filter(({ label, url }) => `${label} ${url}`.toLowerCase().includes(query.toLowerCase()));

/**
 * Render the field within an editor.
 * @param {object} [options] Options.
 * @param {(query: string) => LinkSuggestion[]} [options.getLinkSuggestions] Function to get the
 * suggestions.
 * @param {string} [options.value] Initial URL.
 * @returns {Promise<{ componentProps: Record<string, any> }>} Props of the field.
 */
const renderField = async ({ getLinkSuggestions, value = '' } = {}) => {
  const componentProps = $state({
    id: 'my-url',
    value,
    onSuggestionSelect: vi.fn(),
    onkeydown: vi.fn(),
  });

  /** @type {ComponentProps<typeof EditorFixture>} */
  const props = { config: { getLinkSuggestions }, component: LinkURLField, componentProps };

  await render(EditorFixture, props);

  return { componentProps };
};

/**
 * Get the text of the options listed.
 * @returns {(string | undefined)[]} Labels and URLs.
 */
const getOptions = () =>
  [...document.querySelectorAll('[role="option"]')].map((option) =>
    option.textContent?.trim().replace(/\s+/g, ' '),
  );

describe('LinkURLField', () => {
  it('is a plain text field without suggestions', async () => {
    const { componentProps } = await renderField({ value: '/about-us' });
    const field = page.getByRole('textbox', { name: 'URL' });

    await expect.element(field).toHaveValue('/about-us');
    await expect.element(field).toHaveAttribute('id', 'my-url');
    await expect.element(field).toHaveAttribute('dir', 'ltr');
    await expect.element(page.getByRole('combobox')).not.toBeInTheDocument();
    await field.click();
    await userEvent.keyboard('{Enter}');
    expect(componentProps.onkeydown).toHaveBeenCalledOnce();
  });

  it('suggests the pages matching what is typed', async () => {
    const getLinkSuggestions = vi.fn(findPages);
    const { componentProps } = await renderField({ getLinkSuggestions });
    const field = page.getByRole('combobox', { name: 'URL' });

    await expect.element(field).toHaveAttribute('id', 'my-url');
    await expect.element(field).toHaveAttribute('dir', 'ltr');
    await field.fill(' about ');
    await expect.element(page.getByRole('option', { name: 'About Us /about-us' })).toBeVisible();
    expect(getOptions()).toEqual(['About Us /about-us', 'Our History /about-us/our-history']);
    expect(getLinkSuggestions).toHaveBeenLastCalledWith('about');

    await expect.element(field).toHaveAttribute('aria-activedescendant');
    // Enter picks the option rather than going on to the handler, which submits the URL
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect.element(field).toHaveValue('/about-us/our-history');
    expect(componentProps.onSuggestionSelect).toHaveBeenCalledExactlyOnceWith({
      label: 'Our History',
      url: '/about-us/our-history',
    });
    await expect.element(page.getByRole('option').first()).not.toBeInTheDocument();
    componentProps.onkeydown.mockClear();
    await userEvent.keyboard('{Enter}');
    expect(componentProps.onkeydown).toHaveBeenCalledOnce();
  });

  it('picks the first page with Enter while its title is being typed', async () => {
    const { componentProps } = await renderField({ getLinkSuggestions: findPages });
    const field = page.getByRole('combobox', { name: 'URL' });

    // No pause before Enter
    await field.click();
    await userEvent.keyboard('our hist{Enter}');
    await expect.element(field).toHaveValue('/about-us/our-history');
    expect(componentProps.onSuggestionSelect).toHaveBeenCalledExactlyOnceWith({
      label: 'Our History',
      url: '/about-us/our-history',
    });

    // The highlight follows the text
    await field.fill('contact');
    await expect
      .element(page.getByRole('option', { name: 'Contact /contact' }))
      .toHaveClass('focused');
    // Moving the caret takes it off, so the text is used as it is
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(field).not.toHaveAttribute('aria-activedescendant');
    await userEvent.keyboard('{Enter}');
    await expect.element(field).toHaveValue('contact');
  });

  it('takes text starting with a period for a title rather than a path', async () => {
    await renderField({
      /**
       * Suggest the same page for any text.
       * @returns {LinkSuggestion[]} Page.
       */
      getLinkSuggestions: () => [{ label: '.NET Guide', url: '/net' }],
    });

    const field = page.getByRole('combobox', { name: 'URL' });

    await field.fill('.net');
    await expect.element(field).toHaveAttribute('aria-activedescendant');
    await userEvent.keyboard('{Enter}');
    await expect.element(field).toHaveValue('/net');
    await field.fill('../net');
    await expect.element(page.getByRole('option')).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect.element(field).toHaveValue('../net');
  });

  it('keeps the highlighted page when the list changes while it’s open', async () => {
    /** @type {LinkSuggestion[]} */
    let pages = $state.raw([
      { label: 'Page B', url: '/b' },
      { label: 'Page C', url: '/c' },
    ]);

    /**
     * Suggest the pages, one of which is there twice.
     * @returns {LinkSuggestion[]} Pages.
     */
    const getLinkSuggestions = () => [...pages, pages[0]];

    await renderField({ getLinkSuggestions });

    const field = page.getByRole('combobox', { name: 'URL' });
    const option = page.getByRole('option', { name: 'Page B /b' });

    await field.fill('page');
    await expect.element(option).toHaveClass('focused');
    pages = [{ label: 'Page A', url: '/a' }, ...pages];
    await expect.poll(getOptions).toEqual(['Page A /a', 'Page B /b', 'Page C /c']);
    await expect.element(option).toHaveClass('focused');
    // The highlighted page is gone, so the first one takes its place
    pages = [
      { label: 'Page A', url: '/a' },
      { label: 'Page C', url: '/c' },
    ];
    await expect.element(page.getByRole('option', { name: 'Page A /a' })).toHaveClass('focused');
    await userEvent.keyboard('{Enter}');
    await expect.element(field).toHaveValue('/a');
  });

  it('keeps a path as typed with Enter', async () => {
    await renderField({ getLinkSuggestions: findPages });

    const field = page.getByRole('combobox', { name: 'URL' });

    await field.fill('/about-us');
    await expect.element(page.getByRole('option', { name: /^Our History/ })).toBeVisible();
    await expect.element(field).not.toHaveAttribute('aria-activedescendant');
    await userEvent.keyboard('{Enter}');
    await expect.element(field).toHaveValue('/about-us');
  });

  it('accepts any other URL', async () => {
    const { componentProps } = await renderField({ getLinkSuggestions: findPages });
    const field = page.getByRole('combobox', { name: 'URL' });

    await field.fill('https://example.com/');
    await expect.element(field).toHaveAttribute('aria-expanded', 'false');
    await expect.element(field).toHaveAttribute('aria-invalid', 'false');
    await userEvent.keyboard('{Enter}');
    expect(componentProps.onkeydown).toHaveBeenCalledOnce();
    await field.fill(['javascript', 'alert(1)'].join(':'));
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('lists every page on demand, rather than only the current one', async () => {
    await renderField({ getLinkSuggestions: findPages, value: '/about-us' });
    await page.getByRole('button', { name: 'Expand' }).click();
    await expect.element(page.getByRole('option', { name: 'Contact Form /contact' })).toBeVisible();
    expect(getOptions()).toHaveLength(PAGES.length);
    await expect
      .element(page.getByRole('option', { name: 'About Us /about-us' }))
      .toHaveAttribute('aria-selected', 'true');
  });

  describe('with a long list', () => {
    /**
     * Find the numbered pages with a title containing the given text.
     * @param {string} query Text.
     * @returns {LinkSuggestion[]} Pages.
     */
    const findNumberedPages = (query) =>
      Array.from({ length: 50 }, (_, i) => ({ label: `Page ${i}.`, url: `/${i}` })).filter(
        ({ label }) => label.includes(query),
      );

    /**
     * Get the bounds of the dropdown.
     * @returns {DOMRect} Bounds.
     */
    const getDropdownRect = () =>
      /** @type {HTMLElement} */ (
        document.querySelector('dialog .content.combobox')
      ).getBoundingClientRect();

    /**
     * Wait for the dropdown to settle where it opens, so it’s not repositioned for that anymore.
     */
    const settle = async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 300);
      });
    };

    it('keeps the dropdown within the viewport when the list gets longer', async () => {
      await renderField({ getLinkSuggestions: findNumberedPages });

      const field = page.getByRole('combobox', { name: 'URL' });

      await field.fill('Page 49.');
      await expect.poll(getOptions).toHaveLength(1);
      await expect.element(page.getByRole('option')).toBeVisible();
      await settle();
      await field.fill('Page');
      await expect.poll(getOptions).toHaveLength(50);
      await expect.poll(() => getDropdownRect().bottom).toBeLessThan(window.innerHeight);
    });

    it('follows the field as the pane it’s in is scrolled, without scrolling the list back', async () => {
      await renderField({ getLinkSuggestions: findNumberedPages });

      const field = page.getByRole('combobox', { name: 'URL' });
      const pane = /** @type {HTMLElement} */ (field.element().closest('.combobox')?.parentElement);
      const spacer = document.createElement('div');

      pane.style.height = '200px';
      pane.style.overflow = 'auto';
      spacer.style.height = '1000px';
      pane.append(spacer);

      await field.fill('Page');
      await expect.poll(getOptions).toHaveLength(50);

      const list = /** @type {HTMLElement} */ (document.querySelector('[role="listbox"]'));

      /**
       * Get the distance from the field to the dropdown below it.
       * @returns {number} Pixels.
       */
      const getGap = () =>
        Math.round(getDropdownRect().top - field.element().getBoundingClientRect().bottom);

      await settle();
      expect(getGap()).toBe(2);
      list.scrollTo({ top: 100, behavior: 'instant' });
      pane.scrollTo({ top: 10, behavior: 'instant' });
      expect(getGap()).toBe(12);
      await expect.poll(getGap).toBe(2);
      expect(list.scrollTop).toBe(100);
    });

    it('keeps the focus while the edge of the dropdown is pressed', async () => {
      await renderField({ getLinkSuggestions: findNumberedPages });

      const field = page.getByRole('combobox', { name: 'URL' });

      await field.fill('Page');
      await expect.element(page.getByRole('option').first()).toBeVisible();
      await userEvent.click(
        /** @type {HTMLElement} */ (document.querySelector('dialog .content.combobox')),
        { position: { x: 2, y: 20 } },
      );
      await expect.element(field).toHaveFocus();
      await expect.element(page.getByRole('option').first()).toBeVisible();
    });
  });
});
