// @vitest-environment happy-dom

import { $getRoot as getRoot, $createTextNode as createTextNode } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { findSyntaxIssue } from './markdown/custom-syntax/issues.js';
import { findSyntaxTokens } from './markdown/custom-syntax/tokens.js';
import { convertMarkdownToLexical } from './import.js';
import { $isSyntaxNode as isSyntaxNode } from './transformers/syntax-node.js';
import { exportMarkdown } from './update.js';

/**
 * Import the given Markdown to a new editor with the Liquid syntax, and export the content.
 * @param {string} markdown Markdown.
 * @returns {Promise<string | undefined>} Markdown.
 */
const roundTrip = async (markdown) => {
  const { editor, enabledTransformers } = createEditor({
    format: 'markdown',
    syntax: liquidSyntax,
  });

  return convertMarkdownToLexical(editor, markdown, enabledTransformers);
};

/**
 * Create an editor with the given Markdown and the Liquid syntax.
 * @param {string} markdown Markdown.
 * @returns {Promise<{ update: (callback: () => void) => void, getMarkdown: () => string }>} Editor
 * functions to update it and to export the content.
 */
const openEditor = async (markdown) => {
  const { editor, enabledTransformers } = createEditor({
    format: 'markdown',
    syntax: liquidSyntax,
  });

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
  };
};

afterEach(() => {
  disposeEditors();
});

