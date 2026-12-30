// @vitest-environment happy-dom

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $generateHtmlFromNodes as generateHtmlFromNodes } from '@lexical/html';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $isElementNode as isElementNode,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createComponentNode, createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import {
  hideInertLiquid,
  markInertLiquid,
  $rememberInertLiquid,
  withInertLiquid,
} from './html/liquid.js';
import { convertHtmlToLexical, convertMarkdownToLexical } from './import.js';
import { markEscapedLiquid } from './markdown/index.js';
import { INERT_BRACE_PLACEHOLDER } from './placeholder-chars.js';
import { exportValue } from './update.js';

disableCodeHighlighter();
afterEach(disposeEditors);

/**
 * Import a value, edit the content, and export it.
 * @param {string} value Value.
 * @param {(() => void) | undefined} edit Function to edit the content.
 * @param {Partial<import('#lib/typedefs.js').TextEditorConfig>} config Configuration.
 * @returns {Promise<string>} Value.
 */
const convert = async (value, edit, config) => {
  const { editor, enabledTransformers } = createEditor(config);

  if (config.format === 'html') {
    await convertHtmlToLexical(editor, value);
  } else {
    await convertMarkdownToLexical(editor, value, enabledTransformers);
  }

  if (edit) {
    editor.update(edit, { discrete: true });
  }

  return editor.read(() => exportValue(editor, enabledTransformers, config.format));
};

/**
 * Replace text in the first text node that has it.
 * @param {string} text Text.
 * @param {string} newText New text.
 */
const $replace = (text, newText) => {
  const node = getRoot()
    .getAllTextNodes()
    .find((item) => item.getTextContent().includes(text));

  node?.setTextContent(node.getTextContent().replace(text, newText));
};

describe('Liquid code in HTML', () => {
  /**
   * Import, edit and export HTML.
   * @param {string} html HTML.
   * @param {() => void} [edit] Function to edit the content.
   * @returns {Promise<string>} HTML.
   */
  const convertHtml = (html, edit) => convert(html, edit, { format: 'html' });

  it.each([
    '<p>&#123;{ a }}</p>',
    '<p>{{ a }} &#123;{ b }} &#123;% c %}</p>',
    // The same code
    '<p>&#123;{ a }} is {{ a }}</p>',
    '<p>{{ a }} is &#123;{ a }}</p>',
    '<p>&#123;&#123;{ a }}</p>',
    '<p><code>&#123;{ a }}</code> <strong>&#123;{ b }}</strong></p>',
    '<ul><li>&#123;{ a }}</li></ul>',
    '<pre><code>&#123;{ a }}\n{{ b }}</code></pre>',
    '<p><a href="/b" title="&#123;{ a }}">c</a></p>',
    // Not escaped in vain
    '<p>{% if a > b %} {{ c && d }} {% if e < 1 %}</p>',
  ])('stays as it is: %j', async (html) => {
    await expect(convertHtml(html)).resolves.toBe(html);
  });

  it.each([
    ['<p>{&#123; a }}</p>', '<p>&#123;{ a }}</p>'],
    ['<p>&#x7B;&lbrace; a }} &lcub;&percnt; b %}</p>', '<p>&#123;{ a }} &#123;% b %}</p>'],
    ['<p>{<b></b>{ a }}</p>', '<p>&#123;{ a }}</p>'],
    ['<p><a href="&#123;{a}}">b</a></p>', '<p><a href="%7B{a}}">b</a></p>'],
    ['<p>{{ "&lt;script>" }} a > b</p>', '<p>{{ "&lt;script>" }} a &gt; b</p>'],
    ['<p>{{ a &amp;lt; b }}</p>', '<p>{{ a &amp;lt; b }}</p>'],
    ['<p><em>{</em><em>{ a }}</em></p>', '<p><em>&#123;</em><em>{ a }}</em></p>'],
    ['<p>&#123;{ a }} {</p>', '<p>&#123;{ a }} {</p>'],
  ])('is written so that it stays inert: %j', async (html, result) => {
    await expect(convertHtml(html)).resolves.toBe(result);
    await expect(convertHtml(result)).resolves.toBe(result);
  });

  it('stays inert once it’s edited', async () => {
    await expect(convertHtml('<p>&#123;{ a }}</p>', () => $replace('a', 'b'))).resolves.toBe(
      '<p>&#123;{ b }}</p>',
    );
    // It’s not known which one is left
    await expect(
      convertHtml('<p>&#123;{ a }} is {{ a }}</p>', () => $replace('{{ a }} is ', '')),
    ).resolves.toBe('<p>&#123;{ a }}</p>');
    await expect(
      convertHtml('<p>&#123;{ a }} {{ b }}</p>', () => {
        getRoot().getAllTextNodes()[0].splitText(4)[1].toggleFormat('bold');
      }),
    ).resolves.toBe('<p>&#123;{ a<strong> }} {{ b }}</strong></p>');
    await expect(
      convertHtml('<p>x</p><p>&#123;{ a }}</p>', () => {
        const [first, second] = getRoot().getChildren().filter(isElementNode);

        first.append(...second.getChildren());
        second.remove();
      }),
    ).resolves.toBe('<p>x&#123;{ a }}</p>');
    await expect(
      convertHtml('<pre><code>&#123;{ a }} {{ b }}</code></pre>', () => {
        const code = getRoot().getFirstChildOrThrow();

        expect(isCodeNode(code)).toBe(true);
        $replace('a', 'c');
      }),
    ).resolves.toBe('<pre><code>&#123;{ c }} {{ b }}</code></pre>');
  });

  it('stays inert in a title and next to other text once it’s edited', async () => {
    await expect(
      convertHtml('<p><a href="/b" title="&#123;{ a }}">c</a></p>', () => {
        const link = getRoot().getAllTextNodes()[0].getParentOrThrow();

        if (isLinkNode(link)) {
          expect(link.getTitle()).toBe('{{ a }}');
          link.setTitle('{{ d }}');
        }
      }),
    ).resolves.toBe('<p><a href="/b" title="&#123;{ d }}">c</a></p>');
    await expect(
      convertHtml('<p>&#123;{ a }} {</p><p>{ b }}</p>', () => {
        const [first, second] = getRoot().getChildren().filter(isElementNode);

        first.append(...second.getChildren());
        second.remove();
      }),
    ).resolves.toBe('<p>&#123;{ a }} &#123;{ b }}</p>');
  });

  it('is copied without the character reference', async () => {
    const { editor } = createEditor({ format: 'html' });

    await convertHtmlToLexical(editor, '<p>&#123;{ a }}</p>');
    expect(editor.read(() => generateHtmlFromNodes(editor))).toBe('<p>{{ a }}</p>');
  });

  it('is left to an editor component', async () => {
    const node = createComponentNode({
      type: 'photo',
      tagName: 'img',
      /**
       * Accept any image without a hidden character.
       * @returns {boolean} Result.
       */
      accepts: () => true,
      inline: true,
    });

    const component = /** @type {any} */ ({ id: 'photo', label: 'Photo', node, transformer: {} });

    await expect(
      convert('<p><img alt="&#123;{ a }}"></p>', undefined, {
        format: 'html',
        components: [component],
      }),
    ).resolves.toBe('<p><img alt="{{ a }}"></p>');
  });

  it.each(['{', '&#123;', '{<b></b>', '{<b>', '&#0'])('takes linear time: %j', (piece) => {
    expectLinearTime((length) => `${piece.repeat(length)}</b>`, markInertLiquid, 2000);
  });
});

