/**
 * Checks that keep a link that runs a script out of the content. They don’t depend on Lexical.
 */

import { LIQUID_CODE_REGEX } from './markdown/liquid-syntax.js';
import {
  AUTOLINK_REGEX,
  HTML_OR_REFERENCE_SOURCES,
  HTML_TAG_SOURCE,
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
 * Decode the backslash escapes and the character references in a destination as it is in the
 * Markdown, other than the named ones, and remove what a browser ignores. CommonMark limits the
 * digits of a reference, but kramdown and browsers don’t.
 * @param {string} destination Destination, without the syntax in it.
 * @returns {string} Decoded destination.
 */
const decodeDestination = (destination) =>
  destination
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .replace(/&#(?:[Xx]([\dA-Fa-f]+)|(\d+));?/g, (_match, hex, decimal) =>
      String.fromCodePoint(Math.min(parseInt(hex ?? decimal, hex ? 16 : 10), 0xfffd)),
    )
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0020]/g, '');

/**
 * Regular expression to match a decoded URL with an unsafe scheme, or one that can be hidden with a
 * named character reference.
 */
const UNSAFE_URL_REGEX = new RegExp(`^(?:${UNSAFE_SCHEME_SOURCE}:|[^/?#]*&[A-Za-z][\\dA-Za-z]*;)`);

/**
 * Whether the given URL has a scheme that runs a script or embeds content, even if it’s hidden. Any
 * other scheme, like `ftp:` or that of an app, is fine for a link that’s already in the content,
 * unlike one that’s typed or pasted; see {@link isSafeLinkURL}.
 * @param {string} url URL.
 * @returns {boolean} Result.
 */
export const hasUnsafeScheme = (url) =>
  UNSAFE_URL_REGEX.test(decodeDestination(url.replace(/&amp;/g, '&')));

/**
 * Whether a destination written as it is in the Markdown is safe: Markdown decodes the backslash
 * escapes and character references in it, so the scheme is checked without them.
 * @param {string} destination Destination, without the syntax in it.
 * @returns {boolean} Result.
 */
