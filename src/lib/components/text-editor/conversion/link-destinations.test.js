// @vitest-environment happy-dom

import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $getRoot as getRoot, $isElementNode as isElementNode } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidLinksSyntax, liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { findSyntaxIssue } from './markdown/custom-syntax/issues.js';
import {
  findDestinationTokens,
  findSyntaxTokens,
  replaceDestinationTokens,
} from './markdown/custom-syntax/tokens.js';
import { convertMarkdownToLexical } from './import.js';
import { exportMarkdown } from './update.js';

/**
 * @import { LinkNode } from '@lexical/link';
 * @import { LexicalNode, TextNode } from 'lexical';
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 */

/**
 * Get the links in the editor, which is only possible while it’s read or updated.
 * @returns {LinkNode[]} Link nodes.
 */
const $getLinks = () => {
  /** @type {LinkNode[]} */
  const links = [];

  /**
   * Collect the links in the given node and in the nodes in it.
   * @param {LexicalNode} node Node.
   */
  const collect = (node) => {
    if (isLinkNode(node)) {
      links.push(node);
    }

    if (isElementNode(node)) {
      node.getChildren().forEach(collect);
    }
  };

  collect(getRoot());

  return links;
};

/**
 * Create an editor with the given Markdown and a syntax.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax} [syntax] Syntax.
 * @returns {Promise<{ update: (callback: () => void) => void, getMarkdown: () => string,
 * read: <T>(callback: () => T) => T }>} Functions to update the editor, to export the content, and
 * to read it.
 */
const openEditor = async (markdown, syntax = liquidLinksSyntax) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', syntax });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  return {
    /**
     * Update the editor right away.
     * @param {() => void} callback Function to change the content.
     */
    update: (callback) => {
      editor.update(callback, { discrete: true });
    },
    /**
     * Export the content.
     * @returns {string} Markdown.
     */
    getMarkdown: () => editor.read(() => exportMarkdown(enabledTransformers)),
    /**
     * Read the editor.
     * @template T
     * @param {() => T} callback Function to read the content.
     * @returns {T} Result.
     */
    read: (callback) => editor.read(callback),
  };
};

/**
 * Find the tokens with the syntax that reads the destination of a link.
 * @param {string} markdown Markdown.
 * @returns {string[][]} Type and source of each token.
 */
const findSources = (markdown) =>
  findSyntaxTokens(markdown, liquidLinksSyntax).tokens.map(({ type, start, end }) => [
    type,
    markdown.slice(start, end),
  ]);

afterEach(() => {
  disposeEditors();
});

