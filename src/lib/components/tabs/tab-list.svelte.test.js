import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { whenActivated } from '../../test-utils/group.js';
import { text } from '../../test-utils/snippets.js';
import TabListFixture from './tab-list-fixture.test.svelte';
import TabList from './tab-list.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

it('renders a labelled tab list with the state attributes', async () => {
  const screen = await render(TabList, {
    ariaLabel: 'Settings',
    class: 'custom',
    name: 'settings',
    orientation: 'vertical',
    children: text('child'),
  });

  const list = screen.getByRole('tablist', { name: 'Settings' });

  await expect.element(list).toHaveClass('sui', 'tab-list', 'custom');
  await expect.element(list).toHaveAttribute('aria-orientation', 'vertical');
  await expect.element(list).toHaveAttribute('data-name', 'settings');
  expect(list.element().querySelector('.indicator')).not.toBeNull();
});

it('hides and disables the list', async () => {
  const screen = await render(TabList, { hidden: true, disabled: true });
  const list = /** @type {HTMLElement} */ (screen.container.querySelector('[role="tablist"]'));

  expect(list.hidden).toBe(true);
  expect(list.getAttribute('aria-hidden')).toBe('true');
  expect(list.getAttribute('aria-disabled')).toBe('true');
  expect(list.hasAttribute('data-name')).toBe(false);
  expect(list.querySelector('.inner')?.hasAttribute('inert')).toBe(true);
});

it('switches the tabs and panels, and moves the indicator', async () => {
  const onChange = vi.fn();
  const activated = whenActivated();
  const screen = await render(TabListFixture, { onChange });

  await activated;

  const general = screen.getByRole('tab', { name: 'General' });
  const advanced = screen.getByRole('tab', { name: 'Advanced' });
  const generalPanel = /** @type {HTMLElement} */ (document.getElementById('panel-general'));
  const advancedPanel = /** @type {HTMLElement} */ (document.getElementById('panel-advanced'));
  const indicator = /** @type {HTMLElement} */ (screen.container.querySelector('.indicator'));

  await expect.element(general).toHaveAttribute('aria-selected', 'true');
  expect(advancedPanel.inert).toBe(true);
  expect(generalPanel.inert).toBe(false);
  await vi.waitFor(() => {
    expect(indicator.getAttribute('style')).toContain(
      `left: ${/** @type {HTMLElement} */ (general.element()).offsetLeft}px`,
    );
  });

  await advanced.click();
  await expect.element(advanced).toHaveAttribute('aria-selected', 'true');
  await expect.element(general).toHaveAttribute('aria-selected', 'false');
  expect(advancedPanel.inert).toBe(false);
  expect(generalPanel.inert).toBe(true);
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0][0].detail.label).toBe('Advanced');
  await vi.waitFor(() => {
    expect(indicator.getAttribute('style')).toContain(
      `left: ${/** @type {HTMLElement} */ (advanced.element()).offsetLeft}px`,
    );
  });
});

it('follows a tab selected from code', async () => {
  const onChange = vi.fn();
  /** @type {ComponentProps<typeof TabListFixture>} */
  const props = $state({ selected: 'general', onChange });
  const activated = whenActivated();
  const screen = await render(TabListFixture, props);

  await activated;

  const general = screen.getByRole('tab', { name: 'General' });
  const advanced = screen.getByRole('tab', { name: 'Advanced' });
  const generalPanel = /** @type {HTMLElement} */ (document.getElementById('panel-general'));
  const advancedPanel = /** @type {HTMLElement} */ (document.getElementById('panel-advanced'));
  const indicator = /** @type {HTMLElement} */ (screen.container.querySelector('.indicator'));

  await vi.waitFor(() => {
    expect(indicator.getAttribute('style')).toContain(
      `left: ${/** @type {HTMLElement} */ (general.element()).offsetLeft}px`,
    );
  });

  props.selected = 'advanced';
  await expect.element(advanced).toHaveAttribute('aria-selected', 'true');
  await vi.waitFor(() => {
    expect(advancedPanel.inert).toBe(false);
  });
  expect(advancedPanel.getAttribute('aria-hidden')).toBe('false');
  expect(generalPanel.inert).toBe(true);
  expect(generalPanel.getAttribute('aria-hidden')).toBe('true');
  await expect.element(advanced).toHaveAttribute('tabindex', '0');
  await expect.element(general).toHaveAttribute('tabindex', '-1');
  await vi.waitFor(() => {
    expect(indicator.getAttribute('style')).toContain(
      `left: ${/** @type {HTMLElement} */ (advanced.element()).offsetLeft}px`,
    );
  });
  // Nothing was chosen by the user
  expect(onChange).not.toHaveBeenCalled();
});

it('moves the indicator when tabs are added, resized or removed', async () => {
  const activated = whenActivated();
  const screen = await render(TabListFixture);

  await activated;

  const tab = /** @type {HTMLElement} */ (screen.getByRole('tab', { name: 'General' }).element());
  const indicator = /** @type {HTMLElement} */ (screen.container.querySelector('.indicator'));

  /**
   * Wait until the indicator is over the selected tab.
   * @returns {Promise<void>} Resolved once it is.
   */
  const followed = () =>
    vi.waitFor(() => {
      expect(indicator.style.left).toBe(`${tab.offsetLeft}px`);
    });

  await followed();

  const added = /** @type {HTMLElement} */ (tab.cloneNode(true));

  added.setAttribute('aria-selected', 'false');
  tab.before(added);
  await followed();
  // Only the tab’s own size changes, not the list’s
  added.style.width = '300px';
  await followed();
  added.remove();
  await followed();
});

it('leaves the indicator unstyled without a selected tab', async () => {
  const requestAnimationFrame = vi.spyOn(globalThis, 'requestAnimationFrame');
  const screen = await render(TabList, { ariaLabel: 'Settings', children: text('child') });
  const indicator = /** @type {HTMLElement} */ (screen.container.querySelector('.indicator'));

  // Wait for the initial resize observation, and then the indicator update it schedules
  await vi.waitFor(() => {
    expect(requestAnimationFrame).toHaveBeenCalled();
  });
  await new Promise((resolve) => {
    globalThis.requestAnimationFrame(resolve);
  });
  expect(indicator.hasAttribute('style')).toBe(false);
  requestAnimationFrame.mockRestore();
});
