/**
 * Reading the JavaScript and JSX in MDX, just enough to tell where each piece ends, so no
 * JavaScript parser is needed.
 */

/* eslint-disable no-use-before-define -- the syntax is nested in each other */

import { matchAt } from '../../conversion/markdown/syntax.js';

/**
 * Regular expression to match the end of JavaScript code after which an expression starts, so a `/`
 * starts a regular expression literal rather than a division, and a `<` starts a JSX element rather
 * than a comparison.
 */
const EXPRESSION_START_REGEX = new RegExp(
  [
    '(?:^|',
    // Opening bracket, separator or operator
    String.raw`[([{,;:?=&|!~*%^<>]|(?<!\+)\+|(?<!-)-|`,
    String.raw`(?:^|[^\w$.])`,
    '(?:return|typeof|case|default|yield|await|in|of|do|else|void|delete|new)',
    String.raw`)\s*$`,
  ].join(''),
);

/**
 * Regular expression to match the end of code that can come before an expression, but hardly ever
 * before a regular expression literal, so a `/` is a division: a variable named `of`, or a JSX
 * element.
 */
const DIVIDEND_REGEX = /(?:(?:^|[^\w$.])of|\/>|<\/[\w$.:-]*>)\s*$/;
/**
 * Regular expression to match a regular expression literal.
 */
const REGEX_LITERAL_REGEX = /\/(?:[^\\/[\n]|\\.|\[(?:[^\\\]\n]|\\.)*\])+\/[a-z]*/y;
/**
 * Regular expression to match the start of a tag, capturing the slash of a closing tag and the
 * name. The name is empty for a fragment.
 */
const TAG_START_REGEX = /<(\/?)\s*((?:[\p{ID_Start}$_][\p{ID_Continue}$:.-]*)?)/uy;
/**
 * Regular expression to match the part of a tag that is neither a string nor an expression: the
 * names of the attributes, along with the `=` after them.
 */
const TAG_ATTRIBUTES_REGEX = /[\p{ID_Continue}$:.\-=\s]+/uy;

/**
 * Find the end of a comment.
 * @param {string} text Text.
 * @param {number} index Index.
 * @returns {number} End index, the same index if there is no comment, or `-1` if it isn’t closed.
 */
const skipComment = (text, index) => {
  if (text.startsWith('/*', index)) {
    const end = text.indexOf('*/', index + 2);

    return end === -1 ? -1 : end + 2;
  }

  if (text.startsWith('//', index)) {
    const end = text.indexOf('\n', index);

    return end === -1 ? text.length : end;
  }

  return index;
};

/**
 * Find the end of a template literal.
 * @param {string} text Text.
 * @param {number} start Index of the opening backtick.
 * @returns {number} End index, or `-1` if it isn’t closed.
 */
const skipTemplate = (text, start) => {
  let index = start + 1;

  while (index < text.length) {
    if (text[index] === '`') {
      return index + 1;
    }

    if (text[index] === '\\') {
      index += 2;
    } else if (text.startsWith('${', index)) {
      index = skipGroup(text, index + 1);

      if (index === -1) {
        return -1;
      }
    } else {
      index += 1;
    }
  }

  return -1;
};

/**
 * Read a tag.
 * @param {string} text Text.
 * @param {number} start Index of the `<`.
 * @returns {{ end: number, name: string, kind: 'open' | 'close' | 'self-closing' } | undefined}
 * Tag, or `undefined` if it can’t be read.
 */
export const readTag = (text, start) => {
  const [match, slash, name] = /** @type {RegExpExecArray} */ (
    matchAt(TAG_START_REGEX, text, start)
  );

  let index = start + match.length;

  while (index < text.length) {
    const char = text[index];

    if (char === '>') {
      return { end: index + 1, name, kind: slash ? 'close' : 'open' };
    }

    const commentEnd = skipComment(text, index);

    if (commentEnd === -1) {
      return undefined;
    }

    if (commentEnd > index) {
      index = commentEnd;
    } else if (/^\/\s*>/.test(text.slice(index, index + 20))) {
      return { end: text.indexOf('>', index) + 1, name, kind: 'self-closing' };
    } else if (char === '"' || char === "'") {
      // Unlike a JavaScript string, an attribute value has no escapes and can have line breaks
      index = text.indexOf(char, index + 1) + 1;
    } else if (char === '{') {
      index = skipGroup(text, index);
    } else {
      index += matchAt(TAG_ATTRIBUTES_REGEX, text, index)?.[0].length ?? -Infinity;
    }

    if (index <= 0) {
      return undefined;
    }
  }

  return undefined;
};

