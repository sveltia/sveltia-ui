/**
 * Regular expression sources to read the Liquid code in the destination of a link or an image, like
 * `[a]({% link a.md %})`. They don’t depend on Lexical.
 */

import { IMAGE_ALT } from './link-image-syntax.js';

/**
 * A quoted string in a Liquid tag or output. It can’t have a brace, so that looking for the end of
 * a tag stops at the next one, which keeps the time linear.
 */
const LIQUID_STRING = String.raw`"[^"{}\n]*"|'[^'{}\n]*'`;
/**
 * The content of a Liquid output, like `{{ a }}`.
 */
const LIQUID_OUTPUT_BODY = String.raw`(?:[^{}"'\n]|${LIQUID_STRING})*`;
/**
 * The content of a Liquid tag, like `{% a %}`.
 */
const LIQUID_TAG_BODY = String.raw`(?:[^{}"'%\n]|%(?!\})|${LIQUID_STRING})*`;
/**
 * A Liquid output or tag without whitespace, which a link destination can have.
 */
const LIQUID_WITHOUT_SPACE = String.raw`\{\{[^\s{}]*\}\}|\{%[^\s{}]*%\}`;

/**
 * A Liquid output or tag with whitespace, which CommonMark doesn’t read in a link destination.
 */
const LIQUID_WITH_SPACE = [
  String.raw`\{\{(?=[^\s{}]*\s)${LIQUID_OUTPUT_BODY}\}\}`,
  String.raw`\{%(?=[^\s{}]*\s)${LIQUID_TAG_BODY}%\}`,
].join('|');

/**
 * A character or an escape in a link destination with Liquid code, other than a parenthesis, a
 * space or the start of Liquid code.
 */
const LIQUID_DESTINATION_UNIT = String.raw`\\[^\s]|\{(?![{%])|[^\s()\\{]`;

/**
 * Get the pattern of a part of a link destination with Liquid code, which can be a pair of
 * parentheses.
 * @param {string} liquid Pattern of the Liquid code allowed in it.
 * @returns {string} Pattern.
 */
const getLiquidDestinationPart = (liquid) => {
  const unit = `${LIQUID_DESTINATION_UNIT}|${liquid}`;

  return String.raw`(?:${unit}|\((?:${unit})*\))`;
};

/**
 * Regular expression source to match a link or an image whose destination has Liquid code with
 * whitespace, like `[a]({% link a.md %})`, capturing the destination. There’s at least one such
 * piece of code, and no other whitespace in the destination.
 */
export const LIQUID_LINK_SOURCE = [
  String.raw`!?\[${IMAGE_ALT}\]\(\s*(?!<)(`,
  `${getLiquidDestinationPart(LIQUID_WITHOUT_SPACE)}*`,
  `(?:${LIQUID_WITH_SPACE})`,
  `${getLiquidDestinationPart(`${LIQUID_WITHOUT_SPACE}|${LIQUID_WITH_SPACE}`)}*`,
  String.raw`)(?:\s+(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\((?:[^()\\\n]|\\.)*\)))?\s*\)`,
].join('');

/**
 * Global regular expression to match a Liquid output or tag.
 */
export const LIQUID_CODE_REGEX = new RegExp(`${LIQUID_WITHOUT_SPACE}|${LIQUID_WITH_SPACE}`, 'g');
