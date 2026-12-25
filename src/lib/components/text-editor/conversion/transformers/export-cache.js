/**
 * Remembering what was found out about the content while it’s exported, so the same nodes aren’t
 * looked at again for each of their siblings.
 */

/**
 * Results for the content being exported, if any.
 * @type {Map<string, any> | undefined}
 */
let cache;

/**
 * Kind of a cached result, which starts its key, so results of different kinds never share one:
 * - `abbreviation`: whether the line a node is on is an abbreviation definition.
 * - `address`: whether a block has a web address or an editor component.
 * - `bracket`: whether the Markdown of an editor component ends with a bracket.
 * - `column`: the column of the list item a paragraph below a list is part of.
 * - `format`: whether a format can end on one side of an inline node.
 * - `html`: whether the document has raw HTML.
 * - `liquid`: whether a text node is a part of a link with Liquid code.
 * - `list`: the block before a paragraph and any other indented ones, which can be a list.
 * @typedef {'abbreviation' | 'address' | 'bracket' | 'column' | 'format' | 'html' | 'liquid' |
 * 'list'} CacheKind
 */

/**
 * Get the key of a cached result.
 * @param {CacheKind} kind Kind of the result.
 * @param {...(string | number)} parts What the result is about, like the key of a node.
 * @returns {string} Key.
 */
export const getCacheKey = (kind, ...parts) => [kind, ...parts].join(' ');

/**
 * Run an export with a cache. The content can’t be changed by the export.
 * @template T
 * @param {() => T} callback Function that runs the export.
 * @returns {T} Result of the function.
 */
export const withExportCache = (callback) => {
  const previousCache = cache;

  cache = new Map();

  try {
    return callback();
  } finally {
    cache = previousCache;
  }
};

/**
 * Get a result for the content being exported.
 * @param {string} key Key.
 * @returns {any} Result, or `undefined` if there’s none yet.
 */
export const getCachedResult = (key) => cache?.get(key);

/**
 * Remember a result while the content is exported.
 * @template T
 * @param {string} key Key.
 * @param {T} result Result.
 * @returns {T} The same result.
 */
export const cacheResult = (key, result) => {
  cache?.set(key, result);

  return result;
};

/**
 * Get a result for the content being exported, or find it out if there’s none yet.
 * @template T
 * @param {string} key Key.
 * @param {() => T} compute Function to find out the result.
 * @returns {T} Result.
 */
export const getOrCacheResult = (key, compute) =>
  getCachedResult(key) ?? cacheResult(key, compute());
