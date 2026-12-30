/**
 * Keeping the backslashes that make text of what would be a reference link otherwise.
 */

import { TEXT_ESCAPE_PLACEHOLDER } from '../placeholder-chars.js';
import { mapMarkdownText } from './liquid-escapes.js';
import { matchAt, MULTILINE_HTML_REGEX } from './syntax.js';

/**
 * Regular expression source to match a label, other than that of a footnote. It has no blank line
 * and 999 characters at most.
 */
const LABEL = String.raw`(?!\^)(?:(?!\n[ \t]*\n)[^\\[\]]|\\[^[\]]){1,999}`;
/**
 * Regular expression to match an autolink.
 * @see https://spec.commonmark.org/0.31.2/#autolinks
 */
const SCHEME_REGEX = /<[A-Za-z][A-Za-z\d+.-]{1,31}:[^\s<>]*>/y;

/**
 * Regular expression to match the label of each link reference definition, which can be in a
 * blockquote or a list item.
 */
const DEFINITION_REGEX = new RegExp(
  String.raw`^(?:[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t])))*[ \t]*\[(${LABEL})\]:`,
  'gm',
);

/**
 * Regular expression to match text in brackets the first or the last of which is escaped, or
 * written as a character reference, capturing each bracket and the label.
 */
const ESCAPED_REFERENCE_REGEX = new RegExp(
  [
    String.raw`(?<!\\)(?:\\\\)*(\\\[|&#(?:0*91|[xX]0*5[bB]);)(${LABEL})` +
      String.raw`(?=\\?\]|&#(?:0*93|[xX]0*5[dD]);)`,
    String.raw`(?<=(?<!\\)(?:\\\\)*\[(${LABEL}))(\\\]|&#(?:0*93|[xX]0*5[dD]);)`,
  ].join('|'),
  'g',
);

/**
 * Normalize a label the way labels are compared.
 * @param {string} label Label.
 * @returns {string} Label.
 * @see https://spec.commonmark.org/0.31.2/#matches
 */
const normalizeLabel = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Find the tags and the autolinks in a text, where a backslash is literal and there are no links.
 * @param {string} text Text.
 * @returns {{ start: number, end: number }[]} Positions.
 */
const findTags = (text) => {
  /** @type {{ start: number, end: number }[]} */
  const tags = [];
  let start = text.indexOf('<');

  while (start !== -1) {
    const [tag] =
      (text[start - 1] !== '\\' &&
        (matchAt(MULTILINE_HTML_REGEX, text, start) ?? matchAt(SCHEME_REGEX, text, start))) ||
      [];

    // There’s no blank line in a tag, other than in an HTML block, where the backslash is kept
    const isTag = !!tag && !/\n[ \t]*\n/.test(tag);
    const end = start + (isTag ? tag.length : 1);

    if (isTag) {
      tags.push({ start, end });
    }

    start = text.indexOf('<', end);
  }

  return tags;
};

/**
 * Put a placeholder before each backslash that keeps text like `\[a]` from being a link to the
 * definition of `a`, so it’s kept as written. Lexical would remove it otherwise.
 * @param {string} value Markdown.
 * @returns {string} Processed Markdown.
 */
export const markEscapedReferences = (value) => {
  if (!/\\[[\]]|&#(?:0*9[13]|[xX]0*5[bBdD]);/.test(value)) {
    return value;
  }

  const labels = new Set(
    [...value.matchAll(DEFINITION_REGEX)].map(([, label]) => normalizeLabel(label)),
  );

  return !labels.size
    ? value
    : mapMarkdownText(value, (text) => {
        const tags = findTags(text);

        return text.replace(
          ESCAPED_REFERENCE_REGEX,
          (match, opening, openedLabel, closedLabel, _closing, /** @type {number} */ offset) => {
            // The backslashes before the bracket
            const before = opening ? match.slice(0, -(opening.length + openedLabel.length)) : '';
            const index = offset + before.length;

            if (
              !labels.has(normalizeLabel(openedLabel ?? closedLabel)) ||
              tags.some(({ start, end }) => start < index && index < end)
            ) {
              return match;
            }

            return opening
              ? `${before}${TEXT_ESCAPE_PLACEHOLDER}\\[${openedLabel}`
              : `${TEXT_ESCAPE_PLACEHOLDER}\\]`;
          },
        );
      });
};