describe('the destination of a link in a syntax that reads it', () => {
  it('has tokens, whatever they have in them', () => {
    expect(findSources('See [the guide]({% ref "guide.md" %}) for {{ more }}.')).toEqual([
      ['tag', '{% ref "guide.md" %}'],
      ['expression', '{{ more }}'],
    ]);
    expect(findSources('![A photo]({{ page.cover }})')).toEqual([
      ['expression', '{{ page.cover }}'],
    ]);
    expect(findSources('[a](/docs/{{ v }}/x/ "T {{ t }}")')).toEqual([
      ['expression', '{{ v }}'],
      ['expression', '{{ t }}'],
    ]);
    expect(findSources('[a](<{% ref "a b" %}>) [b](<{{ c }} d>) [e]( {{ f }} )')).toEqual([
      ['tag', '{% ref "a b" %}'],
      ['expression', '{{ c }}'],
      ['expression', '{{ f }}'],
    ]);
    expect(findSources('[a](b(c){{ d }}\\)\\{{ e }})')).toEqual([['expression', '{{ d }}']]);
    expect(findSources('> - [a]({{ b }})\n> - [c]({{ d }})')).toEqual([
      ['expression', '{{ b }}'],
      ['expression', '{{ d }}'],
    ]);
  });

  it('has no token in the destination of a link otherwise', () => {
    expect(findSyntaxTokens('[a]({{ b }}) {{ c }}', liquidSyntax).tokens).toHaveLength(1);
  });

  it('is not a destination if it can’t be one, so the text after it is read as usual', () => {
    // A `<` in a destination, whitespace around an unclosed one, a line break or no closing `>`
    expect(findSources('[a](b<c {{ d }}')).toHaveLength(1);
    expect(findSources('[a](b(c {{ d }}')).toHaveLength(1);
    expect(findSources('[a](<b\n{{ d }}>)')).toHaveLength(1);
    expect(findSources('[a](<b>c {{ d }}')).toHaveLength(1);
    expect(findSources('[a](<b {{ d }}')).toHaveLength(1);
    expect(findSources('[a](b\\')).toHaveLength(0);
    expect(findSources('[a]()')).toHaveLength(0);
    expect(findSources('[a] {{ b }}')).toHaveLength(1);
  });

  it('stops the search at a token that can’t be read, like any other', () => {
    expect(findSyntaxTokens('a [b]({{ c) d', liquidLinksSyntax)).toEqual({
      tokens: [],
      errorIndex: 4,
    });
    expect(findSyntaxIssue('a [b]({% if %)', liquidLinksSyntax)).toMatchObject({
      type: 'unreadable',
    });
  });

  it.each([
    'See [the guide]({% ref "guide.md" %}) for more.',
    '![A photo]({{ page.cover }})',
    '[the guide]({% ref "guide.md" %} "The guide")',
    '[the guide](/docs/{{ version }}/x/)',
    '[the guide](<{% ref "a guide.md" %}>)',
    '[**the** _guide_]({{ a }}) and **[b]({{ c }})**',
    '- [a]({{ b }})\n\n> [c]({{ d }}) {{ e }}',
    '| a | b |\n| --- | --- |\n| [c]({% ref "d.md" %}) | {{ e }} |',
    '[{{ a }}]({{ b }})',
    '[a](/q?a=1&amp;b={{ c }}&#38;) [d](/x\\(y\\){{ e }}\\\\) [f]({{ g }} "T \\"t\\"")',
    '[a]({{ b }}) [a]({{ b }}) [a](https://example.com/{c})',
  ])('keeps a link as written: %s', async (markdown) => {
    const { getMarkdown } = await openEditor(markdown);

    expect(getMarkdown()).toBe(markdown);
  });

  it('keeps the source of the syntax as the URL of the link', async () => {
    const { read } = await openEditor(
      '[a]({% ref "guide.md" %}) [b](/docs/{{ v }}/x/ "T") [c](<{{ d e }}>)',
    );

    expect(read(() => $getLinks().map((link) => [link.getURL(), link.getTitle()]))).toEqual([
      ['{% ref "guide.md" %}', null],
      ['/docs/{{ v }}/x/', 'T'],
      ['<{{ d e }}>', null],
    ]);
  });

  it('keeps the destination when the link text is edited', async () => {
    const { update, getMarkdown } = await openEditor(
      'See [the guide]({% ref "guide.md" %}) for more, and ![A photo]({{ cover }}).',
    );

    update(() => {
      const [guide, photo] = $getLinks();

      /** @type {TextNode} */ (guide.getFirstChild()).setTextContent('our guide');
      /** @type {TextNode} */ (photo.getFirstChild()).setTextContent('Cover');
    });

    expect(getMarkdown()).toBe(
      'See [our guide]({% ref "guide.md" %}) for more, and ![Cover]({{ cover }}).',
    );
  });

  it('keeps the destination when the text around the link is edited', async () => {
    const { update, getMarkdown } = await openEditor('See [the guide]({% ref "guide.md" %}).');

    update(() => {
      getRoot().selectEnd().insertText(' Typed {{ b }}.');
    });

    expect(getMarkdown()).toBe('See [the guide]({% ref "guide.md" %}). Typed \\{\\{ b }}.');
  });

  it('lets the URL be changed to another one, or to syntax', async () => {
    const { update, getMarkdown } = await openEditor('[a](https://example.com/)');

    update(() => {
      $getLinks()[0].setURL('{{ page.url }}');
    });

    expect(getMarkdown()).toBe('[a]({{ page.url }})');
  });

  it('still escapes syntax typed in text', async () => {
    const { update, getMarkdown } = await openEditor('a [b]({{ c }})');

    update(() => {
      getRoot().selectEnd().insertText(' {{ d }} {% e %}');
    });

    expect(getMarkdown()).toBe('a [b]({{ c }}) \\{\\{ d }} \\{% e %}');
  });

  it('is not unwrapped for what looks like a scheme in the syntax, but is for a real one', async () => {
    const markdown = '[a]({{ "b&c" }}) [d]({% ref "e\\f" %})';
    const { getMarkdown } = await openEditor(markdown);

    expect(getMarkdown()).toBe(markdown);

    const unsafe = await openEditor('[a](javascript:{{ b }}) [c](&#106;avascript:{{ d }}) [e](f)');

    expect(unsafe.getMarkdown()).toBe('a c [e](f)');
  });
});

describe('a destination in angle brackets', () => {
  it.each([
    '<javascript:alert(1){# #}>',
    '<javascript:{{ x }}>',
    '<{# #}javascript:alert(1)>',
    '<data:text/html,{{x}}>',
  ])('is unwrapped for the unsafe URL in %s', async (destination) => {
    const { getMarkdown } = await openEditor(`[t](${destination})`);

    expect(getMarkdown()).toBe('t');
  });

  it('is kept for a safe URL', async () => {
    const markdown = '[t](<https://example.com/a b{{ x }}>)';
    const { getMarkdown } = await openEditor(markdown);

    expect(getMarkdown()).toBe(markdown);
  });
});

describe('the tokens in the URL of a link', () => {
  it('are found in a URL written as in the Markdown', () => {
    expect(findDestinationTokens('{{ a }}/b/{% c %}', liquidLinksSyntax)).toHaveLength(2);
    expect(findDestinationTokens('<{{ a b }}>', liquidLinksSyntax)).toHaveLength(1);
    expect(findDestinationTokens('a b {{ c }}', liquidLinksSyntax)).toEqual([]);
    expect(findDestinationTokens('{{ a }}', liquidSyntax)).toEqual([]);
  });

  it('are replaced, to check what is left', () => {
    expect(replaceDestinationTokens('{{ a }}/b/{% c d %}', liquidLinksSyntax)).toBe('x/b/x');
    expect(replaceDestinationTokens('{{ a }}', liquidSyntax)).toBe('{{ a }}');
    expect(replaceDestinationTokens('/b/', liquidLinksSyntax)).toBe('/b/');
  });
});
