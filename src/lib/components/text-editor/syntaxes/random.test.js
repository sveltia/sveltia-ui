// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { convertMarkdownToLexical } from '../conversion/import.js';
import { findSyntaxTokens } from '../conversion/markdown/custom-syntax/tokens.js';
import { createRandom, pick } from '#lib/test-utils/random-mdx.js';

/**
 * Pieces of documents of a syntax other than MDX.
 */
const INLINE = [
  'text',
  '**bold**',
  '_italic_',
  '`code {{ x }}`',
  '[link](https://a.example)',
  '{{ a }}',
  '{{ a | b: "c d" }}',
  '{# a * b #}',
  '{% assign a = "<b>" %}',
  '{% if a %}',
  '{% endif %}',
  'a < b',
  '{ c }',
];

/**
 * Blocks a line of the pieces can be in.
 * @type {((line: string) => string)[]}
 */
const BLOCKS = [
  (line) => line,
  (line) => `# ${line}`,
  (line) => `- ${line}`,
  (line) => `> ${line}`,
  (line) => `| a | b |\n| --- | --- |\n| ${line.replaceAll('|', '\\|')} | c |`,
  () => '{% for a in b %}\n\n{{ a }}\n\n{% endfor %}',
  () => '```\n{% raw %}\n```',
];

/**
 * Create a random document.
 * @param {() => number} random Random number generator.
 * @returns {string} Markdown.
 */
const createDocument = (random) =>
  Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
    const line = Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(random, INLINE));

    return pick(random, BLOCKS)(line.join(' '));
  }).join('\n\n');

/**
 * Import and export the given Markdown.
 * @param {string} markdown Markdown.
 * @returns {Promise<string>} Markdown.
 */
const roundTrip = async (markdown) => {
  const { editor, enabledTransformers } = createEditor({
    format: 'markdown',
    syntax: liquidSyntax,
  });

  const output = await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  disposeEditors();

  return output ?? '';
};

/**
 * Get the source of each piece of syntax.
 * @param {string} markdown Markdown.
 * @returns {string[]} Sources.
 */
const getSources = (markdown) =>
  findSyntaxTokens(markdown, liquidSyntax).tokens.map(({ start, end }) =>
    markdown.slice(start, end),
  );

afterEach(() => {
  disposeEditors();
});

describe('Random documents of a syntax other than MDX', () => {
  it('keeps every piece of syntax, and is stable', { timeout: 600000 }, async () => {
    const random = createRandom(Number(process.env.SYNTAX_TEST_SEED ?? 1));
    const count = Number(process.env.SYNTAX_TEST_COUNT ?? 300);
    /** @type {object[]} */
    const failures = [];

    await Array.from({ length: count }, () => createDocument(random)).reduce(
      async (previous, input) => {
        await previous;

        const output = await roundTrip(input);
        const again = await roundTrip(output);

        if (getSources(output).join() !== getSources(input).join() || again !== output) {
          failures.push({ input, output, again });
        }
      },
      Promise.resolve(),
    );

    expect(failures.slice(0, 5)).toEqual([]);
  });
});
