import { isMac } from '@sveltia/utils/events';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import TextEditor from '../text-editor.svelte';
import { createTestComponent, disableCodeHighlighter } from '../../../test-utils/editor.js';

/**
 * @import { ComponentProps } from 'svelte';
 */

const modifier = isMac() ? 'Meta' : 'Control';
/**
 * Press a letter along with the platform’s shortcut modifier.
 * @param {string} key Letter.
 * @returns {Promise<void>} Nothing.
 */
const pressShortcut = (key) => userEvent.keyboard(`{${modifier}>}${key}{/${modifier}}`);

/**
 * Render an editor and wait until its content is there.
 * @param {ComponentProps<typeof TextEditor>} props Props.
 * @returns {Promise<{ container: Element, root: HTMLElement, textArea: HTMLTextAreaElement }>}
 * The elements.
 */
const renderEditor = async (props) => {
  const { container } = await render(TextEditor, props);
  const root = /** @type {HTMLElement} */ (container.querySelector('.lexical-root'));
  const textArea = /** @type {HTMLTextAreaElement} */ (container.querySelector('textarea'));

  await vi.waitFor(() => {
    expect(props.modes?.[0] === 'plain-text' ? textArea.value : root.textContent).not.toBe('');
  });

  return { container, root, textArea };
};

/**
 * Select all the content of the rich text editor.
 * @param {HTMLElement} root Editor root.
 */
const selectAll = async (root) => {
  root.focus();
  await pressShortcut('a');
};

/**
 * Open a toolbar menu and click an item in it.
 * @param {string} menu Menu button name.
 * @param {string} item Item name.
 */
const choose = async (menu, item) => {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.getByRole('menu', { name: menu }).getByText(item, { exact: true }).click();
};

const note = {
  ...createTestComponent({ id: 'note', label: 'Note', markdown: ':::note' }),
  icon: 'note',
};

describe('TextEditor with custom menus', () => {
  beforeAll(() => {
    disableCodeHighlighter();
  });

  it('moves the listed items into the menus', async () => {
    await renderEditor({
      value: 'Hello',
      buttons: ['bold', 'strikethrough', 'code', 'table', 'horizontal-rule'],
      components: [note],
      menus: [
        { label: 'More', items: ['strikethrough', 'code', 'table', 'horizontal-rule'] },
        { label: 'Blocks', icon: 'widgets', items: ['note'] },
      ],
    });

    await expect.element(page.getByRole('button', { name: 'Bold' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'More', exact: true })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Blocks' })).toBeVisible();

    ['Strikethrough', 'Code', 'Insert Table', 'Insert Horizontal Rule', 'Insert'].forEach(
      (label) => {
        expect(document.querySelector(`button[aria-label="${label}"]`)).toBeNull();
      },
    );

    await page.getByRole('button', { name: 'More', exact: true }).click();
    expect(
      page.getByRole('menu', { name: 'More' }).element().querySelectorAll('[role^="menuitem"]'),
    ).toHaveLength(4);
  });

  it('formats the selection from a menu and shows the format as checked', async () => {
    const { textArea, root } = await renderEditor({
      value: 'Hello',
      buttons: ['strikethrough'],
      menus: [{ label: 'More', items: ['strikethrough'] }],
    });

    await selectAll(root);
    await choose('More', 'Strikethrough');
    await vi.waitFor(() => {
      expect(textArea.value).toBe('~~Hello~~');
    });
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(root);
    });

    await page.getByRole('button', { name: 'More', exact: true }).click();
    await expect
      .element(page.getByRole('menuitemcheckbox', { name: 'Strikethrough' }))
      .toBeChecked();
  });

  it('keeps the plain text mode shortcuts of the items in a menu', async () => {
    const { textArea } = await renderEditor({
      value: 'Hello',
      modes: ['plain-text', 'rich-text'],
      buttons: ['bold', 'link'],
      menus: [{ label: 'More', items: ['bold', 'link'] }],
    });

    textArea.focus();
    textArea.select();
    await pressShortcut('b');
    await vi.waitFor(() => {
      expect(textArea.value).toBe('**Hello**');
    });

    textArea.select();
    await pressShortcut('k');
    await expect.element(page.getByRole('dialog', { name: 'Insert Link' })).toBeVisible();
  });

  it('opens the link dialog with the shortcut and from the menu', async () => {
    const { root } = await renderEditor({
      value: 'Hello',
      buttons: ['link'],
      menus: [{ label: 'More', items: ['link'] }],
    });

    root.focus();
    await userEvent.keyboard('{End}');
    await pressShortcut('k');
    await expect.element(page.getByRole('dialog', { name: 'Insert Link' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(page.getByRole('dialog', { name: 'Insert Link' })).not.toBeInTheDocument();

    await choose('More', 'Link');
    await expect.element(page.getByRole('dialog', { name: 'Insert Link' })).toBeVisible();
  });

  it('inserts a table, a horizontal rule and a component from a menu', async () => {
    const { textArea, root } = await renderEditor({
      value: 'Hello',
      buttons: ['table', 'horizontal-rule'],
      components: [note],
      menus: [{ label: 'More', items: ['table', 'horizontal-rule', 'note'] }],
    });

    root.focus();
    await userEvent.keyboard('{End}');
    await choose('More', 'Insert Horizontal Rule');
    await vi.waitFor(() => {
      expect(textArea.value).toContain('***');
    });

    await choose('More', 'Note');
    await vi.waitFor(() => {
      expect(textArea.value).toContain(':::note');
    });

    await choose('More', 'Insert Table');
    await expect.element(page.getByRole('dialog', { name: 'Insert Table' })).toBeVisible();
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await vi.waitFor(() => {
      expect(textArea.value).toContain('| --- |');
    });
  });
});
