import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followRoot, followWindow } from './floating-button.js';

/**
 * @import { LexicalEditor } from 'lexical';
 */

describe('followRoot', () => {
  const observe = vi.fn();
  const disconnect = vi.fn();
  /** @type {() => void} */
  let resize;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      // eslint-disable-next-line jsdoc/require-jsdoc
      class {
        /**
         * Keep the callback to call it from the test.
         * @param {() => void} callback Callback.
         */
        constructor(callback) {
          resize = callback;
        }

        observe = observe;

        disconnect = disconnect;
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  /**
   * Create a stand-in for the editor, which hands the root listener to the test.
   * @returns {{ editor: LexicalEditor, unregister: import('vitest').Mock, setRoot:
   * (root: HTMLElement | null) => (() => void) | undefined }} Stand-in.
   */
  const createEditor = () => {
    /** @type {any} */
    let listener;
    const unregister = vi.fn();

    const editor = /** @type {any} */ ({
      // eslint-disable-next-line jsdoc/require-jsdoc
      registerRootListener: (/** @type {any} */ callback) => {
        listener = callback;

        return unregister;
      },
    });

    // eslint-disable-next-line jsdoc/require-jsdoc
    return { editor, unregister, setRoot: (root) => listener(root) };
  };

  it('follows the size of the root and the scrolling within it, until cleaned up', () => {
    const { editor, unregister, setRoot } = createEditor();
    const onResize = vi.fn();
    const onScroll = vi.fn();
    const root = document.createElement('div');
    const child = root.appendChild(document.createElement('div'));

    expect(followRoot(editor, onResize, onScroll)).toBe(unregister);

    const cleanUp = setRoot(root);

    expect(observe).toHaveBeenCalledWith(root);

    resize();
    expect(onResize).toHaveBeenCalledOnce();

    // Scroll events don’t bubble, so those of the content are only seen while capturing
    child.dispatchEvent(new Event('scroll'));
    expect(onScroll).toHaveBeenCalledOnce();

    cleanUp?.();
    child.dispatchEvent(new Event('scroll'));
    expect(onScroll).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('does nothing without a root', () => {
    const { editor, setRoot } = createEditor();

    followRoot(editor, vi.fn(), vi.fn());

    expect(setRoot(null)).toBeUndefined();
    expect(observe).not.toHaveBeenCalled();
  });
});

describe('followWindow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows the window size, and checks the focus once it has settled', () => {
    const onResize = vi.fn();
    const checkFocus = vi.fn();
    const cleanUp = followWindow(onResize, checkFocus);

    window.dispatchEvent(new Event('resize'));
    expect(onResize).toHaveBeenCalledOnce();

    document.body.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(checkFocus).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(checkFocus).toHaveBeenCalledOnce();

    cleanUp();
  });

  it('stops listening and drops a pending focus check when cleaned up', () => {
    const onResize = vi.fn();
    const checkFocus = vi.fn();
    const cleanUp = followWindow(onResize, checkFocus);

    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    cleanUp();
    window.dispatchEvent(new Event('resize'));
    document.body.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    vi.runAllTimers();

    expect(onResize).not.toHaveBeenCalled();
    expect(checkFocus).not.toHaveBeenCalled();
  });
});
