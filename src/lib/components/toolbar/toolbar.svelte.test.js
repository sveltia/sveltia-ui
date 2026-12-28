import { createRawSnippet, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { html, text } from '../../test-utils/snippets.js';
import { getEffectiveOpacity } from '../../test-utils/styles.js';
import Button from '../button/button.svelte';
import Toolbar from './toolbar.svelte';

it('renders a horizontal toolbar by default', async () => {
  const screen = await render(Toolbar, {
    ariaLabel: 'Editing',
    class: 'custom',
    variant: 'primary',
    'data-x': '1',
    children: text('child'),
  });

  const toolbar = screen.getByRole('toolbar', { name: 'Editing' });

  await expect.element(toolbar).toHaveClass('sui', 'toolbar', 'horizontal', 'primary', 'custom');
  await expect.element(toolbar).toHaveAttribute('aria-orientation', 'horizontal');
  await expect.element(toolbar).toHaveAttribute('data-x', '1');
  expect(toolbar.element().textContent).toContain('child');
});

it('supports the vertical orientation', async () => {
  const screen = await render(Toolbar, { orientation: 'vertical' });
  const toolbar = screen.getByRole('toolbar');

  await expect.element(toolbar).toHaveClass('vertical');
  await expect.element(toolbar).toHaveAttribute('aria-orientation', 'vertical');
});

it('hides and disables the toolbar', async () => {
  const screen = await render(Toolbar, { hidden: true, disabled: true });
  const toolbar = /** @type {HTMLElement} */ (screen.container.querySelector('[role="toolbar"]'));

  expect(toolbar.hidden).toBe(true);
  expect(toolbar.getAttribute('aria-hidden')).toBe('true');
  expect(toolbar.getAttribute('aria-disabled')).toBe('true');
  expect(toolbar.querySelector('.inner')?.hasAttribute('inert')).toBe(true);
});

it('dims the widgets of a disabled toolbar, but not its background or trailing content', async () => {
  const screen = await render(Toolbar, {
    disabled: true,
    children: html('<button type="button" class="main">Main</button>'),
    trailingContent: html('<button type="button" class="trailing">Trailing</button>'),
  });

  const toolbar = screen.getByRole('toolbar').element();
  const main = /** @type {HTMLElement} */ (toolbar.querySelector('.main'));
  const trailing = /** @type {HTMLElement} */ (toolbar.querySelector('.trailing'));

  expect(getComputedStyle(toolbar).filter).toBe('none');
  expect(getEffectiveOpacity(main, toolbar)).toBeCloseTo(0.35);
  expect(getComputedStyle(main).pointerEvents).toBe('none');
  expect(getEffectiveOpacity(trailing, toolbar)).toBe(1);
  expect(getComputedStyle(trailing).pointerEvents).toBe('auto');
  expect(getComputedStyle(toolbar).pointerEvents).toBe('none');

  // The toolbar takes the pointer only to show a tooltip
  await screen.rerender({ title: 'Not available' });
  expect(getComputedStyle(toolbar).pointerEvents).toBe('auto');
  expect(getComputedStyle(main).pointerEvents).toBe('none');
});

it('keeps a plain `aria-label` attribute passed instead of the `ariaLabel` prop', async () => {
  const screen = await render(Toolbar, { 'aria-label': 'Plain' });

  await expect.element(screen.getByRole('toolbar', { name: 'Plain' })).toBeInTheDocument();
});

/**
 * Three widgets, 40 pixels wide each, as items of the toolbar.
 */
const widgets = html(
  `<span style="display: contents">${'<i style="flex: none; width: 40px; height: 32px"></i>'.repeat(3)}</span>`,
);

it('lets the widgets that don’t fit overflow by default', async () => {
  const screen = await render(Toolbar, { ariaLabel: 'Editing', children: widgets });
  const element = /** @type {HTMLElement} */ (screen.getByRole('toolbar').element());

  element.style.width = '100px';

  expect(element.classList.contains('wrap')).toBe(false);
  expect(getComputedStyle(element).flexWrap).toBe('nowrap');
  expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
});

it('moves the widgets that don’t fit to another line with `wrap`', async () => {
  const screen = await render(Toolbar, { ariaLabel: 'Editing', wrap: true, children: widgets });
  const toolbar = screen.getByRole('toolbar');
  const element = /** @type {HTMLElement} */ (toolbar.element());
  const minHeight = parseFloat(getComputedStyle(element).minHeight);

  element.style.width = '100px';

  await expect.element(toolbar).toHaveClass('wrap');
  expect(getComputedStyle(element).flexWrap).toBe('wrap');
  expect(element.scrollWidth).toBe(element.clientWidth);
  // The toolbar grows to hold the second line, and keeps its size as its minimum
  expect(minHeight).toBeGreaterThan(0);
  expect(element.getBoundingClientRect().height).toBeGreaterThan(minHeight);
});

it('moves the widgets that don’t fit to another column of a vertical toolbar with `wrap`', async () => {
  const screen = await render(Toolbar, { orientation: 'vertical', wrap: true, children: widgets });
  const element = /** @type {HTMLElement} */ (screen.getByRole('toolbar').element());

  element.style.height = '80px';

  expect(getComputedStyle(element).flexWrap).toBe('wrap');
  expect(parseFloat(getComputedStyle(element).minWidth)).toBeGreaterThan(0);
  expect(element.scrollHeight).toBe(element.clientHeight);
});

it.each(/** @type {const} */ (['primary', 'secondary']))(
  'doesn’t keep the text color for the accent on a pressed %s button',
  async (variant) => {
    const children = createRawSnippet(() => ({
      // eslint-disable-next-line jsdoc/require-jsdoc
      render: () => '<div></div>',
      // eslint-disable-next-line jsdoc/require-jsdoc
      setup: (target) => {
        const button = mount(Button, { target, props: { label: 'Bold', variant, pressed: true } });

        return () => {
          unmount(button);
        };
      },
    }));

    const screen = await render(Toolbar, { children });
    const button = screen.getByRole('button', { name: 'Bold' }).element();
    const toolbar = screen.getByRole('toolbar').element();

    // The toolbar replaces the accent background, so the button takes the color of the toolbar
    await expect.poll(() => getComputedStyle(button).color).toBe(getComputedStyle(toolbar).color);
  },
);
