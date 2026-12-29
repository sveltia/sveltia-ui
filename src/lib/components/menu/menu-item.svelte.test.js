import { afterEach, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { html, text } from '../../test-utils/snippets.js';
import MenuFixture from './menu-fixture.test.svelte';
import MenuItem from './menu-item.svelte';
import { setRTL } from '../../test-utils/locale.js';

afterEach(() => {
  setRTL(false);
});

it('renders a menu item with the label', async () => {
  const onclick = vi.fn();

  const screen = await render(MenuItem, {
    label: 'Rename',
    labelDir: 'auto',
    class: 'custom',
    onclick,
  });

  const item = screen.getByRole('menuitem', { name: 'Rename' });
  const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.menuitem'));

  expect(wrapper.classList.contains('custom')).toBe(true);
  expect(item.element().hasAttribute('aria-haspopup')).toBe(false);
  expect(item.element().hasAttribute('aria-expanded')).toBe(false);
  expect(item.element().querySelector('.content')?.getAttribute('dir')).toBe('auto');
  expect(item.element().querySelector('.content')?.classList.contains('label')).toBe(true);
  expect(item.element().querySelector('.icon-outer')).toBeNull();
  await item.click();
  expect(onclick).toHaveBeenCalledOnce();
});

it('renders children instead of a label, along with the icons', async () => {
  const screen = await render(MenuItem, {
    children: text('Custom'),
    startIcon: html('<i class="start">S</i>'),
    endIcon: html('<i class="end">E</i>'),
  });

  const item = /** @type {HTMLElement} */ (screen.container.querySelector('[role="menuitem"]'));

  expect(item.querySelector('.content')?.textContent?.trim()).toBe('Custom');
  expect(item.querySelector('.content')?.classList.contains('label')).toBe(false);
  expect(item.querySelector('.start')).not.toBeNull();
  expect(item.querySelector('.end')).not.toBeNull();
});

it('supports the checkbox and radio roles', async () => {
  const checkbox = await render(MenuItem, { label: 'Pin', role: 'menuitemcheckbox' });

  expect(checkbox.container.querySelector('[role="menuitemcheckbox"]')).not.toBeNull();

  const radio = await render(MenuItem, { label: 'Asc', role: 'menuitemradio' });

  expect(radio.container.querySelector('[role="menuitemradio"]')).not.toBeNull();
});

it('marks an item with a submenu, and shows a chevron', async () => {
  const screen = await render(MenuItem, {
    label: 'Share',
    items: html('<div role="menuitem">Sub</div>'),
  });

  const item = screen.getByRole('menuitem', { name: /Share/ });

  await expect.element(item).toHaveAttribute('aria-haspopup', 'menu');
  await expect.element(item).toHaveAttribute('aria-expanded', 'false');
  expect(item.element().querySelector('.icon-outer .icon')?.textContent?.trim()).toBe(
    'chevron_right',
  );
});

it('shows the submenu of an item in a menu that isn’t in a dialog', async () => {
  const screen = await render(MenuItem, {
    label: 'Share',
    items: html('<div role="menuitem" tabindex="-1">Copy Link</div>'),
  });

  const item = screen.getByRole('menuitem', { name: /Share/ });

  await item.click();
  await expect.element(item).toHaveAttribute('aria-expanded', 'true');
  await vi.waitFor(() => {
    const subitem = [...document.querySelectorAll('[role="menuitem"]')].find(
      (element) => element.textContent === 'Copy Link',
    );

    expect(subitem?.checkVisibility()).toBe(true);
  });
  await new Promise((resolve) => {
    setTimeout(resolve, 500);
  });
  await expect.element(item).toHaveAttribute('aria-expanded', 'true');
});

it('opens the submenu in a popup of its own within a dialog that isn’t a popup', async () => {
  const dialog = document.createElement('dialog');

  dialog.setAttribute('open', '');
  dialog.setAttribute('role', 'group');
  document.body.append(dialog);

  try {
    const screen = await render(MenuItem, {
      props: { label: 'Share', items: html('<div role="menuitem" tabindex="-1">Copy Link</div>') },
      target: dialog,
    });

    await screen.getByRole('menuitem', { name: /Share/ }).click();
    await vi.waitFor(() => {
      const subitem = [...document.querySelectorAll('[role="menuitem"]')].find(
        (element) => element.textContent === 'Copy Link',
      );

      expect(subitem?.closest('dialog')?.matches('.popup:modal')).toBe(true);
    });
    await screen.unmount();
  } finally {
    dialog.remove();
  }
});

it('cancels a pending submenu open when the pointer leaves quickly', async () => {
  const screen = await render(MenuItem, {
    label: 'Share',
    items: html('<div role="menuitem">Sub</div>'),
  });

  const item = screen.getByRole('menuitem', { name: /Share/ });

  vi.useFakeTimers();

  try {
    item.element().dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(100);
    item.element().dispatchEvent(new MouseEvent('mouseleave'));
    // The open timer would have fired here, had the leave not replaced it
    vi.advanceTimersByTime(150);
    await expect.element(item).toHaveAttribute('aria-expanded', 'false');
    vi.advanceTimersByTime(100);
    await expect.element(item).toHaveAttribute('aria-expanded', 'false');
  } finally {
    vi.useRealTimers();
  }
});

it('mirrors the chevron in a right-to-left locale', async () => {
  setRTL(true);

  const screen = await render(MenuItem, {
    label: 'Share',
    items: html('<div role="menuitem">Sub</div>'),
  });

  expect(screen.container.querySelector('.icon-outer .icon')?.textContent?.trim()).toBe(
    'chevron_left',
  );
});

it('renders a custom chevron for the submenu', async () => {
  const screen = await render(MenuItem, {
    label: 'Share',
    items: html('<div role="menuitem">Sub</div>'),
    chevronIcon: html('<i class="chevron">></i>'),
  });

  expect(screen.container.querySelector('.icon-outer .chevron')).not.toBeNull();
});

it('hides and disables the item', async () => {
  const screen = await render(MenuItem, { label: 'Rename', hidden: true, disabled: true });
  const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.menuitem'));
  const item = /** @type {HTMLButtonElement} */ (wrapper.querySelector('[role="menuitem"]'));

  expect(wrapper.hidden).toBe(true);
  expect(item.hidden).toBe(true);
  expect(item.disabled).toBe(true);
});

/**
 * Open the submenu of an item in a menu, and move the pointer into it.
 * @returns {Promise<{ item: import('vitest/browser').Locator, content: HTMLElement }>} Item and the
 * element holding the submenu.
 */
const enterSubmenu = async () => {
  const screen = await render(MenuFixture);

  await screen.getByRole('button', { name: 'Actions' }).click();

  const item = screen.getByRole('menuitem', { name: /Share/ });

  await item.click();
  await expect.element(item).toHaveAttribute('aria-expanded', 'true');

  const subitem = screen.getByRole('menuitem', { name: 'Copy Link' });

  await subitem.hover();

  return { item, content: /** @type {HTMLElement} */ (subitem.element().closest('.content')) };
};

/**
 * Wait longer than the delay before a submenu is closed once the pointer has left it.
 * @returns {Promise<void>}
 */
const waitForHoverDelay = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 400);
  });

