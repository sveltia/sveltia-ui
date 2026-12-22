// @vitest-environment happy-dom

/**
 * Round trips of links with images in their text, with and without editor components for images.
 */

import { $isLinkNode as isLinkNode } from '@lexical/link';
import { LINK as LEXICAL_LINK } from '@lexical/markdown';
import { $getRoot as getRoot, $isDecoratorNode as isDecoratorNode } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { createComponent } from '#lib/test-utils/editor-component.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from '../import.js';
import { LINK_RESOURCE_SOURCE } from '../markdown/link-image-syntax.js';
import { exportMarkdown } from '../update.js';
import { IMAGE_IN_LINK, LINK_WITH_IMAGE } from './linked-image.js';

/**
 * @import { LinkNode } from '@lexical/link';
 */

/**
 * Create a component for images, like that of an app.
 * @returns {any} Component.
 */
const createImage = () =>
  createComponent('image', /!\[([^\]]*)\]\(([^()\s]*)(?: "([^"]*)")?\)/, {
    /**
     * Write an image.
     * @param {string[]} captures Alt text, source and title.
     * @returns {string} Markdown.
     */
    getMarkdown: ([alt, src, title]) => `![${alt}](${src}${title ? ` "${title}"` : ''})`,
  });

/**
 * Create a component for images with a link around them, like that of an app.
 * @returns {any} Component.
 */
const createLinkedImage = () =>
  createComponent('linked-image', /\[!\[([^\]]*)\]\(([^()\s]*)\)\]\(([^()\s]*)\)/, {
    /**
     * Write a linked image.
     * @param {string[]} captures Alt text, source and URL.
     * @returns {string} Markdown.
     */
    getMarkdown: ([alt, src, url]) => `[![${alt}](${src})](${url})`,
  });

/**
 * Editor components in the editors to test.
 * @type {[string, () => any[]][]}
 */
const COMPONENT_SETS = [
  ['no component', () => []],
  ['an image component', () => [createImage()]],
  ['image and linked image components', () => [createLinkedImage(), createImage()]],
];

/**
 * Import Markdown and export it again.
 * @param {string} markdown Markdown.
 * @param {any[]} components Editor components.
 * @returns {Promise<string | undefined>} Markdown.
 */
const convert = async (markdown, components) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });

  return convertMarkdownToLexical(editor, markdown, enabledTransformers);
};

afterEach(() => {
  disposeEditors();
});

describe.each(COMPONENT_SETS)(
  'a link with an image in its text with %s',
  (_name, getComponents) => {
    it.each([
      ['[![a](/a.png)](/l)'],
      ['[![a](/a.png) text](/l)'],
      ['[text ![a](/a.png)](/l)'],
      ['[![a](/a.png) **text**](/l "T")'],
      ['[![a](/a.svg)](/x) [![b](/b.svg)](/y)'],
      ['[![a](/a.svg) ![b](/b.svg)](/y)'],
      ['[![a](/a.svg)![b](/b.svg)](/y "T")'],
      ['[![Photo [1]](/a.png) t](/l)'],
      ['[![a](<my a.png>) t](<my l>)'],
      ['[![a](/a.png)\ntext](/l)'],
      ['[\n![a](/a.png)\n](/l)'],
      ['**[![a](/a.png) t](/l)**'],
      ['_[t ![a](/a.png)](/l)_'],
      ['**[![a](/a.png) ![b](/b.png)](/l)** x'],
      ['~~[![a](/a.png) ![b](/b.png)](/l)~~'],
      ['**[a `** **` ![b](/b.png)](/l)**'],
      ['- [![a](/a.png) t](/l)'],
      ['> [![a](/a.png) t](/l)'],
      ['# [![a](/a.png) t](/l)'],
      ['| [![a](/a.png) t](/l) | b |\n| --- | --- |\n| c | d |'],
      ['[![Build](/b.svg)][link]\n\n[link]: https://example.com'],
      ['[![Build][img]][link]\n\n[img]: /b.svg\n[link]: https://example.com'],
      ['[![Build](/b.svg)][]\n\n[![Build](/b.svg)]: https://example.com'],
      ['[![a](/a.png)]'],
      ['[![a](/a.png)](my page)'],
      ['[![a](/a.png)][ref]\n[![b](/b.png)][ref2]'],
      ['[^1] [![a](/a.png)[^1]](/l)\n\n[^1]: n'],
      ['`[![a](/a.png) t](/l)`'],
      ['x [![a](/a.png) <!--](/l) -->'],
      ['x [![a](/a.png) <b c="](/l)">'],
      ['[![a](/a.png) <b c="d">t</b> <!-- e --> `<!--`](/l)'],
      ['![a](/a.png)\\](/l)'],
    ])('keeps %j', async (markdown) => {
      await expect(convert(markdown, getComponents())).resolves.toBe(markdown);
    });
  },
);

