import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchScrollRegion } from './scroll-region.svelte.js';

/** @type {(() => void) | void} */
let stop;

afterEach(() => {
  stop?.();
  stop = undefined;
});

/**
 * Render a scrollable area 100 pixels high with the given content, and watch it.
 * @param {string} markup Content.
 * @returns {{ element: HTMLElement, onCheck: import('vitest').Mock }} Area and the function called
 * with the result of each check, which also makes the area focusable accordingly.
 */
const watch = (markup) => {
  const element = document.createElement('div');

  const onCheck = vi.fn((/** @type {boolean} */ focusable) => {
    element.toggleAttribute('tabindex', focusable);

    if (focusable) {
      element.tabIndex = 0;
    }
  });

  element.style.cssText = 'width: 200px; height: 100px; overflow: auto;';
  element.innerHTML = markup;
  document.body.append(element);
  stop = watchScrollRegion(onCheck)(element);

  return { element, onCheck };
};

/**
 * Wait for the result of the last check to be the given one.
 * @param {import('vitest').Mock} onCheck Function called with the results.
 * @param {boolean} expected Expected result.
 */
const waitForResult = async (onCheck, expected) => {
  await vi.waitFor(() => {
    expect(onCheck).toHaveBeenLastCalledWith(expected);
  });
};

const tall = '<p style="height: 500px">Text</p>';

describe('watchScrollRegion', () => {
  it.each([
    ['text', tall],
    ['overflowing sideways', '<p style="width: 500px">Text</p>'],
    ['an element out of the tab order', `${tall}<div tabindex="-1"></div>`],
    ['a disabled button', `${tall}<button disabled></button>`],
    ['a button disabled with ARIA', `${tall}<button aria-disabled="true"></button>`],
    ['a button in an inert element', `${tall}<div inert><button></button></div>`],
    ['a button that’s not rendered', `${tall}<button style="display: none"></button>`],
    ['an invisible button', `${tall}<button style="visibility: hidden"></button>`],
    ['a hidden input', `${tall}<input type="hidden">`],
    ['a link without a target', `${tall}<a>Link</a>`],
  ])('has to be focusable with nothing to focus: %s', async (_name, markup) => {
    const { onCheck } = watch(markup);

    await waitForResult(onCheck, true);
  });

  it.each([
    ['a link', `${tall}<a href="#top">Link</a>`],
    ['an input', `${tall}<input>`],
    ['a custom widget', `${tall}<div tabindex="0"></div>`],
    ['editable content', `${tall}<div contenteditable="true"></div>`],
    ['content that fits', '<p style="height: 20px; margin: 0">Text</p>'],
    ['content a fraction of a pixel too high', '<p style="height: 100.6px; margin: 0">Text</p>'],
  ])('doesn’t have to be focusable with %s', async (_name, markup) => {
    const { onCheck } = watch(markup);

    await waitForResult(onCheck, false);
  });

  it('doesn’t have to be focusable when the overflow can’t be scrolled', async () => {
    const { element, onCheck } = watch(tall);

    element.style.overflow = 'hidden';
    await waitForResult(onCheck, false);
  });

  it('disregards an inert ancestor', async () => {
    const { onCheck } = watch(`${tall}<button>Control</button>`);

    document.body.inert = true;
    await waitForResult(onCheck, false);
  });

  it('is checked right away, without waiting for a frame the browser may hold back', () => {
    const requestFrame = vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(1);
    const { onCheck } = watch(tall);

    expect(onCheck).toHaveBeenCalledExactlyOnceWith(true);
    requestFrame.mockRestore();
  });

  it('checks again when the size changes', async () => {
    // The content can be in a wrapper that has no size of its own to observe
    const { element, onCheck } = watch(
      '<div style="display: contents"><p style="height: 50px; margin: 0">Text</p></div>',
    );

    const content = /** @type {HTMLElement} */ (element.querySelector('p'));

    await waitForResult(onCheck, false);
    content.style.height = '500px';
    await waitForResult(onCheck, true);
    element.style.height = '600px';
    await waitForResult(onCheck, false);
  });

  it('checks again when the content changes', async () => {
    const { element, onCheck } = watch('');

    await waitForResult(onCheck, false);
    element.innerHTML = tall;
    await waitForResult(onCheck, true);

    const button = document.createElement('button');

    element.append(button);
    await waitForResult(onCheck, false);
    button.disabled = true;
    await waitForResult(onCheck, true);

    // An element added later is observed as well
    element.innerHTML = '<p style="height: 50px; margin: 0">Text</p>';
    await waitForResult(onCheck, false);
    /** @type {HTMLElement} */ (element.firstElementChild).style.height = '500px';
    await waitForResult(onCheck, true);
  });

  it.each([
    ['class', 'concealed'],
    ['style', 'visibility: hidden'],
  ])('checks again when a control is hidden with its %s', async (attribute, value) => {
    const { element, onCheck } = watch(
      `<style>.concealed { visibility: hidden }</style>${tall}<button>Control</button>`,
    );

    const button = /** @type {HTMLElement} */ (element.querySelector('button'));

    await waitForResult(onCheck, false);
    button.setAttribute(attribute, value);
    await waitForResult(onCheck, true);
    button.removeAttribute(attribute);
    await waitForResult(onCheck, false);
  });

  it('checks again when a font has been loaded, which can make bare text grow', async () => {
    const { element, onCheck } = watch('Text');
    const style = document.createElement('style');

    await waitForResult(onCheck, false);
    // A style sheet outside the area changes the size of the text but not of any element
    element.id = 'area';
    style.textContent = '#area { font-size: 200px }';
    document.body.append(style);
    document.fonts.dispatchEvent(new Event('loadingdone'));
    await waitForResult(onCheck, true);
  });

  it('stays focusable while the window is inactive', async () => {
    const { element, onCheck } = watch(tall);

    await waitForResult(onCheck, true);
    element.focus();
    // `:focus` doesn’t match in an inactive window, though the element is still the active one
    vi.spyOn(element, 'matches').mockReturnValue(false);
    element.innerHTML = '';
    onCheck.mockClear();
    element.dispatchEvent(new FocusEvent('blur'));
    await waitForResult(onCheck, true);
    expect(document.activeElement).toBe(element);
  });

  it('stays focusable until it loses the focus', async () => {
    const { element, onCheck } = watch(tall);

    await waitForResult(onCheck, true);
    element.focus();
    onCheck.mockClear();
    element.innerHTML = '<button>Control</button>';
    await waitForResult(onCheck, true);
    expect(document.activeElement).toBe(element);

    element.querySelector('button')?.focus();
    await waitForResult(onCheck, false);
  });

  it('cancels a pending check when stopped', async () => {
    const { element, onCheck } = watch(tall);

    await waitForResult(onCheck, true);
    onCheck.mockClear();
    element.dispatchEvent(new FocusEvent('blur'));
    stop?.();
    stop = undefined;
    element.innerHTML = '';
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(onCheck).not.toHaveBeenCalled();
  });
});
