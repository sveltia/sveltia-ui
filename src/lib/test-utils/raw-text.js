/**
 * Helpers to test the edits of the Markdown source in the plain text mode of the text editor.
 */

/**
 * @import {
 * RawTextEdit,
 * RawTextState,
 * } from '#lib/components/text-editor/editing/raw-markdown/state.js';
 */

/**
 * Create a state from a string where `|` marks the selection start and end, or the caret.
 * @param {string} marked Value with markers.
 * @returns {RawTextState} State.
 */
export const createRawTextState = (marked) => {
  const start = marked.indexOf('|');
  const end = marked.indexOf('|', start + 1);

  return end === -1
    ? { value: marked.replace('|', ''), start, end: start }
    : { value: marked.replaceAll('|', ''), start, end: end - 1 };
};

/**
 * Apply an edit to a state, and mark the new selection like {@link createRawTextState}.
 * @param {RawTextState} current Current state.
 * @param {RawTextEdit} edit Edit.
 * @returns {string} New value with markers.
 */
export const applyRawTextEdit = ({ value }, { start, end, text, selectionStart, selectionEnd }) => {
  const newValue = `${value.slice(0, start)}${text}${value.slice(end)}`;
  const before = newValue.slice(0, selectionStart);
  const after = newValue.slice(selectionEnd);

  return selectionStart === selectionEnd
    ? `${before}|${after}`
    : `${before}|${newValue.slice(selectionStart, selectionEnd)}|${after}`;
};
