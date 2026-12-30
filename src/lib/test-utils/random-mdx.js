/**
 * Helpers to test the MDX support of the rich text editor with random documents, checked with the
 * parser MDX itself uses. Everything is created from a seed, so a failure can be reproduced.
 */

/* eslint-disable no-use-before-define -- blocks are nested in each other */

import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

/**
 * Random number generator that returns a number from 0 to 1, excluding 1, like `Math.random()`.
 * @typedef {() => number} Random
 */

const parser = unified().use(remarkParse).use(remarkMdx).use(remarkGfm);

/**
 * Check if the given string is valid MDX.
 * @param {string} value MDX.
 * @returns {boolean} Result.
 */
export const isValidMdx = (value) => {
  try {
    parser.parse(value);

    return true;
  } catch {
    return false;
  }
};

/**
 * Get the content of the code blocks in the given MDX.
 * @param {string} value Valid MDX.
 * @returns {string[]} Code.
 */
export const getCode = (value) => {
  /**
   * Get the code in the given node.
   * @param {any} node Node.
   * @returns {string[]} Code.
   */
  const getNodeCode = ({ type, value: code, children = [] }) =>
    type === 'code' ? [code] : children.flatMap(getNodeCode);

  return getNodeCode(parser.parse(value));
};

/**
 * Get the syntax tree of the given MDX, without what depends on the number of blank lines.
 * @param {string} value Valid MDX.
 * @returns {string} Tree as JSON.
 */
export const getTree = (value) =>
  JSON.stringify(parser.parse(value), (key, item) =>
    // Positions, whether a list has blank lines, and the parsed JavaScript
    ['position', 'spread', 'data'].includes(key) ? undefined : item,
  );

/**
 * Create a random number generator that always returns the same numbers for the same seed.
 * @param {number} seed Seed.
 * @returns {Random} Generator.
 * @see https://gist.github.com/tommyettinger/46a874533244883189143505d203312c
 */