it('closes a submenu once the pointer has left it', async () => {
  const { item } = await enterSubmenu();

  await userEvent.hover(
    /** @type {HTMLElement} */ (document.querySelector('[role="menuitemcheckbox"]')),
  );
  await expect.element(item).toHaveAttribute('aria-expanded', 'false');
});

it('keeps a submenu reopened right after the pointer has left it', async () => {
  const { item, content } = await enterSubmenu();
  const element = /** @type {HTMLElement} */ (item.element());

  content.dispatchEvent(new MouseEvent('mouseleave'));
  // Close it and open it again before the close scheduled above runs
  element.click();
  await expect.element(item).toHaveAttribute('aria-expanded', 'false');
  element.click();
  await expect.element(item).toHaveAttribute('aria-expanded', 'true');
  await waitForHoverDelay();
  await expect.element(item).toHaveAttribute('aria-expanded', 'true');
});

it('keeps a submenu open while the pointer moves back to its item', async () => {
  const { item } = await enterSubmenu();
  /** @type {(string | null)[]} */
  const states = [];

  const observer = new MutationObserver(() => {
    states.push(item.element().getAttribute('aria-expanded'));
  });

  observer.observe(item.element(), { attributeFilter: ['aria-expanded'] });
  await item.click();
  await waitForHoverDelay();
  observer.disconnect();
  expect(states).not.toContain('false');
  await expect.element(item).toHaveAttribute('aria-expanded', 'true');
});
