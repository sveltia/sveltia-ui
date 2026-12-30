/**
 * Joining the lines of the Markdown source for a single-line editor.
 */

/**
 * Line breaks, along with the spaces and tabs around them, to replace with a single space. A match
 * only starts at the beginning of a run of spaces and tabs, so a long run without a line break
 * isn’t scanned again from each of its characters, which would take quadratic time.
 */
export const LINE_BREAK_REGEX = /(?<![ \t])[ \t]*(?:\r?\n[ \t]*)+/g;

/**
 * Join the lines of the given value with spaces, for a single-line editor, keeping the caret where
 * it was in the text.
 * @param {object} state Value and caret position.
 * @param {string} state.value Value.
 * @param {number} state.caret Caret position.
 * @returns {{ value: string, caret: number }} Joined value and the new caret position.
 */
export const joinLines = ({ value, caret }) => {
  const before = value.slice(0, caret).replace(LINE_BREAK_REGEX, ' ');

  return {
    value: before + value.slice(caret).replace(LINE_BREAK_REGEX, ' '),
    caret: before.length,
  };
};