export const createRandom = (seed) => {
  let state = seed;

  /* eslint-disable no-bitwise */
  return () => {
    state = (state + 0x6d2b79f5) | 0;

    let value = Math.imul(state ^ (state >>> 15), 1 | state);

    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  /* eslint-enable no-bitwise */
};

/**
 * Pick a random item.
 * @template T
 * @param {Random} random Random number generator.
 * @param {T[]} items Items.
 * @returns {T} Item.
 */
export const pick = (random, items) => items[Math.floor(random() * items.length)];

/**
 * Expressions, including ones over lines and with braces or Markdown syntax in a string.
 */
const EXPRESSIONS = [
  '{a}',
  '{a * b * c}',
  '{"}"}',
  "{'*x*'}",
  '{`a ${b} _c_`}', // eslint-disable-line no-template-curly-in-string
  '{/* *n* */}',
  '{f({ a: [1, 2] })}',
  '{x ? <b>y</b> : null}',
  '{a\n  + b}',
  '{l.map((i) => (\n  <li key={i}>{i}</li>\n))}',
  '{a && <C d="}" />}',
];

/**
 * Self-closing tags, with all kinds of attributes.
 */
const SELF_CLOSING_TAGS = [
  '<A />',
  '<A.B c="d" />',
  '<A b={c * d} />',
  '<A\n  b="c"\n  d={{ e: 1 }}\n/>',
  '<A {...b} />',
  "<A b='c_d_' />",
  '<a:b />',
  '<br />',
];

/**
 * Inline Markdown, including text that looks like syntax.
 */
const TEXTS = [
  'a',
  'https://a.b/c',
  '**bold**',
  '_it_',
  '`code`',
  '`{c}`',
  '~~s~~',
  '[link](/u)',
  '[l *i* k](/u "t")',
  '![i](/p.png)',
  '**b _i_ b**',
  'x_y_z',
  '1 < 2',
  '\\{e\\}',
  '\\<f',
  '\\*s\\*',
  'a & b',
  '&copy;',
  'C:\\dir',
  "don't",
];

/**
 * Create a random MDX document out of small pieces, nested in each other. It’s not always valid.
 * @param {Random} random Random number generator.
 * @param {object} [options] Options.
 * @param {boolean} [options.hasElements] Whether to include elements with an opening and a closing
 * tag, which an edit can split.
 * @returns {string} MDX.
 */
const createDocument = (random, { hasElements = true } = {}) => {
  /**
   * Call one of the given functions at random.
   * @param {(() => string)[]} creators Functions.
   * @returns {string} Result.
   */
  const create = (creators) => pick(random, creators)();

  /**
   * Create as many pieces, up to the given number.
   * @param {number} max Maximum number.
   * @param {() => string} creator Function to create a piece.
   * @returns {string[]} Pieces.
   */
  const createSome = (max, creator) =>
    Array.from({ length: 1 + Math.floor(random() * max) }, creator);

  /**
   * Add the given string before each line but the first one.
   * @param {string} text Text.
   * @param {string} prefix String.
   * @returns {string} Text.
   */
  const prefixLines = (text, prefix) => text.replace(/\n(?=.)/g, `\n${prefix}`);
  /**
   * Pick a piece of text.
   * @returns {string} Markdown.
   */
  const text = () => pick(random, TEXTS);
  /**
   * Pick an expression.
   * @returns {string} Markdown.
   */
  const expression = () => pick(random, EXPRESSIONS);
  /**
   * Pick a self-closing tag.
   * @returns {string} Markdown.
   */
  const tag = () => pick(random, SELF_CLOSING_TAGS);

  /**
   * Create a piece of inline content.
   * @returns {string} Markdown.
   */
  const piece = () =>
    create([
      text,
      text,
      expression,
      tag,
      () => `**${expression()}**`,
      () => `_${tag()}_`,
      () => `[${expression()}](/u)`,
      ...(hasElements
        ? [
            () => `<i>${text()}</i>`,
            () => `**<i>${text()}</i>**`,
            () => `<b>${text()} ${expression()}</b>`,
          ]
        : []),
    ]);

  /**
   * Create inline content, which can have line breaks.
   * @returns {string} Markdown.
   */
  const line = () => createSome(4, piece).join(pick(random, [' ', ' ', '', '\n']));
  /**
   * Create inline content on a single line.
   * @returns {string} Markdown.
   */
  const singleLine = () => line().replace(/\s*\n\s*/g, ' ');

  /**
   * Create the content of a table cell.
   * @returns {string} Markdown.
   */
  const cell = () =>
    piece()
      .replace(/\s*\n\s*/g, ' ')
      .replaceAll('|', '\\|');

  /**
   * Create a block.
   * @param {number} depth Nesting level.
   * @returns {string} Block.
   */
  const block = (depth) =>
    create([
      line,
      line,
      tag,
      expression,
      () => `${'#'.repeat(1 + Math.floor(random() * 3))} ${singleLine()}`,
      () => `${line()}\n${pick(random, ['===', '---'])}`,
      () => pick(random, ['---', '***']),
      () => '```js\nconst a = { b: 1 };\n<A>\n```',
      () => '~~~yaml\na:\n  - b: {c}\n    d: e\n  f: g\n~~~',
      () => `- ${prefixLines(line(), '  ')}\n- ${prefixLines(line(), '  ')}`,
      () => `1. ${prefixLines(line(), '   ')}\n2. ${text()}`,
      () => `- a\n  - ${prefixLines(line(), '    ')}`,
      () => `- ${text()}\n\n  ${prefixLines(depth < 2 ? block(depth + 1) : text(), '  ')}`,
      () => `> ${blocks(depth + 1).replaceAll('\n', '\n> ')}`.replace(/ +$/gm, ''),
      () => `| a | b |\n| --- | --- |\n| ${cell()} | ${cell()} |`,
      ...(hasElements
        ? [
            () => `<W>\n${blocks(depth + 1)}\n</W>`,
            () => `<W>\n\n${blocks(depth + 1)}\n\n</W>`,
            () => `<W>\n  ${prefixLines(blocks(depth + 1), '  ')}\n</W>`,
            () => `<W>${singleLine()}</W>`,
          ]
        : []),
    ]);

  /**
   * Create some blocks.
   * @param {number} depth Nesting level.
   * @returns {string} Blocks.
   */
  function blocks(depth) {
    return createSome(depth > 1 ? 1 : 3, () => block(depth)).join(
      pick(random, ['\n\n', '\n\n', '\n\n', '\n']),
    );
  }

  const statements = "import A from 'a'\nexport const b = { c: 1 }\n\n";

  return `${random() < 0.2 ? statements : ''}${blocks(0)}`;
};

/**
 * Create random MDX documents, all valid and different.
 * @param {Random} random Random number generator.
 * @param {number} count Number of documents.
 * @param {Parameters<typeof createDocument>[1]} [options] Options; see {@link createDocument}.
 * @returns {string[]} Documents.
 */
export const createDocuments = (random, count, options) => {
  /** @type {Set<string>} */
  const documents = new Set();

  while (documents.size < count) {
    const document = createDocument(random, options);

    if (isValidMdx(document)) {
      documents.add(document);
    }
  }

  return [...documents];
};
