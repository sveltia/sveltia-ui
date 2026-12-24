/**
 * Checks that keep a link that runs a script out of the content. They don’t depend on Lexical.
 */

import { LIQUID_CODE_REGEX } from './markdown/liquid-syntax.js';
import {
  AUTOLINK_REGEX,
  HTML_OR_REFERENCE_SOURCES,
  INLINE_HTML_REGEX,
  UNSAFE_SCHEME_SOURCE,
} from './markdown/syntax.js';

/**
 * URL schemes allowed in a link, the same as the ones Lexical renders as is.
 */
const SAFE_LINK_URL_SCHEMES = ['http', 'https', 'mailto', 'sms', 'tel'];

/**
 * Check if the given URL has no scheme or one of the {@link SAFE_LINK_URL_SCHEMES}.
 * @param {string} url URL without the characters a browser ignores.
 * @returns {boolean} Result.
 */
const hasSafeScheme = (url) => {
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(url)?.[1];

  return !scheme || SAFE_LINK_URL_SCHEMES.includes(scheme.toLowerCase());
};

/**
 * Whether the given URL is safe to be used as a link, meaning it’s either relative or uses one of
 * the {@link SAFE_LINK_URL_SCHEMES}. This keeps a URL like `javascript:alert(1)` out of the
 * Markdown, where the site that renders it may not sanitize it.
 * @param {string} url URL.
 * @returns {boolean} Result.
 */
export const isSafeLinkURL = (url) => {
  // Browsers ignore control characters and spaces around a URL as well as tabs and newlines within
  // it, e.g. `java\tscript:`, so strip them all before looking for the scheme
  // eslint-disable-next-line no-control-regex
  const normalizedURL = url.replace(/[\u0000-\u0020]/g, '');

  // Markdown decodes character references and backslash escapes in a link destination, so a scheme
  // can be hidden with them, e.g. `&#106;avascript:`, `javascript&colon;` or `javascript\:`. Reject
  // any of them before the path, query or fragment.
  if (/^[^/?#]*[&\\]/.test(normalizedURL)) {
    return false;
  }

  return hasSafeScheme(normalizedURL);
};

/**
 * Whether a destination written as it is in the Markdown is safe: Markdown decodes the backslash
 * escapes and character references in it, so the scheme is checked without them. CommonMark limits
 * the digits of a reference, but kramdown and browsers don’t.
 * @param {string} destination Destination, without the syntax in it.
 * @returns {boolean} Result.
 */
export const isSafeDestination = (destination) => {
  const decoded = destination
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .replace(/&#(?:[Xx]([\dA-Fa-f]+)|(\d+));/g, (_match, hex, decimal) =>
      String.fromCodePoint(Math.min(parseInt(hex ?? decimal, hex ? 16 : 10), 0xfffd)),
    )
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0020]/g, '');

  // A named reference can stand for a colon
  if (/^[^/?#]*&[A-Za-z][\dA-Za-z]*;/.test(decoded)) {
    return false;
  }

  return hasSafeScheme(decoded);
};

/**
 * Regular expression to match the start of the parentheses of each link and image, capturing the
 * destination up to a character that a scheme can’t have. A `]` is one of them, so a link within
 * the destination is matched as well, and the time is linear.
 */
const DESTINATION_START_REGEX = /\]\(\s*<?([^\])>]*)/g;

/**
 * Regular expression to match an autolink that `AUTOLINK_REGEX` leaves to be escaped, like
 * `<javascript:alert(1)>`. The scheme can also be after Liquid code that couldn’t be replaced.
 */
const UNSAFE_AUTOLINK_REGEX = new RegExp(
  String.raw`<(?:[^<>]*\})?${UNSAFE_SCHEME_SOURCE}:[^\s<>]*>`,
);

/**
 * Check if the given Markdown without Liquid code has a link or an image with an unsafe
 * destination, or an unsafe autolink.
 * @param {string} text Text.
 * @returns {boolean} Result.
 */
const hasUnsafeDestination = (text) =>
  UNSAFE_AUTOLINK_REGEX.test(text) ||
  [...text.matchAll(DESTINATION_START_REGEX)].some(
    ([, destination]) => /\{[{%]/.test(destination) || !isSafeDestination(destination),
  );

/**
 * Check if the given Markdown, which would be saved as is, has a link or an image with an unsafe
 * destination, at any level of nesting, or an unsafe autolink. Liquid code can render as nothing,
 * so what’s around it is checked joined up as well. A destination with code that can’t be told from
 * what’s around it, like `{{ "}" }}`, isn’t safe, as a scheme could be hidden behind it. The code
 * is checked on its own, as a site that doesn’t run Liquid reads it as Markdown.
 * @param {string} markdown Markdown without import placeholders.
 * @returns {boolean} Result.
 */
export const hasUnsafeLink = (markdown) =>
  ['x', ''].some((text) => hasUnsafeDestination(markdown.replace(LIQUID_CODE_REGEX, text))) ||
  (markdown.match(LIQUID_CODE_REGEX) ?? []).some((code) => hasUnsafeDestination(code.slice(2, -2)));

/**
 * Check if a line has a link or an image whose destination goes on in the next line, like `[a](b`.
 * It can’t be told if it’s safe from the line alone, and kramdown reads such a destination even if
 * it has whitespace.
 * @param {string} line Line without import placeholders.
 * @returns {boolean} Result.
 */
export const hasOpenDestination = (line) => /\]\([^)]*$/.test(line.replace(LIQUID_CODE_REGEX, ''));

/**
 * Regular expression to match inline HTML, an autolink, or anything else that starts like a tag,
 * which can go on in the next node or line.
 */
const HTML_REGEX = new RegExp(
  [INLINE_HTML_REGEX.source, AUTOLINK_REGEX.source, String.raw`<[A-Za-z/!?][^\s<>]*`].join('|'),
  'g',
);

/**
 * Regular expression to match inline HTML, an autolink or a character reference.
 */
const HTML_OR_REFERENCE_REGEX = new RegExp(HTML_OR_REFERENCE_SOURCES.join('|'), 'g');

/**
 * Check if a text that would be saved as is has HTML or a character reference that isn’t in the
 * Markdown it was edited from, so it was typed as text.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @returns {boolean} Result.
 */
export const hasAddedHtml = (text, source) =>
  [...text.matchAll(HTML_OR_REFERENCE_REGEX)].some(([html]) => !source.includes(html));

/**
 * Escape the HTML and the unsafe links in a text that would be saved as is, unless the HTML is in
 * the Markdown it was edited from. Character references are used, as a backslash would be shown
 * where the text isn’t read as Markdown, like in the title of an abbreviation.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @param {object} options Options.
 * @param {boolean} options.isLineEnd Whether the text is at the end of a line.
 * @returns {string} Escaped text.
 */
export const escapeAddedHtml = (text, source, { isLineEnd }) => {
  const escaped = text.replace(HTML_REGEX, (html) =>
    source.includes(html) ? html : html.replaceAll('<', '&#60;'),
  );

  return hasUnsafeLink(escaped) || (isLineEnd && hasOpenDestination(escaped))
    ? escaped.replaceAll('](', ']&#40;')
    : escaped;
};
