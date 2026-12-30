import { sleep } from '@sveltia/utils/misc';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { html } from '../../test-utils/snippets.js';
import SpreadPropsFixture from '../../test-utils/spread-props-fixture.test.svelte';
import PopupFixture from './popup-fixture.test.svelte';
import Popup from './popup.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Get the popup content element.
 * @returns {HTMLElement | null} Element.
 */
const getContent = () => document.querySelector('dialog.popup .content');

/**
 * Render the fixture and open the popup through its anchor, the way a user does. The popup can’t
 * start out open: the prop is synced from the popup service, which starts closed, as soon as the
 * anchor is available.
 * @param {ComponentProps<typeof PopupFixture>} props Props.
 * @returns {Promise<Awaited<ReturnType<typeof render<typeof PopupFixture>>>>} Rendered fixture.
 */
const renderOpen = async (props) => {
  const screen = await render(PopupFixture, props);

  await screen.getByRole('button', { name: 'Anchor' }).click();
  await vi.waitFor(() => {
    expect(getContent()?.checkVisibility()).toBe(true);
  });

  return screen;
};

describe('Popup', () => {
  it('opens when the anchor is clicked, and closes when clicked again', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false });
    const screen = await render(PopupFixture, props);
    const anchor = screen.getByRole('button', { name: 'Anchor' });

    expect(getContent()).toBeNull();
    await expect.element(anchor).toHaveAttribute('aria-expanded', 'false');
    await anchor.click();
    await expect.element(anchor).toHaveAttribute('aria-expanded', 'true');
    expect(props.open).toBe(true);
    await vi.waitFor(() => {
      expect(getContent()?.checkVisibility()).toBe(true);
    });

    const content = /** @type {HTMLElement} */ (getContent());

    // Positioned by the popup service once the content is in the DOM tree
    await vi.waitFor(() => {
      expect(content.style.inset).not.toBe('');
    });
    expect(content.classList.contains('menu')).toBe(true);
    // The anchor points at the content, which is what identifies the popup
    expect(content.id).toBeTruthy();
    expect(anchor.element().getAttribute('aria-controls')).toBe(content.id);

    // The modal backdrop covers the anchor while the popup is open, so a real click would land on
    // the backdrop; the anchor’s own toggle is what a keyboard activation goes through
    /** @type {HTMLElement} */ (anchor.element()).click();
    await vi.waitFor(() => {
      expect(props.open).toBe(false);
    });
    await vi.waitFor(() => {
      expect(getContent()).toBeNull();
    });
    await expect.element(anchor).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens and closes through the bound prop', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false });

    await render(PopupFixture, props);
    props.open = true;
    await vi.waitFor(() => {
      expect(getContent()?.checkVisibility()).toBe(true);
    });
    props.open = false;
    await vi.waitFor(() => {
      expect(getContent()).toBeNull();
    });
  });

  it('still moves the focus into the content after the props spread onto it have changed', async () => {
    const anchor = document.createElement('button');

    anchor.textContent = 'Anchor';
    anchor.setAttribute('aria-haspopup', 'menu');
    document.body.append(anchor);
    onTestFinished(() => anchor.remove());

    const fixture = $state({
      component: Popup,
      /** @type {Record<string, any>} */
      attrs: {
        anchor,
        children: html(
          '<div role="menu" tabindex="-1"><div role="menuitem" tabindex="0">A</div></div>',
        ),
      },
    });

    await render(SpreadPropsFixture, fixture);
    anchor.click();
    await vi.waitFor(() => {
      expect(getContent()?.checkVisibility()).toBe(true);
    });
    anchor.click();
    await vi.waitFor(() => {
      expect(getContent()?.checkVisibility()).toBeFalsy();
    });

    // The focus is moved within the content element, which a new spread must not take away
    fixture.attrs = { ...fixture.attrs, position: 'bottom-right' };
    anchor.click();
    await vi.waitFor(() => {
      expect(document.activeElement?.getAttribute('role')).toBe('menuitem');
    });
  });

  it('moves the focus to the tab stop within the content', async () => {
    const onOpen = vi.fn();
    const screen = await render(PopupFixture, { onOpen });

    await screen.getByRole('button', { name: 'Anchor' }).click();
    await vi.waitFor(() => {
      expect(onOpen).toHaveBeenCalledOnce();
    });
    await vi.waitFor(() => {
      expect(document.activeElement?.classList.contains('item')).toBe(true);
    });
  });

  it('focuses a control in the tab order right away, so the keys typed next reach it', async () => {
    const onOpen = vi.fn();
    const screen = await render(PopupFixture, { onOpen, withSearch: true });

    await screen.getByRole('button', { name: 'Anchor' }).click();
    await vi.waitFor(() => {
      expect(onOpen).toHaveBeenCalledOnce();
    });
    // Type straight away, as a user can within the 100 ms a composite widget takes to set up
    await userEvent.keyboard('abc');
    expect(document.activeElement?.classList.contains('search')).toBe(true);
    expect(/** @type {HTMLInputElement} */ (document.activeElement).value).toBe('abc');
  });

  it('waits for a composite widget to put an item in the tab order', async () => {
    const screen = await render(PopupFixture, { lateTabStop: true });

    await screen.getByRole('button', { name: 'Anchor' }).click();
    await vi.waitFor(() => {
      expect(document.activeElement?.classList.contains('item')).toBe(true);
    });
  });

  it('waits for a tab stop that can take the focus, skipping one that can’t', async () => {
    const screen = await render(PopupFixture, { hiddenTabStop: true });

    await screen.getByRole('button', { name: 'Anchor' }).click();
    await vi.waitFor(() => {
      expect(document.activeElement?.classList.contains('item')).toBe(true);
    });
  });

  it('leaves the focus where the user has moved it within the content meanwhile', async () => {
    const onOpen = vi.fn();
    const screen = await render(PopupFixture, { onOpen, lateTabStop: true });

    await screen.getByRole('button', { name: 'Anchor' }).click();
    await vi.waitFor(() => {
      expect(onOpen).toHaveBeenCalledOnce();
    });

    const other = /** @type {HTMLElement} */ (document.querySelector('dialog.popup .other'));

    other.focus();
    await sleep(200);
    expect(document.activeElement).toBe(other);
  });

  it('focuses the content itself when it has no focusable element', async () => {
    const screen = await render(PopupFixture, { withTabStop: false });

    await screen.getByRole('button', { name: 'Anchor' }).click();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(getContent());
    });
    expect(getContent()?.tabIndex).toBe(-1);
  });

  it('reports whether the content is hovered', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false, hovered: false });

    await renderOpen(props);

    const content = /** @type {HTMLElement} */ (getContent());

    content.dispatchEvent(new MouseEvent('mouseenter'));
    expect(props.hovered).toBe(true);
    content.dispatchEvent(new MouseEvent('mouseleave'));
    expect(props.hovered).toBe(false);
  });

  it('closes when the backdrop is clicked', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false });

    await renderOpen(props);
    /** @type {HTMLDialogElement} */ (
      /** @type {HTMLElement} */ (getContent()).closest('dialog')
    ).click();
    await vi.waitFor(() => {
      expect(props.open).toBe(false);
    });
  });

  it('closes with the Escape key', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false });

    await renderOpen(props);
    getContent()
      ?.closest('dialog')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => {
      expect(props.open).toBe(false);
    });
  });

  it('closes when a menu item within the content is clicked', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false });
    const screen = await renderOpen(props);

    await screen.getByRole('menuitem', { name: 'Item' }).click();
    await vi.waitFor(() => {
      expect(props.open).toBe(false);
    });
  });

  it('shows the backdrop on demand', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false, showBackdrop: true });

    await renderOpen(props);
    expect(getContent()?.closest('dialog')?.classList.contains('backdrop')).toBe(true);
  });

  it('does without a content type when the anchor declares none', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false, hasPopup: false });

    await renderOpen(props);
    expect(getContent()?.classList.contains('menu')).toBe(false);
    expect(getContent()?.classList.contains('undefined')).toBe(false);
  });

  it('does not mark the content as touch-optimized on a device with a fine pointer', async () => {
    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false, touchOptimized: true });

    await renderOpen(props);
    expect(getContent()?.classList.contains('touch')).toBe(false);
    expect(getContent()?.closest('dialog')?.classList.contains('backdrop')).toBe(false);
  });

  it('marks the content as touch-optimized on a coarse pointer device', async () => {
    const matchMedia = vi.spyOn(window, 'matchMedia');

    matchMedia.mockImplementation(
      (query) =>
        /** @type {MediaQueryList} */ (
          /** @type {unknown} */ ({
            matches: query.includes('coarse'),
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

    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false, touchOptimized: true });

    await renderOpen(props);
    expect(getContent()?.classList.contains('touch')).toBe(true);
    expect(getContent()?.closest('dialog')?.classList.contains('backdrop')).toBe(true);
    matchMedia.mockRestore();
  });

  it('follows a base element and position given or changed after the anchor is available', async () => {
    const base = document.createElement('div');

    base.style.cssText = 'position: fixed; top: 100px; left: 10px; width: 300px; height: 20px';
    document.body.append(base);
    onTestFinished(() => base.remove());

    /** @type {ComponentProps<typeof PopupFixture>} */
    const props = $state({ open: false, positionBaseElement: undefined });

    await render(PopupFixture, props);
    // As with `bind:this`, the element isn’t there yet when the popup is set up
    props.positionBaseElement = base;
    await userEvent.click(page.getByRole('button', { name: 'Anchor' }));
    await vi.waitFor(() => {
      expect(getContent()?.style.minWidth).toBe('300px');
    });

    // Changes are followed while open
    base.style.width = '200px';
    await vi.waitFor(() => {
      expect(getContent()?.style.minWidth).toBe('200px');
    });

    const { inset } = /** @type {HTMLElement} */ (getContent()).style;

    props.position = 'bottom-right';
    await vi.waitFor(() => {
      expect(getContent()?.style.inset).not.toBe(inset);
    });
    props.positionBaseElement = undefined;
    await vi.waitFor(() => {
      expect(getContent()?.style.minWidth).not.toBe('200px');
    });
  });
});
