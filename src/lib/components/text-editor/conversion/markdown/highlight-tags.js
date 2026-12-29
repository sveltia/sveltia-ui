/**
 * Finding the code in the `{% highlight %}` tags of Jekyll.
 */

/**
 * Regular expressions to match the lines of a Liquid tag of Jekyll whose content is code.
 */
const [HIGHLIGHT_START_REGEX, HIGHLIGHT_END_REGEX] = [
  /^[ \t]*\{%-?[ \t]*highlight[ \t][^%{}]*%\}[ \t]*$/,
  /^[ \t]*\{%-?[ \t]*endhighlight[ \t]*-?%\}[ \t]*$/,
];

/**
 * Find the lines between the Liquid tags of a highlighted code block of Jekyll, which are run
 * before the Markdown is read.
 * @param {string[]} lines Lines of a Markdown string.
 * @returns {Set<number>} Indexes of the lines.
 */
export const findHighlightedLines = (lines) => {
  /** @type {Set<number>} */
  const result = new Set();
  let start = -1;

  lines.forEach((line, index) => {
    if (start === -1) {
      start = HIGHLIGHT_START_REGEX.test(line) ? index : -1;
    } else if (HIGHLIGHT_END_REGEX.test(line)) {
      for (let codeIndex = start + 1; codeIndex < index; codeIndex += 1) {
        result.add(codeIndex);
      }

      start = -1;
    }
  });

  return result;
};
