/**
 * Finding the attribute lists and extensions of kramdown, like `{: .class}`, that can run a script.
 * It doesn’t depend on Lexical.
 * @see https://kramdown.gettalong.org/syntax.html#attribute-list-definitions
 * @see https://kramdown.gettalong.org/syntax.html#extensions
 */

import { LINE_BREAK_PLACEHOLDER } from '../placeholder-chars.js';
import { UNESCAPED_LOOKBEHIND, UNSAFE_SCHEME_SOURCE } from './syntax.js';

/**
 * Regular expression source to match a character a browser ignores in the scheme of a URL, or at
 * the start: whitespace and the control characters.
 */
const IGNORED_CHAR = String.raw`[\s\u0000-\u0020${LINE_BREAK_PLACEHOLDER}]`;

/**
 * Regular expression source to match an attribute that can run a script: an event handler, the
 * content of a frame, or a URL with an unsafe scheme, which can be hidden with a character
 * reference or whitespace. An attribute needs quotes.
 */
const ACTIVE_ATTRIBUTE = [
  String.raw`(?<=[\s:${LINE_BREAK_PLACEHOLDER}])`,
  String.raw`(?:[Oo][Nn][\w-]*=["']|[Ss][Rr][Cc][Dd][Oo][Cc]=["']`,
  String.raw`|(?:[Hh][Rr][Ee][Ff]|[Ss][Rr][Cc]|(?:[Ff][Oo][Rr][Mm])?[Aa][Cc][Tt][Ii][Oo][Nn]`,
  String.raw`|[Dd][Aa][Tt][Aa])=["']`,
  String.raw`(?:${IGNORED_CHAR}*${UNSAFE_SCHEME_SOURCE}:|[^"'/?#:]*(?:&|${IGNORED_CHAR})))`,
].join('');

/**
 * Regular expression source to match the rest of an extension that outputs its content as is, or
 * changes how the Markdown is read, after the `{:`.
 */
const ACTIVE_EXTENSION = String.raw`:(?:nomarkdown|options)\b`;
/**
 * Regular expression source to match a character in an attribute list, in which a `}` is escaped.
 * It stops at what could be another list, so the time it takes to match many stays linear.
 */
const LIST_CHAR = String.raw`(?:\\\}|\{(?!:)|[^{}])`;
/**
 * Regular expression source to match any attribute list or tag of an extension.
 */
const ATTRIBUTE_LIST = String.raw`(?=\{:)${UNESCAPED_LOOKBEHIND}\{:${LIST_CHAR}*\}`;

/**
 * Regular expression to match an {@link ATTRIBUTE_LIST}.
 */
export const ATTRIBUTE_LIST_REGEX = new RegExp(ATTRIBUTE_LIST);
/**
 * Version of {@link ATTRIBUTE_LIST_REGEX} to match a list at an index.
 */
export const STICKY_ATTRIBUTE_LIST_REGEX = new RegExp(ATTRIBUTE_LIST, 'y');
/**
 * Version of {@link ATTRIBUTE_LIST_REGEX} to match a line made of a list.
 */
export const ATTRIBUTE_LIST_LINE_REGEX = new RegExp(`^ {0,3}${ATTRIBUTE_LIST}[ \\t]*$`);

/**
 * Find the attribute lists and extensions in a text that can run a script. A list can go on in the
 * next lines and blocks, up to a `}` that isn’t escaped, or the last one if all are.
 * @param {string} text Text.
 * @returns {number[]} Indexes of the `{`.
 */
export const findActiveAttributeLists = (text) => {
  if (!text.includes('{:')) {
    return [];
  }

  const ends = [...text.matchAll(/(?<!\\)\}/g)].map(({ index }) => index);
  const lastEnd = text.lastIndexOf('}');

  const attributes = [...text.matchAll(new RegExp(ACTIVE_ATTRIBUTE, 'g'))].map(
    ({ index }) => index,
  );

  const extensionRegex = new RegExp(ACTIVE_EXTENSION, 'y');
  let endPosition = 0;
  let attributePosition = 0;

  return [...text.matchAll(/\{:/g)]
    .map(({ index }) => index)
    .filter((index) => {
      while (ends[endPosition] < index) {
        endPosition += 1;
      }

      while (attributes[attributePosition] < index) {
        attributePosition += 1;
      }

      extensionRegex.lastIndex = index + 2;

      return (
        extensionRegex.test(text) || attributes[attributePosition] < (ends[endPosition] ?? lastEnd)
      );
    });
};

/**
 * Check if a text has an attribute list or an extension that can run a script.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
export const hasActiveAttributeList = (text) => !!findActiveAttributeLists(text).length;

/**
 * Check if a text has more attribute lists and extensions that can run a script than the one it was
 * edited from.
 * @param {string} text Edited text.
 * @param {string} source Text it was edited from.
 * @returns {boolean} Result.
 */
export const hasAddedAttributeList = (text, source) =>
  findActiveAttributeLists(text).length > findActiveAttributeLists(source).length;
