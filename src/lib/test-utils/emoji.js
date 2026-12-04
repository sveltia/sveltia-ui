/**
 * Helpers for tests involving the emoji autocomplete, which loads its data the first time a
 * shortcode is typed. The browser setup serves the data from this package and loads it up front, so
 * most tests see the suggestions right away; these help a test cover the wait for the data, and put
 * things back afterwards.
 */

import { vi } from 'vitest';
import { loadEmojiList, resetEmojiList } from '../components/emoji/emoji.js';
import { setEmojiDataLoader } from '../components/emoji/loader.js';

/**
 * Load the emoji data from this package rather than the CDN, as `@sveltia/ui/self-hosted` does.
 * @returns {Promise<{ EMOJI_DATA: string }>} Module.
 */
export const loadLocalEmojiData = () => import('../components/emoji/generated.js');

/**
 * Serve the emoji data from this package, and load it. Call this after a test that has changed the
 * loader, e.g. In `afterEach`, so the next test starts with the data in place.
 * @returns {Promise<void>} Promise resolved once the data is loaded.
 */
export const restoreEmojiData = async () => {
  setEmojiDataLoader(loadLocalEmojiData);
  await loadEmojiList();
};

/**
 * Forget the loaded emoji data, and serve it with the given loader from now on, so the next
 * shortcode loads it again.
 * @param {() => Promise<{ EMOJI_DATA: string }>} [loader] Loader. Defaults to
 * {@link loadLocalEmojiData}, wrapped in a mock so the calls can be counted.
 * @returns {import('vitest').Mock} The loader, as a mock.
 */
export const useEmojiDataLoader = (loader = loadLocalEmojiData) => {
  const mock = /** @type {import('vitest').Mock} */ (
    vi.isMockFunction(loader) ? loader : vi.fn(loader)
  );

  resetEmojiList();
  setEmojiDataLoader(/** @type {any} */ (mock));

  return mock;
};

/**
 * Forget the loaded emoji data, and serve it with a loader that holds it back until `release()` is
 * called, so a test can act while the data is on its way.
 * @returns {{ loader: import('vitest').Mock, release: () => Promise<void> }} The loader, as a
 * mock, and a function releasing the data, which resolves once the list is loaded.
 */
export const deferEmojiData = () => {
  /**
   * Let the held-back data through.
   * @type {() => void}
   */
  let open = () => {};

  const gate = new Promise((resolve) => {
    /**
     * Resolve the gate.
     */
    open = () => {
      resolve(undefined);
    };
  });

  const loader = useEmojiDataLoader(
    /**
     * Load the data once it’s let through.
     * @returns {Promise<{ EMOJI_DATA: string }>} Module.
     */
    async () => {
      await gate;

      return loadLocalEmojiData();
    },
  );

  return {
    loader,
    /**
     * Let the data through.
     * @returns {Promise<void>} Promise resolved once the list is loaded.
     */
    release: async () => {
      open();
      await loadEmojiList();
    },
  };
};
