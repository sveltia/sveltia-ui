/**
 * The inline styles a highlighted code token can have, which is all the CSS the editor keeps on any
 * node. A node’s style can come from anywhere, like pasted Lexical JSON, so it’s rebuilt from the
 * declarations listed here rather than trusted as it is.
 */

/** A hex color or a keyword, but no function, like `url()`. */
const COLOR_REGEX = /^(?:#[\da-f]{3,8}|[a-z]+)$/i;

/**
 * Allowed values by property, matching what Shiki writes for a token.
 * @type {Map<string, RegExp>}
 */
const ALLOWED_DECLARATIONS = new Map([
  ['color', COLOR_REGEX],
  ['background-color', COLOR_REGEX],
  ['font-style', /^italic$/],
  ['font-weight', /^bold$/],
  ['text-decoration', /^(?:underline|line-through|underline line-through)$/],
]);

/**
 * Remove anything but the styles of a highlighted token from the given CSS declarations. The result
 * is in the format Shiki writes, so a style of the highlighter’s own is returned unchanged, and
 * sanitizing a result again doesn’t change it.
 * @param {string} style CSS declarations.
 * @returns {string} Allowed declarations.
 */
export const sanitizeHighlightStyle = (style) =>
  style
    .split(';')
    .map((declaration) => {
      const index = declaration.indexOf(':');
      const property = declaration.slice(0, index).trim();
      const value = declaration.slice(index + 1).trim();

      return index > 0 && ALLOWED_DECLARATIONS.get(property)?.test(value)
        ? `${property}:${value}`
        : '';
    })
    .filter(Boolean)
    .join(';');