/**
 * Find the end of a JSX element within JavaScript, including its children.
 * @param {string} text Text.
 * @param {number} start Index of the `<`.
 * @returns {number} End index, or `-1` if it can’t be read.
 */
const skipElement = (text, start) => {
  let index = start;
  let depth = 0;

  while (index < text.length) {
    if (text[index] === '<') {
      const tag = readTag(text, index);

      if (!tag) {
        return -1;
      }

      depth += { open: 1, close: -1, 'self-closing': 0 }[tag.kind];
      index = tag.end;

      if (depth <= 0) {
        return index;
      }
    } else if (text[index] === '{') {
      index = skipGroup(text, index);

      if (index === -1) {
        return -1;
      }
    } else {
      // Anything else is text, including quotes
      index += 1;
    }
  }

  return -1;
};

/**
 * Find the end of the piece of JavaScript at the given index: a string, a comment, an expression in
 * brackets or anything else that can contain a bracket, or a single character.
 * @param {string} text Text.
 * @param {number} index Index.
 * @param {number} codeStart Index where the code starts, to tell what comes before the piece.
 * @returns {number} End index, or `-1` if the piece isn’t closed.
 */
const skipPiece = (text, index, codeStart) => {
  const char = text[index];

  if (char === '(' || char === '[' || char === '{') {
    return skipGroup(text, index);
  }

  if (char === '`') {
    return skipTemplate(text, index);
  }

  if (char === '"' || char === "'") {
    const [string] = matchAt(/(["'])(?:(?!\1)[^\\\n]|\\[^])*\1/y, text, index) ?? [];

    return string ? index + string.length : -1;
  }

  const commentEnd = skipComment(text, index);

  if (commentEnd !== index) {
    return commentEnd;
  }

  if (
    (char === '/' || char === '<') &&
    // Enough for the longest keyword and the whitespace around it
    EXPRESSION_START_REGEX.test(text.slice(Math.max(codeStart, index - 40), index))
  ) {
    if (char === '/') {
      return DIVIDEND_REGEX.test(text.slice(Math.max(codeStart, index - 40), index))
        ? index + 1
        : index + (matchAt(REGEX_LITERAL_REGEX, text, index)?.[0].length ?? 1);
    }

    if (/[\p{ID_Start}$_>]/u.test(text[index + 1] ?? '')) {
      return skipElement(text, index);
    }
  }

  return index + 1;
};

/**
 * Find the end of an expression in brackets.
 * @param {string} text Text.
 * @param {number} start Index of the opening bracket.
 * @returns {number} End index, or `-1` if the bracket isn’t closed.
 */
export function skipGroup(text, start) {
  const closingBracket = { '(': ')', '[': ']', '{': '}' }[text[start]];
  let index = start + 1;

  while (index < text.length) {
    if (text[index] === closingBracket) {
      return index + 1;
    }

    // Another closing bracket doesn’t match the opening one
    if (')]}'.includes(text[index])) {
      return -1;
    }

    index = skipPiece(text, index, start);

    if (index === -1) {
      return -1;
    }
  }

  return -1;
}

/**
 * Find the end of a block of `import` and `export` statements, which runs to a blank line outside
 * any brackets.
 * @param {string} text Text.
 * @param {number} start Index of the first statement.
 * @returns {number} End index, or `-1` if it can’t be read.
 */
export const skipEsm = (text, start) => {
  let index = start;

  while (index < text.length) {
    if (text[index] === '\n' && matchAt(/\n[ \t]*(?:\n|$)/y, text, index)) {
      return index;
    }

    index = skipPiece(text, index, start);

    if (index === -1) {
      return -1;
    }
  }

  return index;
};
