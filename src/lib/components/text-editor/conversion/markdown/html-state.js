/**
 * Reading HTML piece by piece, to tell what a text ends within, like a tag that goes on in the next
 * line. It doesn’t depend on Lexical.
 */

/**
 * What a text ends within: a tag, or anything else that runs to a certain string.
 * @typedef {object} HtmlState
 * @property {string} [tagName] Name of the tag in lower case, starting with a slash if it’s a
 * closing tag.
 * @property {'name' | 'equal' | 'value'} [part] Part of the tag: around an attribute name, after an
 * equal sign, or within a value without quotes.
 * @property {string} [end] String in lower case that ends an attribute value with quotes, a comment
 * and the like, or the content of an element.
 */

/**
 * Regular expression to match the start of a comment, a CDATA section, a processing instruction, a
 * declaration or a tag, capturing the tag name. The `<` can be at the end of the text.
 */
const START_REGEX = /<(?:!--|!\[CDATA\[|\?|!|(\/?[a-z][^\s/>]*)|\/?$)/gi;
/**
 * Strings that end what starts with each of these.
 * @type {Record<string, string>}
 */
const ENDS = { '<!--': '-->', '<![cdata[': ']]>', '<?': '?>', '<!': '>' };
/**
 * Regular expressions to match the end of each part of a tag.
 */
const TAG_PART_ENDS = { name: /[=>]/g, equal: /\S/g, value: /[\s>]/g };

/**
 * Read a text, and get what it ends within.
 * @param {string} text Text.
 * @param {HtmlState | undefined} initialState What the text before it ends within, or `undefined`
 * if it’s nothing.
 * @param {string[]} contentElements Names of the elements whose content is one piece that runs to
 * the closing tag, like `script`.
 * @returns {HtmlState | undefined} State. It’s the same object if nothing in the text ends the
 * content of an element.
 */
export const readHtml = (text, initialState, contentElements) => {
  const source = text.toLowerCase();
  let state = initialState;
  let index = 0;

  /**
   * Find the next match of a regular expression, and move past it.
   * @param {RegExp} regex Global regular expression.
   * @returns {RegExpExecArray | null} Match.
   */
  const next = (regex) => {
    regex.lastIndex = index;

    const match = regex.exec(source);

    index = match ? regex.lastIndex : source.length;

    return match;
  };

  while (index < source.length) {
    if (!state) {
      const match = next(START_REGEX);

      if (match) {
        const [start, tagName = ''] = match;
        const end = ENDS[start];

        state = end ? { end } : { tagName, part: 'name' };

        // The end of `<!-->` is a part of the start
        if (end === '-->') {
          index -= 2;
        }
      }
    } else if (state.end) {
      const { tagName, end } = state;
      const endIndex = source.indexOf(end, index);

      if (endIndex === -1) {
        return state;
      }

      if (end.startsWith('</')) {
        // Read the closing tag
        index = endIndex;
        state = undefined;
      } else {
        index = endIndex + end.length;
        state = tagName === undefined ? undefined : { tagName, part: 'name' };
      }
    } else {
      const { tagName = '', part = 'name' } = state;
      const [char] = next(TAG_PART_ENDS[part]) ?? [];

      if (char === '>') {
        state = contentElements.includes(tagName) ? { end: `</${tagName}` } : undefined;
      } else if (char === '=' && part === 'name') {
        state = { tagName, part: 'equal' };
      } else if (char && part === 'equal') {
        state = /["']/.test(char) ? { tagName, end: char } : { tagName, part: 'value' };
      } else if (char) {
        state = { tagName, part: 'name' };
      }
    }
  }

  return state;
};
