/**
 * A small syntax like Liquid, to test what a syntax other than MDX gets from the text editor.
 */

/**
 * @import {
 * TextEditorSyntax,
 * TextEditorSyntaxTags,
 * TextEditorSyntaxTokenReader,
 * TextEditorSyntaxValue,
 * } from '#lib/typedefs.js';
 */

/**
 * Names of the Liquid tags that come with an `end` tag.
 */
const PAIRED_TAGS = new Set(['capture', 'case', 'for', 'if', 'unless']);

/**
 * Read the token of the Liquid syntax at the given index.
 * @type {TextEditorSyntaxTokenReader}
 */
const readToken = (text, start, { isBlockStart }) => {
  const opening = text.slice(start, start + 2);
  const closing = { '{%': '%}', '{{': '}}', '{#': '#}' }[opening];

  if (!closing) {
    return null;
  }

  const end = text.indexOf(closing, start + 2);

  if (end === -1) {
    return undefined;
  }

  const source = text.slice(start, end + 2);

  if (isBlockStart && /^\{%-?\s*extends\b/.test(source)) {
    return { type: 'statement', start, end: end + 2 };
  }

  if (opening === '{{') {
    return { type: 'expression', start, end: end + 2 };
  }

  if (opening === '{#') {
    return { type: 'comment', start, end: end + 2 };
  }

  const [, isEnd, name] = /** @type {RegExpMatchArray} */ (source.match(/^\{%-?\s*(end)?(\w+)/));
  const isPaired = PAIRED_TAGS.has(name);

  return {
    type: 'tag',
    start,
    end: end + 2,
    name,
    kind: isPaired ? (isEnd ? 'close' : 'open') : 'self-closing',
  };
};

/**
 * Regular expression to match the next argument of a tag, capturing the name, if any, and the
 * value, which is a string, a number or a boolean.
 */
const ARGUMENT_REGEX = /\s*(?:(\w+)\s*=\s*)?("[^"\n]*"|-?\d+(?:\.\d+)?\b|true\b|false\b)/y;

/**
 * Read the source of a Liquid tag, like `{% name "positional" key=1 flag=true %}`, where a
 * positional argument is named by its position, with its `end` tag for the paired ones.
 * @param {string} source Source.
 * @returns {ReturnType<TextEditorSyntaxTags['read']>} Tag.
 */
const readTag = (source) => {
  const [, name, args] = source.match(/^\{%-?\s*(\w+)((?:[^%]|%(?!\}))*?)-?%\}/) ?? [];

  if (!name || /^end/.test(name)) {
    return undefined;
  }

  const open = /** @type {string} */ (source.match(/^\{%[^]*?%\}/)?.[0]);
  /** @type {Record<string, TextEditorSyntaxValue>} */
  const attributes = {};
  let index = 0;
  let position = 0;

  while (args.slice(index).trim()) {
    ARGUMENT_REGEX.lastIndex = index;

    const [match, key, value] = ARGUMENT_REGEX.exec(args) ?? [];

    if (!match) {
      return undefined;
    }

    attributes[key ?? String(position)] = JSON.parse(value);
    position += key ? 0 : 1;
    index += match.length;
  }

  if (open === source) {
    return { name, kind: 'self-closing', attributes };
  }

  const closing = `{% end${name} %}`;

  return source.endsWith(closing)
    ? { name, kind: 'open', attributes, content: source.slice(open.length, -closing.length) }
    : undefined;
};

/**
 * Write a Liquid tag.
 * @param {Parameters<TextEditorSyntaxTags['write']>[0]} parts Parts of the tag.
 * @returns {string} Source.
 */
const writeTag = ({ name, attributes, children, inline = false }) => {
  const args = Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${/^\d+$/.test(key) ? '' : `${key}=`}${JSON.stringify(value)}`);

  const open = `{% ${[name, ...args].join(' ')} %}`;

  if (!children) {
    return PAIRED_TAGS.has(name) ? `${open}{% end${name} %}` : open;
  }

  return inline ? `${open}${children}{% end${name} %}` : `${open}\n${children}\n{% end${name} %}`;
};

/**
 * Tags of Liquid.
 * @type {TextEditorSyntaxTags}
 */
const tags = { read: readTag, write: writeTag };

/**
 * A syntax like Liquid, to test what a syntax other than MDX gets: `{% tag %}` and its `end` tag
 * for the ones in {@link PAIRED_TAGS}, `{% tag %}` alone for the others, `{{ output }}` and
 * `{# comment #}`, and `{% extends %}` for a statement. The HTML is left alone, unlike MDX.
 * @type {TextEditorSyntax}
 */
export const liquidSyntax = {
  name: 'liquid',
  startCharacters: '{',
  escapeCharacters: '{',
  readToken,
  /**
   * Format a tag as the Liquid code that writes it.
   * @param {string} name Name.
   * @param {'open' | 'close'} kind Kind.
   * @returns {string} Tag.
   */
  formatTag: (name, kind) => (kind === 'close' ? `{% end${name} %}` : `{% ${name} %}`),
  allowSplitTags: true,
  tags,
};

/**
 * The same syntax that also reads the destination of a link or an image, like Hugo’s shortcodes in
 * `[a]({{< ref "a.md" >}})` would.
 * @type {TextEditorSyntax}
 */
export const liquidLinksSyntax = {
  ...liquidSyntax,
  name: 'liquid-links',
  readsLinkDestinations: true,
};