export const isSafeDestination = (destination) => {
  const decoded = decodeDestination(destination);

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
 * Regular expression to match a tag, a comment and the like, an autolink, or anything else that
 * starts like a tag, which can go on in the next node or line. A comment ends at another one, so
 * the time it takes to match many that are never closed stays linear.
 */
const HTML_REGEX = new RegExp(
  [
    HTML_TAG_SOURCE,
    AUTOLINK_REGEX.source,
    ...[
      ['<!--', '-->'],
      [String.raw`<\?`, String.raw`\?>`],
      [String.raw`<!\[CDATA\[`, String.raw`\]\]>`],
    ].map(([start, end]) => `${start}(?:(?!${start}).)*?${end}`),
    '<![A-Za-z][^<>]*>',
    String.raw`<(?:[A-Za-z\u0080-\uFFFF/!?_:][^\s<>]*|$)`,
  ].join('|'),
  'g',
);

/**
 * Regular expression to match inline HTML, an autolink or a character reference.
 */
const HTML_OR_REFERENCE_REGEX = new RegExp(HTML_OR_REFERENCE_SOURCES.join('|'), 'g');

/**
 * Count the same items in a list.
 * @param {string[]} items Items.
 * @returns {Map<string, number>} Number of each item.
 */
const countItems = (items) => {
  /** @type {Map<string, number>} */
  const counts = new Map();

  items.forEach((item) => {
    counts.set(item, (counts.get(item) ?? 0) + 1);
  });

  return counts;
};

/**
 * Get what tells a piece of HTML in a text from others. One after a backslash is only text, so it’s
 * not the same as the tag it would be without the backslash.
 * @param {string} text Text.
 * @param {string} html HTML found in the text.
 * @param {number} index Index of the HTML in the text.
 * @returns {string} HTML, with a backslash before it if it’s escaped.
 */
const getHtmlKey = (text, html, index) => {
  let start = index;

  while (text[start - 1] === '\\') {
    start -= 1;
  }

  return (index - start) % 2 ? `\\${html}` : html;
};

/**
 * Find the matches of a pattern in a text.
 * @param {string} text Text.
 * @param {RegExp} regex Global regular expression.
 * @returns {string[]} Matches; see {@link getHtmlKey}.
 */
const findHtml = (text, regex) =>
  [...text.matchAll(regex)].map(({ 0: html, index }) => getHtmlKey(text, html, index));

/**
 * Get the matches of a pattern in a text that aren’t in another. They’re compared as a whole, so
 * the `<b` of a tag that goes on in the next node isn’t taken for a part of a `<br>`. There can be
 * no more of such a match than in the other text, as a copy of it could go on in another way.
 * @param {string} text Text.
 * @param {string} other Other text.
 * @param {RegExp} regex Global regular expression.
 * @returns {string[]} Matches; see {@link getHtmlKey}.
 */
const getMatchesNotIn = (text, other, regex) => {
  const matches = findHtml(text, regex);
  const counts = countItems(matches);
  const otherCounts = countItems(findHtml(other, regex));

  return matches.filter((match) => {
    const otherCount = otherCounts.get(match) ?? 0;
    const isOpen = /^\\?</.test(match) && !match.endsWith('>');

    return !otherCount || (isOpen && /** @type {number} */ (counts.get(match)) > otherCount);
  });
};

/**
 * Check if a text that would be saved as is has HTML or a character reference that isn’t in the
 * Markdown it was edited from, so it was typed as text.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @returns {boolean} Result.
 */
export const hasAddedHtml = (text, source) =>
  !!getMatchesNotIn(text, source, HTML_OR_REFERENCE_REGEX).length;

/**
 * Count the backticks in a text.
 * @param {string} text Text.
 * @returns {number} Number.
 */
export const countBackticks = (text) => text.split('`').length - 1;

/**
 * Escape the links in a text that would be saved as is if one of them runs a script.
 * @param {string} text Text.
 * @param {boolean} isLineEnd Whether the text is at the end of a line.
 * @returns {string} Escaped text.
 */
export const escapeUnsafeLinks = (text, isLineEnd) =>
  hasUnsafeLink(text) || (isLineEnd && hasOpenDestination(text))
    ? text.replaceAll('](', ']&#40;')
    : text;

/**
 * Escape the HTML and the unsafe links in a text that would be saved as is. Character references
 * are used, as a backslash would be shown where the text isn’t read as Markdown, like in the title
 * of an abbreviation.
 * @param {string} text Edited text.
 * @param {string[]} addedHtml HTML to escape; see {@link getHtmlKey}.
 * @param {object} options Options.
 * @param {boolean} options.isLineEnd Whether the text is at the end of a line.
 * @param {boolean} [options.isCode] Whether the text is a code span, which has no links.
 * @param {string} [options.lessThan] What to write for the `<` of the HTML.
 * @returns {string} Escaped text.
 */
const escapeHtml = (text, addedHtml, { isLineEnd, isCode = false, lessThan = '&#60;' }) => {
  const added = new Set(addedHtml);

  const escaped = text.replace(HTML_REGEX, (html, index) =>
    added.has(getHtmlKey(text, html, index)) ? html.replaceAll('<', lessThan) : html,
  );

  return isCode ? escaped : escapeUnsafeLinks(escaped, isLineEnd);
};

/**
 * Escape the HTML and the unsafe links in a text that would be saved as is, unless the HTML is in
 * the Markdown it was edited from.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @param {object} options Options.
 * @param {boolean} options.isLineEnd Whether the text is at the end of a line.
 * @returns {string} Escaped text.
 */
export const escapeAddedHtml = (text, source, { isLineEnd }) =>
  escapeHtml(text, getMatchesNotIn(text, source, HTML_REGEX), { isLineEnd });

/**
 * Names of the elements that run a script, embed content or change how the page works.
 */
const ACTIVE_ELEMENT_REGEX =
  /^<(?:applet|base|embed|form|frame|iframe|link|meta|object|script|style)(?![\w-])/i;

/**
 * Regular expression to match an attribute that can run a script, capturing the name with the
 * space before the equal sign, and the value of one with a URL. The value can go on in the next
 * line.
 */
const ACTIVE_ATTRIBUTE_REGEX = new RegExp(
  [
    String.raw`(?<![\w&-])(?:(on[a-z]+\s*)|(srcdoc\s*)`,
    String.raw`|((?:(?:xlink:)?href|src|(?:form)?action|data)\s*))`,
    String.raw`=(\s*(?:"[^"]*|'[^']*|[^\s>"']*))`,
  ].join(''),
  'gi',
);

/**
 * Escape the attributes added to raw syntax that can run a script. What’s typed into a tag is a
 * part of it. A character reference in place of the equal sign makes it a part of the name, while
 * it reads the same in text.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @returns {string} Escaped text.
 */
export const escapeAddedAttributes = (text, source) => {
  const lowerCaseSource = source.toLowerCase();

  return text.replace(ACTIVE_ATTRIBUTE_REGEX, (match, handler, srcdoc, url, value) => {
    const name = handler ?? srcdoc ?? url;
    // The value of an event handler that was already there can be edited
    const original = `${name}=${url === undefined ? '' : value}`.toLowerCase();

    const isUnsafe =
      url === undefined || UNSAFE_URL_REGEX.test(decodeDestination(value.replace(/["']/g, '')));

    return isUnsafe && !lowerCaseSource.includes(original) ? `${name}&#61;${value}` : match;
  });
};

/**
 * Escape the backticks added to raw syntax, which could start a code span that ends at the start of
 * another one, so the code in that one would be read. A character reference is used, as a backslash
 * isn’t read in HTML.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @returns {string} Escaped text.
 */
export const escapeAddedBackticks = (text, source) => {
  if (countBackticks(text) <= countBackticks(source)) {
    return text;
  }

  const maxLength = Math.min(text.length, source.length);
  let start = 0;
  let endLength = 0;

  while (start < maxLength && text[start] === source[start]) {
    start += 1;
  }

  while (
    endLength < maxLength - start &&
    text[text.length - endLength - 1] === source[source.length - endLength - 1]
  ) {
    endLength += 1;
  }

  const end = text.length - endLength;

  return `${text.slice(0, start)}${text.slice(start, end).replaceAll('`', '&#96;')}${text.slice(end)}`;
};

/**
 * Regular expression to match a link reference definition, capturing what’s before the colon and
 * the destination, which can be on the next line. A list number can have any number of digits here,
 * unlike in CommonMark, as kramdown reads such an item as well.
 */
const DEFINITION_REGEX = /^((?:[>\s]|(?:[-+*]|\d+[.)])\s)*\[(?:\\.|[^\]\\])+\]):\s*<?([^\s>]*)/;

/**
 * Escape the colon of a link reference definition with an unsafe destination, unless the text it
 * was edited from is the same one. What’s after a `\` can become one if the line is split there.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @returns {string} Escaped text.
 */
export const escapeAddedDefinition = (text, source) => {
  const [, label, destination] = text.match(DEFINITION_REGEX) ?? [];
  const [, sourceLabel, sourceDestination] = source.match(DEFINITION_REGEX) ?? [];

  return label === undefined ||
    (destination && isSafeDestination(destination)) ||
    (label === sourceLabel && !isSafeDestination(sourceDestination))
    ? text
    : `${label}&#58;${text.slice(label.length + 1)}`;
};

/**
 * Escape the HTML and the unsafe links added to raw syntax the user has typed into, like HTML typed
 * right after a tag. A tag or an autolink that has been edited is kept, unlike a new one: there are
 * no more of them than those no longer in the text, other than copies of the same one. A tag that
 * has been turned into one like `<script>` is a new one.
 * @param {string} text Edited text.
 * @param {string} source Markdown it was edited from.
 * @param {object} options Options.
 * @param {boolean} options.isLineEnd Whether the text is at the end of a line.
 * @param {boolean} [options.isCode] Whether the text is a code span, which has no links.
 * @param {string} [options.lessThan] What to write for the `<` of the HTML.
 * @returns {string} Escaped text.
 */
export const escapeTypedHtml = (
  text,
  source,
  { isLineEnd, isCode = false, lessThan = '&#60;' },
) => {
  const added = getMatchesNotIn(text, source, HTML_REGEX);

  // A `<` at the end isn’t a tag yet, nor is anything after a backslash
  const removed = getMatchesNotIn(source, text, HTML_REGEX).filter(
    (html) => html !== '<' && !html.startsWith('\\'),
  );

  /**
   * Check if a tag is of an active element that none of the removed tags is of.
   * @param {string} html Tag.
   * @returns {boolean} Result.
   */
  const isNewActiveElement = (html) => {
    const [start] = ACTIVE_ELEMENT_REGEX.exec(html.toLowerCase()) ?? [];

    return !!start && !removed.some((other) => other.toLowerCase().startsWith(start));
  };

  const isEdited =
    new Set(added).size <= new Set(removed).size &&
    !added.some(isNewActiveElement) &&
    (!UNSAFE_AUTOLINK_REGEX.test(text) || UNSAFE_AUTOLINK_REGEX.test(source));

  return escapeHtml(text, isEdited ? [] : added, { isLineEnd, isCode, lessThan });
};
