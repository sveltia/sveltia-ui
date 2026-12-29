// @vitest-environment happy-dom

/**
 * Images and links over lines, which Lexical can’t read line by line.
 */

import { $createHeadingNode as createHeadingNode } from '@lexical/rich-text';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $getRoot as getRoot } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { createComponent } from '#lib/test-utils/editor-component.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from '../import.js';
import { exportMarkdown } from '../update.js';
import { joinMultilineLinks } from './multiline-links.js';

/**
 * @import { LinkNode } from '@lexical/link';
 * @import { ElementNode } from 'lexical';
 */

/**
 * Create a component for images, like that of an app, which reads line breaks in the alt text and
 * the title.
 * @returns {any} Component.
 */
const createImage = () =>
  createComponent('image', /!\[([^\]]*)\]\(\s*([^()\s]*)(?:\s+"([^"]*)")?\)/, {
    /**
     * Write an image.
     * @param {string[]} captures Alt text, source and title.
     * @returns {string} Markdown.
     */
    getMarkdown: ([alt, src, title]) => `![${alt}](${src}${title ? ` "${title}"` : ''})`,
  });

/**
 * Create a component for images that accepts spaces in the URL.
 * @returns {any} Component.
 */
const createImageWithSpaces = () =>
  createComponent('image', /!\[([^\]]*)\]\(([^"]*?\.jpg)\)/, {
    /**
     * Write an image.
     * @param {string[]} captures Alt text and source.
     * @returns {string} Markdown.
     */
    getMarkdown: ([alt, src]) => `![${alt}](${src})`,
  });

/**
 * Editor components in the editors to test.
 * @type {[string, () => any[]][]}
 */
const COMPONENT_SETS = [
  ['no component', () => []],
  ['an image component', () => [createImage()]],
];

/**
 * Import Markdown and export it again.
 * @param {string} markdown Markdown.
 * @param {any[]} [components] Editor components.
 * @param {'markdown' | 'mdx'} [format] Value format.
 * @returns {Promise<string | undefined>} Markdown.
 */
const convert = async (markdown, components = [], format = 'markdown') => {
  const { editor, enabledTransformers } = createEditor({ format, components });

  return convertMarkdownToLexical(editor, markdown, enabledTransformers);
};

afterEach(() => {
  disposeEditors();
});

describe.each(COMPONENT_SETS)('an image or a link over lines with %s', (_name, getComponents) => {
  it.each([
    ['![a\nb](/a.png)'],
    ['x ![a\nb](/a.png) y'],
    ['![a](/a.png "t\nu")'],
    ['![a\nb\nc](/a.png "d\ne")'],
    ['[a](/l "t\nu")'],
    ['![a  \nb](/a.png)'],
    ['![a\\\nb](/a.png)'],
    ['![a\\\\\nb](/a.png)'],
    ['![a\\\\\\\nb](/a.png)'],
    ['[![a\nb](/a.png)](/l)'],
    ['[![a](/a.png)](/l "a\nb")'],
    ['> ![a\n> b](/a.png)'],
    ['- ![a\n  b](/a.png)'],
    ['<div>\n![a\nb](/a.png)\n</div>'],
  ])('keeps %j', async (markdown) => {
    await expect(convert(markdown, getComponents())).resolves.toBe(markdown);
  });

  // Whitespace in the parentheses isn’t part of the link, so it’s written as the editor does
  it.each([
    ['[a](/l\n"title")', '[a](/l "title")'],
    ['[a](\n/l)', '[a](/l)'],
    ['[a](/l\n)', '[a](/l)'],
    ['![a](/a.png\n"title")', '![a](/a.png "title")'],
    ['![a](\n/a.png)', '![a](/a.png)'],
    ['> [a](/l\n> "x")', '> [a](/l "x")'],
    ['**[a](/l\n"t")**', '**[a](/l "t")**'],
  ])('keeps the link of %j', async (markdown, result) => {
    await expect(convert(markdown, getComponents())).resolves.toBe(result);
  });
});

describe('an image with spaces in its URL', () => {
  it('keeps a line break in its alt text', async () => {
    const markdown = '![a\nb](image (1).jpg)';

    await expect(convert(markdown, [createImageWithSpaces()])).resolves.toBe(markdown);
  });
});

describe('joinMultilineLinks', () => {
  it('joins the lines of an image, and keeps them as they were', () => {
    expect(joinMultilineLinks('x\n\n> ![a\n> b](c)\n> d')).toEqual({
      markdown: 'x\n\n> ![a\uFDDEb](c)\n> d',
      joinedLines: Object.assign([], { 2: '> ![a\n> b](c)' }),
    });
  });

  it.each([
    ['a link text, which is split instead', '[a\nb](c)'],
    ['code', '```\n![a\nb](c)\n```'],
    ['indented code', '    ![a\n    b](c)'],
    ['an HTML block', '<div>\n![a\nb](c)\n</div>'],
    ['table rows', '| ![a |\n| b](c) |'],
    ['escaped brackets', '\\[a](b\n"c")'],
    ['a destination without a `[`', 'a](b\n"c")'],
    ['text that isn’t a link', '![a](b\nc d)'],
    ['separate paragraphs', '![a\n\nb](c)'],
    ['a list item', '![a\n- b](c)'],
    ['a link around a link', '[a [b](c)](d\n"e")'],
    ['an HTML block in a list item', '1. <!--[a](\nb)'],
    ['an HTML block in a blockquote', '> <!--[a](\n> b)'],
  ])('leaves %s as is', (_label, markdown) => {
    expect(joinMultilineLinks(markdown)).toEqual({ markdown, joinedLines: [] });
  });

  it.each([
    ['](a'],
    ['[a](x "'],
    ['['],
    ['![a](((('],
    ['[x](y) '],
    ['[![a](b) '],
    ['![a]("'],
    ['![a](x "y" ('],
    ['<a '],
    ['<a\n'],
    ['<!--'],
    ['<?'],
    ['<![CDATA['],
    ['<a b="'],
  ])('takes linear time on repeated %j', (unit) => {
    expectLinearTime(
      (size) => `x\n${'['.repeat(size)}${unit.repeat(size)}`,
      joinMultilineLinks,
      2000,
    );
  });
});

describe('the title of a link over lines', () => {
  /**
   * Import Markdown, change the link, and export the content.
   * @param {(link: LinkNode) => void} $change Function to change the link.
   * @returns {Promise<string>} Markdown.
   */
  const exportChanged = async ($change) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, '[a](/l "b\nc")', enabledTransformers);
    editor.update(
      () => {
        const paragraph = /** @type {ElementNode} */ (getRoot().getFirstChild());
        const link = paragraph.getChildren().find(isLinkNode);

        $change(/** @type {LinkNode} */ (link));
      },
      { discrete: true },
    );

    return editor.read(() => exportMarkdown(enabledTransformers));
  };

  it('keeps a changed title on one line', async () => {
    await expect(
      exportChanged((link) => {
        link.setTitle('d\ne');
      }),
    ).resolves.toBe('[a](/l "d&#10;e")');
  });

  it('keeps the title on one line in a heading', async () => {
    await expect(
      exportChanged((link) => {
        const heading = createHeadingNode('h1');

        link.getParentOrThrow().replace(heading);
        heading.append(link);
      }),
    ).resolves.toBe('# [a](/l "b&#10;c")');
  });

  it.each([['[a](/l "b\n&#10;c")'], ['[a](/l "b\n&#10;# c")'], ['[a](/l "b\n&#10;--|--")']])(
    'stays as written in %j',
    async (markdown) => {
      await expect(convert(markdown)).resolves.toBe(markdown);
    },
  );

  it('doesn’t end the paragraph', async () => {
    await expect(
      exportChanged((link) => {
        link.setTitle('b\n\n# c');
      }),
    ).resolves.toBe('[a](/l "b&#10;&#10;# c")');
  });

  it('keeps a reference to a line break', async () => {
    await expect(convert('[a](/l "b&#10;c")')).resolves.toBe('[a](/l "b&#10;c")');
  });
});

describe('a block component after an image over lines', () => {
  /**
   * Create a component spanning lines.
   * @param {RegExp} [pattern] Pattern.
   * @returns {any} Component.
   */
  const createBlock = (pattern = /^<<\n([^]*?)\n>>/) =>
    createComponent('block', pattern, {
      inline: false,
      /**
       * Write a block.
       * @param {string[]} captures Body.
       * @returns {string} Markdown.
       */
      getMarkdown: ([body]) => `<<\n${body}\n>>`,
    });

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'gets the lines as they are in %s, and ends where it does',
    async (format) => {
      const markdown = '<<\n![a\nb](/a.png)\n[c](/d\n"e")\n>>\n\nafter';

      await expect(convert(markdown, [createBlock()], format)).resolves.toBe(markdown);
    },
  );

  it('is left as text if it ends within a joined line', async () => {
    await expect(convert('<<\n![a\nb](/a.png)\n>>', [createBlock(/^<<\n!\[a/)])).resolves.toBe(
      '<<\n![a\nb](/a.png)\n>>',
    );
  });
});
