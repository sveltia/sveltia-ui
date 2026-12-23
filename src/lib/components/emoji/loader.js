import { getUiAssetURL } from '../../services/cdn.js';

/**
 * Get the URL of the emoji data published with this package, `generated.js` in this directory,
 * which has no imports of its own, so it loads from a CDN as it is.
 * @returns {string} URL.
 */
export const getEmojiDataURL = () => getUiAssetURL('dist/src/components/emoji/generated.js');

/**
 * Loader in effect. The data is fetched from a CDN the first time an emoji shortcode is typed by
 * default, so that the 47 KB list, most of which nobody ever searches, stays out of the consumer’s
 * bundle.
 * @type {() => Promise<{ EMOJI_DATA: string }>}
 */
let loader = async () => import(/* @vite-ignore */ getEmojiDataURL());

/**
 * Override how the emoji autocomplete obtains its data, for instance to serve it from the app
 * rather than fetch it from a CDN, which `setupSelfHostedAssets()` from `@sveltia/ui/self-hosted`
 * does along with the other assets.
 * @param {() => Promise<{ EMOJI_DATA: string }>} newLoader Function resolving to a module that
 * exports the data as `EMOJI_DATA`. Call this before the first shortcode is typed: the data is only
 * loaded once.
 */
export const setEmojiDataLoader = (newLoader) => {
  loader = newLoader;
};

/**
 * Get the loader currently in effect.
 * @returns {() => Promise<{ EMOJI_DATA: string }>} Loader.
 */
export const getEmojiDataLoader = () => loader;
