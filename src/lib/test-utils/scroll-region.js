/**
 * Tests shared by the components with a scrollable area, `<Dialog>` and `<Drawer>`.
 */

import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import { getDialog, waitForOpen } from './dialog.js';
import { html } from './snippets.js';

/**
 * @import { Component } from 'svelte';
 */

const title = 'Terms';
const tallText = '<p style="height: 2000px">Text</p>';

/**
 * Define the tests that check the scrollable area of a component can be scrolled with the keyboard.
 * @param {Component<any>} component `<Dialog>` or `<Drawer>`.
 * @param {string} selector CSS selector of the scrollable area.
 */
export const testScrollRegion = (component, selector) => {
  describe('scrollable area', () => {
    /**
     * Get the scrollable area.
     * @returns {HTMLElement} Element.
     */
    const getArea = () => /** @type {HTMLElement} */ (getDialog()?.querySelector(selector));

    /**
     * Open the component with the given props, and wait until the area has been checked.
     * @param {Record<string, any>} props Props.
     */
    const open = async (props) => {
      await render(component, { open: true, title, ...props });
      await waitForOpen();
      // Also let the component put the focus where it wants
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
    };

    it('is a named tab stop when it only holds text', async () => {
      await open({ children: html(tallText) });

      const dialog = /** @type {HTMLDialogElement} */ (getDialog());
      const area = getArea();

      await vi.waitFor(() => {
        expect(area.getAttribute('tabindex')).toBe('0');
      });
      expect(area.getAttribute('role')).toBe('group');
      expect(area.getAttribute('aria-labelledby')).toBe(dialog.querySelector('.title')?.id);
      expect(area.hasAttribute('aria-label')).toBe(false);

      // Move the focus with the keyboard, which shows the focus ring
      dialog.focus();

      for (let i = 0; i < 3 && document.activeElement !== area; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await userEvent.keyboard('{Tab}');
      }

      expect(document.activeElement).toBe(area);

      const { outlineColor, outlineOffset, outlineWidth } = getComputedStyle(area);

      expect(outlineColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(outlineWidth).toBe('2px');
      // Drawn inside, because the content of the dialog clips anything outside
      expect(outlineOffset).toBe('-2px');

      // Scrolling an area that has the focus is up to the browser. Don’t press a key to see it
      // happen: that’s animated, and WebKit on Linux can stop rendering while a dialog is open
      area.style.scrollBehavior = 'auto';
      area.scrollTop = 100;
      expect(area.scrollTop).toBe(100);
    });

    it('is named after the title with a custom header', async () => {
      await open({ header: html('<h2>Custom</h2>'), children: html(tallText) });
      await vi.waitFor(() => {
        expect(getArea().getAttribute('aria-label')).toBe(title);
      });
      expect(getArea().hasAttribute('aria-labelledby')).toBe(false);
    });

    it.each([
      ['it holds a control', `<div>${tallText}<button>Control</button></div>`, true],
      ['the content fits', '<p>Text</p>', false],
    ])('is not a tab stop when %s', async (_condition, markup, overflowing) => {
      await open({ children: html(markup) });

      const area = getArea();

      expect(area.scrollHeight > area.clientHeight).toBe(overflowing);
      expect(area.getAttribute('role')).toBe('none');
      expect(area.hasAttribute('tabindex')).toBe(false);
      expect(area.hasAttribute('aria-labelledby')).toBe(false);
    });
  });
};
