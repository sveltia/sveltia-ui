/**
 * Telling a thematic break from the marker of a list item.
 */

/**
 * Create a function to check if a thematic break starts at the given index of a line, like the
 * second `*` in `- * * *`.
 * @param {string} text Line.
 * @returns {(index: number) => boolean} Function.
 */
export const createBreakCheck = (text) => {
  // Look at the line from the end only once
  const char = text.trimEnd().at(-1) ?? '';
  let start = text.length;
  let count = 0;
  let lastStart = -1;

  if ('-*_'.includes(char)) {
    while (start > 0 && (text[start - 1] === char || /[ \t]/.test(text[start - 1]))) {
      start -= 1;
      count += text[start] === char ? 1 : 0;
      lastStart = count === 3 && lastStart === -1 ? start : lastStart;
    }
  }

  return (index) => index >= start && index <= lastStart && text[index] === char;
};
