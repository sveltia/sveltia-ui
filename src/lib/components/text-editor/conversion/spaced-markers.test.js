// @vitest-environment happy-dom

import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createComponent } from '#lib/test-utils/editor-component.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { exportMarkdown } from './update.js';

/**
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

/**
 * Import the given Markdown after an introduction, edit the introduction, and export the content
 * without it.
 * @param {string} markdown Markdown.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<{ markdown: string, texts: [text: string, format: number][] }>} Markdown, and
 * the text nodes it was imported to.
 */
const roundTrip = async (markdown, config = {}) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', ...config });

  await convertMarkdownToLexical(editor, `Intro.\n\n${markdown}`, enabledTransformers);

  editor.update(
    () => {
      getRoot().getAllTextNodes()[0].setTextContent('Intro');
    },
    { discrete: true },
  );

  return editor.read(() => ({
    markdown: exportMarkdown(enabledTransformers).replace(/^Intro\n\n/, ''),
    texts: getRoot()
      .getAllTextNodes()
      .slice(1)
      .map((node) => [node.getTextContent(), node.getFormat()]),
  }));
};

/**
 * Export a paragraph with the given text, as if it were typed.
 * @param {string} text Text.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {string} Markdown.
 */
const exportTyped = (text, config = {}) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', ...config });

  editor.update(
    () => {
      getRoot()
        .clear()
        .append(createParagraphNode().append(createTextNode(text)));
    },
    { discrete: true },
  );

  return editor.read(() => exportMarkdown(enabledTransformers));
};

afterEach(() => {
  disposeEditors();
});

describe.each([
  ['Markdown', {}],
  ['Markdown with math', { math: true }],
  ['MDX', { format: /** @type {const} */ ('mdx') }],
])('Markers with a space on both sides in %s', (_label, config) => {
  it.each([
    'PBF = 1.34 * BMI * 12.47',
    'a ** b ** c',
    'a _ b _ c',
    'a ~ b ~~ c',
    '- a * b * c',
    '## a * b * c',
    '> a * b * c',
    '| a * b |\n| --- |\n| 1 * 2 * 3 |',
    '**a * b * c**',
    '_a * b * c_',
    '[a * b * c](/d)',
    '**Note:** a * b * c, _d_',
    '**Note**: a * b * c',
    '`x` is a * b * c',
    'a * b\nc * d',
    'a * b _c_ * d',
    '**0.988** * BMI + _x_ * y',
    '[a](/b) * c',
    '`x` * y',
    '(**a * b**) * c',
    '**a * b**~~c~~',
    '<b>a</b> * b',
  ])('are kept as written: %j', async (markdown) => {
    expect((await roundTrip(markdown, config)).markdown).toBe(markdown);
  });

  it.each(['a * b * c', 'a * b ** c * d ** e', 'a _ b _ c', '2 * 3 * 4', '本 * 語 * 字'])(
    'are read back as the same text once typed: %j',
    async (text) => {
      const markdown = exportTyped(text, config);

      expect(markdown).toBe(text);
      expect((await roundTrip(markdown, config)).texts).toEqual([[text, 0]]);
    },
  );

  it.each([
    ['* a * b', '\\* a * b'],
    ['* * *', '\\* \\* \\*'],
    ['  * a', '  \\* a'],
    ['_ _ _', '\\_ \\_ \\_'],
    ['*a * b*', '\\*a * b\\*'],
    ['a *b * c* d', 'a \\*b * c\\* d'],
    ['a* b *c', 'a\\* b \\*c'],
    ['a*b*c', 'a\\*b\\*c'],
    ['a *', 'a \\*'],
    ['a *_ b', 'a \\*\\_ b'],
    [': * a', ': \\* a'],
    [' * a * b', ' \\* a * b'],
    ['a\u00a0* b *\u00a0c', 'a\u00a0\\* b \\*\u00a0c'],
    ['a1. * b', 'a1. * b'],
    ['1. * a * b', '1\\. \\* a * b'],
    // Read as emphasis by kramdown
    ['a *** b *** c', 'a \\*\\*\\* b \\*\\*\\* c'],
  ])('are told from the others: %j', async (text, markdown) => {
    expect(exportTyped(text, config)).toBe(markdown);
    expect((await roundTrip(markdown, config)).texts.map(([t]) => t).join('')).toBe(text);
  });

  it.each(['&copy; \\* a', '**a**\n\\* b', 'a \\* https&#58;//b.c/d**e**'])(
    'stay escaped where the line or a format needs it: %j',
    async (markdown) => {
      expect((await roundTrip(markdown, config)).markdown).toBe(markdown);
    },
  );

  it('lose an escape that isn’t needed, like that of an underscore within a word', async () => {
    expect((await roundTrip('a \\* b\\_c \\*d\\*', config)).markdown).toBe('a * b_c \\*d\\*');
  });
});