describe('A syntax other than MDX', () => {
  it('is read by the token finder', () => {
    const markdown = '{% if a %}{{ b }}{% else %}{# c #}{% endif %}\n\n`{{ d }}` \\{{ e }}';

    expect(findSyntaxTokens(markdown, liquidSyntax)).toEqual({
      tokens: [
        { type: 'tag', start: 0, end: 10, name: 'if', kind: 'open' },
        { type: 'expression', start: 10, end: 17 },
        { type: 'tag', start: 17, end: 27, name: 'else', kind: 'self-closing' },
        { type: 'comment', start: 27, end: 34 },
        { type: 'tag', start: 34, end: 45, name: 'if', kind: 'close' },
      ],
    });
    expect(findSyntaxTokens('a {% if', liquidSyntax)).toEqual({ tokens: [], errorIndex: 2 });
  });

  it('is locked and exported as written', async () => {
    const markdown = [
      '{% assign title = page.title | upcase %}',
      '# {{ title }}',
      'Hello, {{   user.name }}! {# a note #}',
      '{% for item in items %}\n\n- {{ item }}\n\n{% endfor %}',
    ].join('\n\n');

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('does not add escapes to a link title with syntax', async () => {
    const titles = ['{{ \\"x\\" }}', 'a \\"b\\" {{ \\"x\\" }} \\\\ c', "{{ 'a\\\\b' }}"];

    const markdown = titles
      .map((title) => `[t](u "${title}")\n\n| [t](u "${title}") |\n| --- |\n| a |`)
      .join('\n\n');

    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it('keeps tags over lines, in quotes, lists and tables', async () => {
    const markdown = [
      '> {% if a %}\n>\n> b\n>\n> {% endif %}',
      '- {% unless c %}d{% endunless %}\n- {{ e |\n    upcase }}',
      '| a | b |\n| --- | --- |\n| {{ c }} | {% if d %}e{% endif %} |',
    ].join('\n\n');

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('nests a tag in itself', async () => {
    const markdown =
      '{% if a %}\n\n{% if b %}\n\n{% for c in d %}\n\n{% for e in f %}\n\ng\n\n{% endfor %}\n\n{% endfor %}\n\n{% endif %}\n\n{% endif %}';

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('leaves the HTML and the statements of MDX alone', async () => {
    const markdown = 'a <b>c</b> {% if d %}e{% endif %}\n\nimport duties don’t fall';

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('escapes typed text that looks like syntax', async () => {
    const { update, getMarkdown } = await openEditor('a');

    update(() => {
      getRoot().selectEnd().insertText(' {{ b }} {% c %} {# d #} {e} <f>');
    });

    expect(getMarkdown()).toBe('a \\{\\{ b }} \\{% c %} \\{# d #} \\{e} \\<f>');
    await expect(roundTrip(getMarkdown())).resolves.toBe(getMarkdown());
  });

  it('reads the kind of a tag with its own syntax, not MDX’s', async () => {
    const source = '**{% if a %}c{% endif %}**\n\n**{% if a %}c{% endif %}**';
    const { update, getMarkdown } = await openEditor(source);

    expect(getMarkdown()).toBe(source);
    update(() => {
      const [first, second] = /** @type {any[]} */ (getRoot().getChildren());

      first.getChildAtIndex(1).selectEnd().insertLineBreak();
      second.getChildAtIndex(1).insertAfter(createTextNode('d'));
    });
    expect(getMarkdown()).toBe('{% if a %}**c**\n{% endif %}\n\n{% if a %}**c**d{% endif %}');
  });

  it('has statements of its own', async () => {
    const markdown = '{% extends "base" %}\n\n{% if a %}b{% endif %}';
    const { editor } = createEditor({ format: 'markdown', syntax: liquidSyntax });

    expect(findSyntaxTokens(markdown, liquidSyntax).tokens.map(({ type }) => type)).toEqual([
      'statement',
      'tag',
      'tag',
    ]);

    const { enabledTransformers } = createEditor({ format: 'markdown', syntax: liquidSyntax });

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);

    expect(
      editor.read(() =>
        getRoot()
          .getAllTextNodes()
          .filter((node) => isSyntaxNode(node))
          .map((node) => /** @type {any} */ (node).isStatement()),
      ),
    ).toEqual([true, false, false]);
  });
});

describe('the tags of a syntax', () => {
  const { tags } = liquidSyntax;

  it.each([
    ['{% if %}{% endif %}', { name: 'if', kind: 'open', attributes: {}, content: '' }],
    [
      '{% for "a" b=1 c=true %}\n{{ d }}\n{% endfor %}',
      {
        name: 'for',
        kind: 'open',
        attributes: { 0: 'a', b: 1, c: true },
        content: '\n{{ d }}\n',
      },
    ],
    [
      '{% include "a" "b" %}',
      { name: 'include', kind: 'self-closing', attributes: { 0: 'a', 1: 'b' } },
    ],
  ])('are read from %j', (source, tag) => {
    expect(tags?.read(source)).toEqual(tag);
  });

  it.each(['{{ a }}', '{% if a > b %}{% endif %}', '{% if a %}', '{% endif %}', 'if'])(
    'are not read from %j',
    (source) => {
      expect(tags?.read(source)).toBeUndefined();
    },
  );

  it('are written back as they were read', () => {
    [
      '{% if a=1 %}{% endif %}',
      '{% include "a" b=false %}',
      '{% for "a" %}\nb\n{% endfor %}',
    ].forEach((source) => {
      const tag = /** @type {any} */ (tags?.read(source));
      const children = tag.content?.replace(/^\n|\n$/g, '');

      expect(tags?.write({ name: tag.name, attributes: tag.attributes, children })).toBe(source);
    });
  });
});

describe('A syntax with its own escaping', () => {
  /** A syntax like the Liquid one, which writes `{{` in text as a reference. */
  const syntax = {
    ...liquidSyntax,
    name: 'references',
    escapeCharacters: '',
    /**
     * Escape the braces.
     * @param {string} markdown Markdown.
     * @returns {string} Escaped Markdown.
     */
    escape: (markdown) => markdown.replaceAll('{{', '{&#123;'),
  };

  it('is given the text that has a start character', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', syntax });

    await convertMarkdownToLexical(editor, 'a', enabledTransformers);
    editor.update(
      () => {
        getRoot().getFirstDescendant()?.replace(createTextNode('{{ a }}'));
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe('{&#123; a }}');
  });

  it('keeps the lines of an output next to another one', async () => {
    const markdown = 'a {{ b }}{{ c\n  | d }}';

    expect(await roundTrip(markdown)).toBe(markdown);
  });
});

describe('A syntax whose functions use `this`', () => {
  const syntax = {
    ...liquidSyntax,
    name: 'this',
    escapeCharacters: '',
    reference: '{&#123;',
    /**
     * Escape the braces.
     * @param {string} markdown Markdown.
     * @returns {string} Escaped Markdown.
     */
    escape(markdown) {
      return markdown.replaceAll('{{', this.reference);
    },
    /**
     * Format a tag.
     * @param {string} name Name.
     * @returns {string} Tag.
     */
    formatTag(name) {
      return `${this.reference} ${name}`;
    },
  };

  it('has them called as its methods', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', syntax });

    await convertMarkdownToLexical(editor, 'a', enabledTransformers);
    editor.update(
      () => {
        getRoot().getFirstDescendant()?.replace(createTextNode('{{ a }}'));
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe('{&#123; a }}');
    expect(findSyntaxIssue('{% if a %}', syntax)).toMatchObject({ tag: '{&#123; if' });
  });
});
