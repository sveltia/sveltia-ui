/**
 * Finding the HTML elements that are open at a line, as kramdown reads them.
 */

import { TAG_SOURCE, VOID_ELEMENTS } from './html-elements.js';

/**
 * Regular expression to match a comment or a tag; see {@link TAG_SOURCE}.
 */
const TAG_REGEX = new RegExp(`<!--[^]*?-->|${TAG_SOURCE}`, 'gi');
/**
 * Regular expression to match the start of a comment or raw text of kramdown.
 */
const EXTENSION_START_REGEX = /^\{::(?:comment|nomarkdown)\b[^}/]*\}/;
/**
 * Regular expression to match the end of a comment or raw text of kramdown.
 */
const EXTENSION_END_REGEX = /^\{:\/\w*\}/;

/**
 * Create a reader that finds the HTML elements, and the comments and the raw text of kramdown, that
 * are open after a line.
 * @returns {{ read: (text: string) => void, isOpen: () => boolean }} Function to read the next line
 * out of code, and function to check if anything is open.
 */
export const createElementReader = () => {
  /** @type {string[]} */
  const names = [];
  /**
   * Lines of a tag that isn’t closed yet.
   * @type {string[]}
   */
  let tagLines = [];

  return {
    /**
     * Read the next line. An element in a paragraph ends with it, so the line has to start with a
     * tag, unless there’s an element open.
     * @param {string} text Line without the indentation.
     */
    read: (text) => {
      if (EXTENSION_START_REGEX.test(text)) {
        names.push('{::');
      } else if (EXTENSION_END_REGEX.test(text) && names.includes('{::')) {
        names.length = names.lastIndexOf('{::');
      }

      if (!names.length && !tagLines.length && !text.startsWith('<')) {
        return;
      }

      tagLines.push(text);

      // A tag can go on in the next line
      if (
        (text.lastIndexOf('<') > text.lastIndexOf('>') &&
          /^<[a-z/!]/i.test(text.slice(text.lastIndexOf('<')))) ||
        (tagLines[1] && !text.includes('>'))
      ) {
        return;
      }

      [...tagLines.join('\n').matchAll(TAG_REGEX)].forEach(
        ([, closingSlash, name = '', attributes = '']) => {
          const lowerCaseName = name.toLowerCase();

          if (closingSlash) {
            const index = names.lastIndexOf(lowerCaseName);

            names.length = index > -1 ? index : names.length;
          } else if (name && !attributes.endsWith('/') && !VOID_ELEMENTS.includes(lowerCaseName)) {
            names.push(lowerCaseName);
          }
        },
      );

      tagLines = [];
    },
    /**
     * Check if anything is open.
     * @returns {boolean} Result.
     */
    isOpen: () => !!names.length || !!tagLines.length,
  };
};
