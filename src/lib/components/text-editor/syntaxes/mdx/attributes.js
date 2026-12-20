/**
 * Reading and writing the attributes of a JSX tag.
 */

import { parseLiteral, stringifyLiteral } from './literals.js';
import { readToken } from './token.js';

/**
 * @import { TextEditorSyntaxValue } from '#lib/typedefs.js';
 */

/**
 * Regular expression to match the next attribute in a tag, capturing the name, the equals sign and
 * a string value. The value is an expression if there is an equals sign without a string.
 */
const ATTRIBUTE_REGEX = /\s+([A-Za-z_$][\w$:.-]*)(?:(\s*=\s*)("[^"]*"|'[^']*')?)?/y;
/**
 * Map of the character references that are decoded in a string value.
 * @type {Record<string, string>}
 */
const CHARACTER_REFERENCES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/**
 * Decode the character references in the given string value, each once.
 * @param {string} text Text.
 * @returns {string} Decoded text.
 */
const decodeCharacterReferences = (text) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos));/gi, (ref, dec, hex, name) => {
    if (name) {
      return CHARACTER_REFERENCES[name.toLowerCase()];
    }

    const codePoint = dec ? Number(dec) : Number.parseInt(hex, 16);

    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ref;
  });

/**
 * Get the source of the syntax at the start of the given text.
 * @param {string} text Text starting with a tag or an expression.
 * @returns {string | undefined} Source, or `undefined` if it can’t be read.
 */
export const readSource = (text) => {
  const token = readToken(text, 0, { isBlockStart: false });

  return token ? text.slice(0, token.end) : undefined;
};

/**
 * Read the attributes of an opening or self-closing tag.
 * @param {string} tag Source of the tag.
 * @param {string} name Name of the element.
 * @returns {Record<string, TextEditorSyntaxValue> | undefined} Values, or `undefined` if the tag
 * has anything other than attributes with a literal value, e.g. `{...props}`, `{items.length}` or
 * a comment.
 */
export const readAttributes = (tag, name) => {
  /** @type {Map<string, TextEditorSyntaxValue>} */
  const attributes = new Map();
  const end = tag.length - (/\/\s*>$/.exec(tag)?.[0].length ?? 1);
  let index = name.length + 1;

  while (tag.slice(index, end).trim()) {
    ATTRIBUTE_REGEX.lastIndex = index;

    const [match, key, equalSign, string] = ATTRIBUTE_REGEX.exec(tag) ?? [];

    if (!match || attributes.has(key)) {
      return undefined;
    }

    index += match.length;

    if (!equalSign) {
      attributes.set(key, true);
    } else if (string) {
      // Any other reference, like `&copy;`, would be taken for text
      if (/&(?!(?:amp|lt|gt|quot|apos);)[a-z][a-z\d]*;/i.test(string)) {
        return undefined;
      }

      attributes.set(key, decodeCharacterReferences(string.slice(1, -1)));
    } else {
      const expression = readSource(tag.slice(index));

      /* v8 ignore next 3 -- a tag with anything but an expression here isn’t found to begin with */
      if (!expression?.startsWith('{')) {
        return undefined;
      }

      const literal = parseLiteral(expression.slice(1, -1));

      if (!literal) {
        return undefined;
      }

      attributes.set(key, literal.value);
      index += expression.length;
    }
  }

  return Object.fromEntries(attributes);
};

/**
 * Write an attribute.
 * @param {string} name Name.
 * @param {TextEditorSyntaxValue} value Value.
 * @returns {string} Source with a space before it.
 */
export const writeAttribute = (name, value) => {
  if (value === true) {
    return ` ${name}`;
  }

  // A string over lines would be joined by JSX
  if (typeof value === 'string' && !/[\n\r]/.test(value)) {
    // Only escape an `&` that would be read as a character reference
    return ` ${name}="${value.replace(/&(?=#?\w+;)/g, '&amp;').replaceAll('"', '&quot;')}"`;
  }

  return ` ${name}={${stringifyLiteral(value)}}`;
};
