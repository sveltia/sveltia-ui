/**
 * Reading the tags of HTML elements.
 */

/**
 * Regular expression source to match a tag, capturing the slash of a closing tag, the name and the
 * attributes, with the slash of a self-closing tag. A quoted value can have a `<` or `>`.
 */
export const TAG_SOURCE = String.raw`<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'<>])*)>`;
/**
 * Names of the elements without content, as kramdown has them.
 */
export const VOID_ELEMENTS = [
  'area',
  'base',
  'br',
  'col',
  'command',
  'embed',
  'hr',
  'img',
  'input',
  'keygen',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
];