describe('the nodes of a link with an image in its text', () => {
  /**
   * Import Markdown, and get the URL of each link and whether it has a component.
   * @param {string} markdown Markdown.
   * @returns {Promise<[string, boolean][]>} Links.
   */
  const getLinks = async (markdown) => {
    const components = [createImage()];
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);

    return editor.read(() =>
      getRoot()
        .getAllTextNodes()
        .map((node) => node.getParent())
        .concat(
          getRoot()
            .getChildren()
            .flatMap((node) => /** @type {any} */ (node).getChildren()),
        )
        .filter(isLinkNode)
        .filter((node, index, links) => links.findIndex((link) => link.is(node)) === index)
        .map((link) => [link.getURL(), link.getChildren().some(isDecoratorNode)]),
    );
  };

  it('are a link with the image component in it', async () => {
    await expect(getLinks('[![a](/a.png) t](/l)')).resolves.toEqual([['/l', true]]);
    await expect(getLinks('[![a](/a.png)](/x) [![b](/b.png)](/y)')).resolves.toEqual([
      ['/x', true],
      ['/y', true],
    ]);
  });

  it('leaves escaped brackets alone', async () => {
    await expect(getLinks('\\[![a](/a.png) t](/l)')).resolves.toEqual([]);
  });

  it('escapes typed text that only looks like such a link', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, 'x', enabledTransformers);
    editor.update(
      () => {
        getRoot().getAllTextNodes()[0].setTextContent('[![a](/a.png) t](/l)');
      },
      { discrete: true },
    );

    const markdown = editor.read(() => exportMarkdown(enabledTransformers));

    expect(markdown).toBe('[![a\\](/a.png) t\\](/l)');

    // It reads back as the text it was typed as
    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    expect(editor.read(() => getRoot().getTextContent())).toBe('[![a](/a.png) t](/l)');
    expect(
      editor.read(() =>
        getRoot()
          .getAllTextNodes()
          .map((node) => node.getParent()?.getType()),
      ),
    ).not.toContain('link');
  });
});

describe('text typed next to the raw syntax', () => {
  /** Text that would be a tag and a link if it weren’t escaped. */
  const TYPED = ' <b>x</b> [y](z)';
  const ESCAPED = ' \\<b>x\\</b> [y\\](z)';

  /**
   * Import Markdown, type at the start or the end of the first paragraph, and export the content.
   * @param {string} markdown Markdown.
   * @param {'selectStart' | 'selectEnd'} select Method to place the caret with.
   * @returns {Promise<string>} Markdown.
   */
  const type = async (markdown, select) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    editor.update(
      () => {
        /** @type {any} */ (getRoot().getFirstChild())[select]().insertText(TYPED);
      },
      { discrete: true },
    );

    return editor.read(() => exportMarkdown(enabledTransformers));
  };

  it.each([['[![a](/a.png)][ref]'], ['[![a](/a.png) t][ref]'], ['![a][ref]'], ['[![a][b]](/l)']])(
    'is escaped next to %j',
    async (markdown) => {
      await expect(type(markdown, 'selectStart')).resolves.toBe(`${ESCAPED}${markdown}`);
      await expect(type(markdown, 'selectEnd')).resolves.toBe(`${markdown}${ESCAPED}`);
    },
  );
});

describe('the patterns', () => {
  it('read the parentheses of a link like Lexical', () => {
    expect(LEXICAL_LINK.importRegExp?.source).toBe(`(?:\\[(.+?)\\])${LINK_RESOURCE_SOURCE}`);
  });

  it.each([['[![a](b) '], ['![a](x "'], ['![a](((('], ['[x](y) '], ['[ ![a](b) ] ']])(
    'take linear time on repeated %j',
    (unit) => {
      expectLinearTime(
        (size) => `[![a](b)${unit.repeat(size)}`,
        (text) => {
          LINK_WITH_IMAGE.importRegExp?.exec(text);
          IMAGE_IN_LINK.importRegExp?.exec(text);
        },
        2000,
      );
    },
  );
});
