/**
 * Regular expression sources to read the Markdown syntax of links and images: their destinations,
 * titles, alt text and link text. They don’t depend on Lexical.
 */

/**
 * A character or an escape in a link destination, other than a parenthesis or a space.
 */
const DESTINATION_UNIT = String.raw`\\[^\s]|[^\s()\\]`;

/**
 * Get the pattern of a balanced pair of parentheses in a link destination.
 * @param {string} [inner] Pattern of the parentheses nested in them.
 * @returns {string} Pattern.
 */
const getDestinationParens = (inner) =>
  String.raw`\((?:${inner ? `${DESTINATION_UNIT}|${inner}` : DESTINATION_UNIT})*\)`;

/**
 * Regular expression source to match the parentheses after the text of a link, as Lexical’s `LINK`
 * transformer reads them, capturing the destination in angle brackets, the destination without
 * them, and the title in each of its three forms. The line breaks in them count as whitespace.
 */
export const LINK_RESOURCE_SOURCE = [
  String.raw`(?:\(\s*(?:(?:<((?:\\[^\n\r]|[^<>\n\r\\])*)>`,
  String.raw`|((?!<)(?:\\[^\s]|\\(?=\s)|`,
  getDestinationParens(getDestinationParens(getDestinationParens())),
  String.raw`|[^\s()\\])+))`,
  String.raw`(?:\s+(?:"((?:\\[\s\S]|[^"\\])*)"`,
  String.raw`|'((?:\\[\s\S]|[^'\\])*)'`,
  String.raw`|\(((?:\\[\s\S]|[^()\\])*)\)))?\s*)?\))`,
].join('');

/**
 * Regular expression source to match the alt text of an image, which can have balanced brackets.
 */
export const IMAGE_ALT = String.raw`(?:[^\[\]\\]|\\[^]|\[(?:[^\[\]\\]|\\[^])*\])*`;

/**
 * Regular expression source to match the parentheses after the alt text of an image, with the
 * destination and the title. It’s loose, as the image is kept as is, and an editor component can
 * accept more than CommonMark, like spaces in the destination.
 */
export const IMAGE_RESOURCE = [
  String.raw`\((?:[^()"]|"(?:[^"\\]|\\[^])*"`,
  String.raw`|\((?:[^()]|\([^()]*\))*\))*\)`,
].join('');

/**
 * Regular expression source to match an image, inline like `![a](/a.png)` or a reference like
 * `![a][b]`.
 * @see https://spec.commonmark.org/0.31.2/#images
 */
export const IMAGE_SOURCE = String.raw`!\[${IMAGE_ALT}\](?:${IMAGE_RESOURCE}|\[[^\[\]]*\])`;

/**
 * Regular expression source to match a character, an escape or a pair of brackets in a link text
 * that isn’t an image. A link can’t be in a link. Each part can only be matched one way, which
 * keeps the time linear.
 */
const LINK_TEXT_UNIT = String.raw`(?:[^\[\]\\!]|\\[^]|!(?!\[)|\[(?:[^\[\]\\!]|\\[^])*\](?![(\[]))`;

/**
 * Regular expression source to match a link text that has at least one image.
 */
export const LINK_TEXT_WITH_IMAGE = `${LINK_TEXT_UNIT}*(?:${IMAGE_SOURCE}${LINK_TEXT_UNIT}*)+`;