describe('Formulas in Liquid tags', () => {
  it.each([
    '{% include math formula="PBF = \\frac{0.988 * BMI + 0.344 * weight (kg) + 0.094 * age ' +
      '- 30.18}{height (m)^2}" %}',
    '{% include math formula="a*b*c + x_1*y_2*z" %}',
  ])('are kept as written: %j', async (markdown) => {
    expect((await roundTrip(markdown)).markdown).toBe(markdown);
  });
});

describe('Markers something else can read', () => {
  /**
   * Export a paragraph with the given text nodes.
   * @param {[text: string, format?: import('lexical').TextFormatType][]} nodes Text and format of
   * each node.
   * @returns {string} Markdown.
   */
  const exportNodes = (nodes) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    editor.update(
      () => {
        getRoot()
          .clear()
          .append(
            createParagraphNode().append(
              ...nodes.map(([text, format]) => {
                const node = createTextNode(text);

                return format ? node.toggleFormat(format) : node;
              }),
            ),
          );
      },
      { discrete: true },
    );

    return editor.read(() => exportMarkdown(enabledTransformers));
  };

  it('stay escaped after a number that can be a list marker', () => {
    expect(exportNodes([[' ', 'bold'], ['1. * a * b']])).toBe(' 1\\. \\* a * b');
    expect(exportNodes([[' ', 'bold'], ['12) * * a']])).toBe(' 12\\) \\* \\* a');
    expect(exportNodes([['1.', 'bold'], [' * a * b']])).toBe('**1.** \\* a * b');
    expect(exportNodes([['1.5', 'bold'], [' * a']])).toBe('**1.5** * a');
  });

  it('stay escaped next to a character that is whitespace to JavaScript only', () => {
    expect(exportNodes([['a * b', 'italic'], ['\u2028c']])).toBe('_a \\* b_&#8232;c');
    expect(exportNodes([['a * b', 'italic'], ['\u3000c']])).toBe('_a * b_\u3000c');
  });

  it.each([
    ['see * note * here', / \* (\w+) \* /, 'see \\* note \\* here'],
    ['press _ Enter _ now', /_ (\w+) _/, 'press \\_ Enter \\_ now'],
    ['x ~~ spoiler ~~ y', /~~ (.+?) ~~/g, 'x \\~\\~ spoiler \\~\\~ y'],
    ['a * b', /~~ (.+?) ~~/, 'a * b'],
    ['a * [[b]] * c', /\[\[(.+?)\]\]/, 'a * [[b]] * c'],
  ])('stay escaped where they make an editor component: %j', (text, pattern, markdown) => {
    const components = [createComponent('test', pattern)];

    expect(exportTyped(text, { components })).toBe(markdown);
    expect(exportTyped(text, { components, format: 'mdx' })).toBe(markdown);
  });

  it('stay escaped where they start the syntax of the editor', () => {
    const syntax = {
      name: 'test',
      startCharacters: '~',
      /**
       * Read a token like `~ name ~`.
       * @param {string} text Text.
       * @param {number} start Index.
       * @returns {any} Token, if any.
       */
      readToken: (text, start) => {
        const [source] = text.slice(start).match(/^~ \w+ ~/) ?? [];

        return source ? { type: 'expression', start, end: start + source.length } : null;
      },
    };

    expect(exportTyped('a ~ b ~ c * d', { syntax })).toBe('a \\~ b \\~ c * d');
  });
});
