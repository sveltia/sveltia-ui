/**
 * Escaping the value of a plain text field written between the tags of a JSX element. Other
 * Markdown in it, like `**bold**` or inline code, is left as is.
 */

/**
 * Source of the regular expression to match inline code, where a backslash isn’t an escape. It
 * can’t have a line break, as the next line could start another block, or a pipe, which would split
 * it if the text is in a table.
 */
const INLINE_CODE = '(?<ticks>`+)(?!`)[^\\n|]*?(?<!`)\\k<ticks>(?!`)';

/**
 * Regular expression to match the syntax to be escaped, or inline code to be skipped: the fence of
 * a code block, which would go on past the closing tag if it’s not closed, and a character that
 * starts other syntax.
 */
const SYNTAX_REGEX = new RegExp(
  `(?<=(?:^|\\n)[ \\t]*)(?:\`{3,}|~{3,})|(?<code>${INLINE_CODE})|[\\\\{}<\`]`,
  'g',
);

/**
 * Regular expression to match a character escaped with {@link SYNTAX_REGEX}, or inline code.
 */
const ESCAPED_SYNTAX_REGEX = new RegExp(`(?<code>${INLINE_CODE})|\\\\(?<char>[\\\\{}<\`~])`, 'g');

/**
 * Escape the text that would be other syntax in MDX.
 * @param {string} text Text.
 * @param {object} [options] Options.
 * @param {boolean} [options.inline] Whether the text is within a paragraph, so its first line can’t
 * be a statement. A word that starts one at the start of any other line, `import` or `export`, is
 * escaped as well, as the line above it can be another block, like a heading. The first letter is
 * replaced with a character reference, as a backslash can’t escape it.
 * @returns {string} Escaped text.
 */
export const escapeText = (text, { inline = false } = {}) => {
  const escapedText = text.replace(SYNTAX_REGEX, (match, ...args) =>
    args.at(-1).code ? match : match.replace(/./g, '\\$&'),
  );

  return escapedText.replace(
    inline ? /(?<=\n)(?:import|export)(?= )/g : /(?<=^|\n)(?:import|export)(?= )/g,
    (word) => `&#${word.charCodeAt(0)};${word.slice(1)}`,
  );
};

/**
 * Restore the text escaped with {@link escapeText}.
 * @param {string} text Escaped text.
 * @returns {string} Text.
 */
export const unescapeText = (text) =>
  text
    .replace(/(?<=^|\n)&#(10[15]);(?=[a-z]+ )/g, (match, code, index, source) => {
      const letter = String.fromCharCode(code);

      return /^(?:import|export) /.test(letter + source.slice(index + match.length))
        ? letter
        : match;
    })
    .replace(ESCAPED_SYNTAX_REGEX, (match, ...args) => args.at(-1).char ?? match);