describe('Edited Liquid code in HTML', () => {
  it.each(['{{ a }}', '{', '{%', '%', '{{ a &gt; '])('takes linear time: %j', (piece) => {
    const { editor } = createEditor({ format: 'html' });

    expectLinearTime(
      (length) => piece.repeat(length),
      (text) => {
        editor.update(
          () => {
            const node = createTextNode(`${INERT_BRACE_PLACEHOLDER}${text}`);

            getRoot().clear().append(createParagraphNode().append(node));
            $rememberInertLiquid([node]);
            node.setTextContent(`${node.getTextContent()}b`);
            withInertLiquid(() => hideInertLiquid(node, node.getTextContent()));
          },
          { discrete: true },
        );
      },
      2000,
    );
  });
});

describe('Liquid code in Markdown', () => {
  /**
   * Import, edit and export Markdown.
   * @param {string} markdown Markdown.
   * @param {() => void} [edit] Function to edit the content.
   * @returns {Promise<string>} Markdown.
   */
  const convertMarkdown = (markdown, edit) => convert(markdown, edit, { format: 'markdown' });

  it.each([
    '{\\{ a }}',
    '{\\% if a %}',
    '**{\\{ a }}** {{ b }}',
    '- {\\{ a }}\n\n> {\\{ b }}',
    '# {\\{ a }}',
    '| {\\{ a }} |\n| --- |\n| {\\% b %} |',
    '`{\\{ a }}`',
    '```\n{\\{ a }}\n```',
    '{{ a\\_b }}',
    '\\{\\{\\{ a }}'.slice(1),
    '<div>\n[a]({\\{b}}) {\\{ c }}\n</div>',
  ])('stays as it is: %j', async (markdown) => {
    await expect(convertMarkdown(markdown)).resolves.toBe(markdown);
  });

  it.each([
    ['\\{\\{ a }}', '{\\{ a }}'],
    ['[a]({\\{b}})', '[a](%7B\\{b}})'],
    ['[a]({&#123;b}})', '[a](%7B&#123;b}})'],
  ])('is written so that it stays inert: %j', async (markdown, result) => {
    await expect(convertMarkdown(markdown)).resolves.toBe(result);
  });

  it('stays inert once it’s edited', async () => {
    await expect(
      convertMarkdown('{\\{ a }}', () => {
        const node = getRoot().getAllTextNodes()[1];

        node.setTextContent(`${node.getTextContent()}b`);
      }),
    ).resolves.toBe('{\\{b a }}');
    await expect(
      convertMarkdown('{&#123; a }}', () => {
        const node = getRoot().getAllTextNodes()[1];

        node.setTextContent(`${node.getTextContent()}b`);
      }),
    ).resolves.toBe('{&#123;b a }}');
    await expect(convertMarkdown('{\\{ a }}', () => $replace(' a', ' b'))).resolves.toBe(
      '{\\{ b }}',
    );
  });

  it('is left to a registered syntax', async () => {
    await expect(
      convert('\\{\\{ a }}', undefined, { format: 'markdown', syntax: liquidSyntax }),
    ).resolves.toBe('\\{\\{ a }}');
  });

  it.each(['{\\', '{&#', '](', '](a'])('takes linear time: %j', (piece) => {
    expectLinearTime((length) => `{\\${piece.repeat(length)}`, markEscapedLiquid, 2000);
  });
});
