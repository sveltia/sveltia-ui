import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { html, text } from '../../test-utils/snippets.js';
import { getUserSelect } from '../../test-utils/styles.js';
import AppShell from './app-shell.svelte';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.autoTheming;
  delete document.documentElement.dataset.env;
});

it('renders the shell with the orientation class and children', async () => {
  const screen = await render(AppShell, { orientation: 'vertical', children: text('App') });
  const shell = screen.container.querySelector('.sui.app-shell');

  expect(shell?.classList.contains('vertical')).toBe(true);
  expect(shell?.textContent).toContain('App');
});

it('applies the theme matching the color scheme preference', async () => {
  const matchMedia = vi.spyOn(window, 'matchMedia');

  matchMedia.mockImplementation(
    (query) =>
      /** @type {MediaQueryList} */ (
        /** @type {unknown} */ ({
          matches: query.includes('dark'),
          media: query,
          /**
           * Ignore listeners.
           */
          addEventListener: () => {},
          /**
           * Ignore listeners.
           */
          removeEventListener: () => {},
        })
      ),
  );

  await render(AppShell);
  expect(document.documentElement.dataset.theme).toBe('dark');
  matchMedia.mockRestore();
});

it('leaves the theme alone when auto theming is disabled', async () => {
  document.documentElement.dataset.autoTheming = 'false';
  document.documentElement.dataset.theme = 'custom';
  await render(AppShell);
  expect(document.documentElement.dataset.theme).toBe('custom');
});

it('shows the font loader for a second', async () => {
  const screen = await render(AppShell);

  expect(screen.container.querySelector('.font-loader')).not.toBeNull();
  await vi.advanceTimersByTimeAsync(1000);
  expect(screen.container.querySelector('.font-loader')).toBeNull();
});

it('suppresses the context menu except on text fields', async () => {
  const screen = await render(AppShell, {
    children: text('App'),
  });

  const shell = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.app-shell'));
  const input = document.createElement('input');

  shell.appendChild(input);

  const onShell = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  const onInput = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

  shell.dispatchEvent(onShell);
  input.dispatchEvent(onInput);
  expect(onShell.defaultPrevented).toBe(true);
  expect(onInput.defaultPrevented).toBe(false);
});

it('prevents the browser from opening dropped files', async () => {
  const screen = await render(AppShell);
  const shell = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.app-shell'));
  const dragover = new DragEvent('dragover', { bubbles: true, cancelable: true });
  const drop = new DragEvent('drop', { bubbles: true, cancelable: true });

  shell.dispatchEvent(dragover);
  shell.dispatchEvent(drop);
  expect(dragover.defaultPrevented).toBe(true);
  expect(drop.defaultPrevented).toBe(true);
});

it('lets text opt back in to selection, except for the controls in it', async () => {
  const screen = await render(AppShell, {
    children: html(`
      <div>
        <p class="outside">Outside</p>
        <div class="selectable-text">
          <p class="message"><span class="icon" aria-hidden="true">error</span> Message</p>
          <button type="button">Button</button>
          <div role="listbox" style="cursor: pointer">
            <div role="option" class="option">Option</div>
          </div>
          <button type="button" class="own">Own</button>
          <p class="disabled">Disabled</p>
        </div>
      </div>
    `),
  });

  const style = document.createElement('style');

  // A component’s own style, with the specificity of a single class
  style.textContent = '.own { user-select: text; -webkit-user-select: text; cursor: pointer; }';
  document.head.append(style);
  onTestFinished(() => {
    style.remove();
  });

  /**
   * Get an element in the shell.
   * @param {string} selector Selector.
   * @returns {HTMLElement} Element.
   */
  const get = (selector) =>
    /** @type {HTMLElement} */ (screen.container.querySelector(`.app-shell ${selector}`));

  expect(getUserSelect(get('.outside'))).toBe('none');
  expect(getUserSelect(get('.message'))).toBe('text');
  expect(getComputedStyle(get('.message')).cursor).toBe('auto');
  expect(getUserSelect(get('button'))).toBe('none');
  // A decoration like the ligature name of an icon stays out of the copied text
  expect(getUserSelect(get('.icon'))).toBe('none');
  // An item inherits from its container widget, its cursor included
  expect(getUserSelect(get('.option'))).toBe('none');
  expect(getComputedStyle(get('.option')).cursor).toBe('pointer');
  // The exclusion has no specificity, so the component’s own style wins
  expect(getUserSelect(get('.own'))).toBe('text');
  expect(getComputedStyle(get('.own')).cursor).toBe('pointer');
  // Disabled text stays unselectable
  expect(getUserSelect(get('.disabled'))).toBe('none');
});

it('allows the context menu of a long press on selectable text, to select it', async () => {
  const screen = await render(AppShell, {
    children: html('<div><p class="selectable-text">Saved</p><p class="label">Label</p></div>'),
  });

  /**
   * Dispatch a `contextmenu` event as a long press on a touch screen fires it.
   * @param {string} selector Selector of the target.
   * @returns {boolean} Whether the event was cancelled.
   */
  const longPress = (selector) => {
    const event = new PointerEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      pointerType: 'touch',
    });

    screen.container.querySelector(selector)?.dispatchEvent(event);

    return event.defaultPrevented;
  };

  expect(longPress('.selectable-text')).toBe(false);
  expect(longPress('.label')).toBe(true);
});
