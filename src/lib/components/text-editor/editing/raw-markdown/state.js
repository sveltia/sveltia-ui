/**
 * State of the plain text mode of the text editor, where the toolbar buttons edit the Markdown
 * source in the `<textarea>` instead of Lexical nodes. Everything in this folder is pure: a
 * function takes a value, along with the selection or caret position, and returns a result without
 * touching the DOM, like the edit to apply. See `raw-text-area.js` for the functions that work on
 * the `<textarea>` itself.
 */

/**
 * Current value and selection of the `<textarea>`.
 * @typedef {object} RawTextState
 * @property {string} value Value.
 * @property {number} start Selection start.
 * @property {number} end Selection end.
 */

/**
 * Edit to apply to the `<textarea>`: replace the text between `start` and `end` with `text`, then
 * select the text between `selectionStart` and `selectionEnd`, which are offsets in the new value.
 * @typedef {object} RawTextEdit
 * @property {number} start Start of the range to replace.
 * @property {number} end End of the range to replace.
 * @property {string} text Replacement text.
 * @property {number} selectionStart New selection start.
 * @property {number} selectionEnd New selection end.
 */

/**
 * Get the range of the full lines covered by the selection.
 * @param {RawTextState} state Current state.
 * @returns {{ lineStart: number, lineEnd: number }} Start of the first line and end of the last
 * line, excluding the line break.
 */
export const getLineRange = ({ value, start, end }) => {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  // Ignore a selection that ends at the very start of a line, like a triple-clicked line
  const lastIndex = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const lineEndIndex = value.indexOf('\n', lastIndex);

  return { lineStart, lineEnd: lineEndIndex === -1 ? value.length : lineEndIndex };
};

/**
 * Get the index of the line where the selection starts.
 * @param {RawTextState} state Current state.
 * @returns {number} Line index.
 */
export const getStartLineIndex = ({ value, start }) => value.slice(0, start).split('\n').length - 1;

/**
 * Split the given text into its leading whitespace, content and trailing whitespace.
 * @param {string} text Text.
 * @returns {[leading: string, content: string, trailing: string]} Parts of the text.
 */
export const splitSurroundingWhitespace = (text) => {
  const [, leading, content, trailing] = /** @type {RegExpMatchArray} */ (
    text.match(/^(\s*)([\s\S]*?)(\s*)$/)
  );

  return [leading, content, trailing];
};
