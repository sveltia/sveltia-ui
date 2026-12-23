import { UI_VERSION } from './version.js';

/**
 * Base URL of this package on the CDN that the files it doesn’t bundle are fetched from by
 * default, e.g. The prebuilt Shiki engine and the emoji data.
 */
export const UI_CDN_BASE_URL = 'https://unpkg.com/@sveltia/ui';

/**
 * Get the URL of a file published with this package on the CDN, pinned to this version, so it
 * always matches the code fetching it.
 * @param {string} path Path of the file within the package, e.g. `dist/src/shiki-engine.js`.
 * @returns {string} URL.
 */
export const getUiAssetURL = (path) => `${UI_CDN_BASE_URL}@${UI_VERSION}/${path}`;
