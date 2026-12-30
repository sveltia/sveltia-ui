/**
 * Inserting links and other content into the Markdown source.
 */

import { splitSurroundingWhitespace } from './state.js';

/**
 * @import { RawTextEdit, RawTextState } from './state.js';
 */

/**
 * Replace the selection with a Markdown link.
 * @param {RawTextState} state Current state.
 * @param {object} link Link.
 * @param {string} link.url URL.
 * @param {string} [link.text] Link text. Defaults to the selected text, then the URL.
 * @returns {RawTextEdit} Edit.
 */
export const insertLink = ({ value, start, end }, { url, text }) => {
  // Keep the whitespace around the selected text out of the link, as a double-clicked word may come
  // with a trailing space
  const [leading, selected, trailing] = splitSurroundingWhitespace(value.slice(start, end));
  const label = (text ?? selected).trim() || url;
  const escapedLabel = label.replace(/([[\]\\])/g, '\\$1');
  // A URL with whitespace or parentheses has to be enclosed in angle brackets
  const destination = /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
  const markdown = `[${escapedLabel}](${destination})`;
  const caret = start + leading.length + markdown.length;

  return {
    start,
    end,
    text: `${leading}${markdown}${trailing}`,
    selectionStart: caret,
    selectionEnd: caret,
  };
};

/**
 * Insert the given Markdown at the selection. A block is separated from the surrounding text with
 * blank lines, while inline content is inserted as is.
 * @param {RawTextState} state Current state.
 * @param {string} markdown Markdown to insert.
 * @param {object} [options] Options.
 * @param {boolean} [options.block] Whether the Markdown is a block.
 * @returns {RawTextEdit} Edit.
 */
export const insertMarkdown = ({ value, start, end }, markdown, { block = false } = {}) => {
  if (!block) {
    const caret = start + markdown.length;

    return { start, end, text: markdown, selectionStart: caret, selectionEnd: caret };
  }

  const before = value.slice(0, start).replace(/[ \t]*$/, '');
  const after = value.slice(end).replace(/^[ \t]*/, '');
  const trimmedStart = before.length;
  const trimmedEnd = value.length - after.length;

  const leading = !before
    ? ''
    : before.endsWith('\n\n')
      ? ''
      : before.endsWith('\n')
        ? '\n'
        : '\n\n';

  const trailing = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const text = `${leading}${markdown}${trailing}`;
  // Place the caret after the block
  const caret = trimmedStart + text.length;

  return { start: trimmedStart, end: trimmedEnd, text, selectionStart: caret, selectionEnd: caret };
};
