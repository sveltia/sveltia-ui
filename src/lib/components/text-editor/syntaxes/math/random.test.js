// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from '../../conversion/import.js';
import { findSyntaxTokens } from '../../conversion/markdown/custom-syntax/tokens.js';
import { createDocuments, createRandom, pick } from '#lib/test-utils/random-mdx.js';
import { withMath } from './index.js';

/**
 * Like the random tests of MDX, these put together documents that nobody would think of. To look
 * for more bugs, try other seeds and a higher count, e.g.
 * `MATH_TEST_SEED=2 MATH_TEST_COUNT=3000 pnpm vitest run --project unit syntaxes/math/random`.
 */
const SEED = Number(process.env.MATH_TEST_SEED ?? 1);
const COUNT = Number(process.env.MATH_TEST_COUNT ?? 300);

/**
 * Pieces of inline content, with math and what only looks like it.
 */
const INLINE = [
  'text',
  '**bold**',
  '_italic_',
  '`code $x$`',
  '[link](https://a.example)',
  '$x$',
  '$a_1 * b_2$',
  '$\\{ \\frac{a}{b} \\}$',
  '$\\$ x$',
  '$a < b > c$',
  '$[a](b)$',
  '$$e^{i\\pi}$$',
  '\\$5',
  '$5 and $10',
  '$10-$20',
  '**US$**',
  '_$5_',
  '[$](https://a.example)',
  'x$',
  'a_b * c',
];

/**
 * Display math, with lines that look like Markdown.
 */
const DISPLAY = [
  '$$\na_1 = b\n$$',
  '$$\n\\begin{aligned}\n- a &= b \\\\\n+ c\n\\end{aligned}\n$$',
  '$$\n# x\n> y\n\n1. z\n$$',
  '$$x_1 +\ny_2$$',
  '$$ | a | $$',
];

/**
 * Blocks.
 */
const BLOCKS = [
  (/** @type {() => string} */ line) => line(),
  (/** @type {() => string} */ line) => `# ${line()}`,
  (/** @type {() => string} */ line) => `- ${line()}\n- ${line()}`,
  (/** @type {() => string} */ line) => `> ${line()}`,
  (/** @type {() => string} */ line) =>
    `| a | b |\n| --- | --- |\n| ${line().replaceAll('|', '\\|')} | c |`,
  (/** @type {() => string} */ line) => `${line()}\n${line()}`,
];

/**
 * Create a random document.
 * @param {() => number} random Random number generator.
 * @returns {string} Markdown.
 */
const createMathDocument = (random) =>
  Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
    if (random() < 0.25) {
      const display = pick(random, DISPLAY);

      return random() < 0.5 ? display : `- a\n\n  ${display.replaceAll('\n', '\n  ')}`;
    }

    /**
     * Create a line of inline content.
     * @returns {string} Line.
     */
    const line = () =>
      Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(random, INLINE)).join(' ');

    return pick(random, BLOCKS)(line);
  }).join('\n\n');

/**
 * Import and export the given Markdown.
 * @param {string} markdown Markdown.
 * @param {object} config Editor configuration.
 * @returns {Promise<string>} Markdown.
 */
const roundTrip = async (markdown, config) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', ...config });
  const output = await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  disposeEditors();

  return output ?? '';
};

/**
 * Get the source of each piece of math and escaped `$`, without whitespace and quote markers.
 * @param {string} markdown Markdown.
 * @returns {string[]} Sources.
 */
const getMath = (markdown) =>
  findSyntaxTokens(markdown, withMath(undefined)).tokens.map(({ start, end }) =>
    markdown.slice(start, end).replace(/[\s>]|\\(?=\|)/g, ''),
  );

/**
 * Run a check on each document in order.
 * @param {string[]} documents Documents.
 * @param {(input: string) => Promise<object | undefined>} check Check, which returns a failure.
 * @returns {Promise<object[]>} Failures, shortest first.
 */
const findFailures = async (documents, check) => {
  /** @type {{ input: string }[]} */
  const failures = [];

  await documents.reduce(async (previous, input) => {
    await previous;

    const failure = await check(input);

    if (failure) {
      failures.push({ input, ...failure });
    }
  }, Promise.resolve());

  return failures.sort((a, b) => a.input.length - b.input.length).slice(0, 5);
};

afterEach(() => {
  disposeEditors();
});

describe('Random documents with math', () => {
  it('keeps every piece of math, and is stable', { timeout: 600000 }, async () => {
    const random = createRandom(SEED);

    const failures = await findFailures(
      Array.from({ length: COUNT }, () => createMathDocument(random)),
      async (input) => {
        const output = await roundTrip(input, { math: true });
        const again = await roundTrip(output, { math: true });

        return getMath(output).join() !== getMath(input).join() || again !== output
          ? { output, again }
          : undefined;
      },
    );

    expect(failures).toEqual([]);
  });

  it('reads MDX documents without math as before', { timeout: 600000 }, async () => {
    const documents = createDocuments(createRandom(SEED), COUNT / 3).filter(
      (document) => !document.includes('$'),
    );

    const failures = await findFailures(documents, async (input) => {
      const expected = await roundTrip(input, { format: 'mdx' });
      const output = await roundTrip(input, { format: 'mdx', math: true });

      return output === expected ? undefined : { expected, output };
    });

    expect(failures).toEqual([]);
  });
});
