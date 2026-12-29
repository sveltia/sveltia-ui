// @vitest-environment happy-dom

import { $generateNodesFromSerializedNodes as generateNodesFromSerializedNodes } from '@lexical/clipboard';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $insertNodes as insertNodes,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { isUnsafeMath, separateLessThan } from '../syntaxes/math/source.js';
import { convertMarkdownToLexical } from './import.js';
import {
  $dropUntrustedCodeSource,
  $trustCodeSource,
  getCodeSource,
} from './transformers/code-source.js';
import { exportMarkdown } from './update.js';

/**
 * @import { CodeNode } from '@lexical/code-core';
 * @import { ElementNode, TextNode } from 'lexical';
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

/**
 * What another page puts on the clipboard, and what the user types, must not run on the site.
 */

const TAG = '<img src="x" onerror="alert(1)">';

disableCodeHighlighter();
afterEach(disposeEditors);

/**
 * Create a serialized node.
 * @param {string} type Type.
 * @param {Record<string, any>} props Properties.
 * @returns {any} Node.
 */
const serialize = (type, props) => ({ type, version: 1, ...props });

/**
 * Import the given Markdown, change the content, and export it.
 * @param {string} markdown Markdown.
 * @param {() => void} edit Function to change the content.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (markdown, edit, config = {}) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', ...config });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);
  editor.update(edit, { discrete: true });

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Find a text node.
 * @param {string} text Text of it.
 * @returns {TextNode} Node.
 */
const $findText = (text) =>
  /** @type {TextNode} */ (
    getRoot()
      .getAllTextNodes()
      .find((node) => node.getTextContent() === text)
  );

describe('A line break typed in escaped syntax', () => {
  it('doesn’t make a link definition of the rest of the line', async () => {
    const markdown = '[b\\](javascript:c) \\[d]: javascript:e\n\n[d]';

    await expect(convert(markdown, () => undefined)).resolves.toBe(markdown);

    await expect(
      convert(markdown, () => {
        const text = '[b\\](javascript:c) \\';

        $findText(`${text}[d]: javascript:e`).select(text.length, text.length).insertParagraph();
      }),
    ).resolves.toBe('[b\\]&#40;javascript:c) \\\n\n[d]&#58; javascript:e\n\n[d]');
  });
});

describe('Pasted nodes', () => {
  it.each([
    [{ format: /** @type {const} */ ('mdx') }, '{alert(1)}', '\\{alert(1)\\}'],
    [{ math: true }, '<script>a</script>', '\\<script>a\\</script>'],
  ])('are escaped in a table cell: %j', async (config, text, result) => {
    await expect(
      convert(
        '| a |\n| --- |\n| b |',
        () => {
          $findText('b').select(1, 1);
          insertNodes(
            generateNodesFromSerializedNodes([
              serialize('sui-syntax', { text, mode: 'token', format: 0, style: '', detail: 0 }),
            ]),
          );
        },
        config,
      ),
    ).resolves.toBe(`| a |\n| --- |\n| b${result} |`);
  });

  it.each([`a\n\`\`\`\n\n${TAG}\n\n\`\`\``, 'a`b', 'title="a"'])(
    'can’t add %j after the language of a code block',
    async (meta) => {
      await expect(
        convert('a', () => {
          getRoot().append(
            ...generateNodesFromSerializedNodes([
              serialize('code', {
                $: { mdCodeMeta: meta, suiCodeSource: `{"fence":"~~~","info":"js ${TAG}"}` },
                language: 'js',
                direction: null,
                format: '',
                indent: 0,
                children: [serialize('text', { text: 'b', format: 0, mode: 'normal', style: '' })],
              }),
            ]),
          );
        }),
      ).resolves.toBe('a\n\n```js\nb\n```');
    },
  );
});

describe('A table row typed by the user', () => {
  it('has text rather than HTML', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    const table = /** @type {any} */ (
      enabledTransformers.find(
        (transformer) =>
          transformer.type === 'element' && /** @type {any} */ (transformer).regExp.test('| a |'),
      )
    );

    editor.update(
      () => {
        const row = `| ${TAG} |`;
        const paragraph = createParagraphNode().append(createTextNode(row));

        getRoot().clear().append(paragraph);
        table.replace(paragraph, [], [row], false);
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(
      `| \\${TAG} |\n| --- |`.replace('\n| --- |', ''),
    );
  });
});

describe('The source of a code block', () => {
  it('isn’t kept with other code', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, '``` js a\nb\n```', enabledTransformers);

    editor.update(
      () => {
        const code = /** @type {CodeNode} */ (getRoot().getFirstChildOrThrow());

        $trustCodeSource(code);
        $dropUntrustedCodeSource(code);
        expect(getCodeSource(code)).toBeDefined();
        code.clear().append(createTextNode(TAG));
        $dropUntrustedCodeSource(code);
        expect(getCodeSource(code)).toBeUndefined();
      },
      { discrete: true },
    );
  });

  it('has to be one', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    // A piece of raw syntax the page has written
    await convertMarkdownToLexical(editor, '`a` <b>', enabledTransformers);
    JSON.stringify(editor.getEditorState());

    await expect(
      convert('a', () => {
        getRoot().append(
          ...generateNodesFromSerializedNodes([
            serialize('code', {
              $: { suiCodeSource: '<b>' },
              language: 'js',
              direction: null,
              format: '',
              indent: 0,
              children: [serialize('text', { text: 'b', format: 0, mode: 'normal', style: '' })],
            }),
          ]),
        );
      }),
    ).resolves.toBe('a\n\n```js\nb\n```');
  });
});

describe('An image without text edited in MDX', () => {
  it('can’t run a script', async () => {
    await expect(
      convert('![](a.png)', () => $findText('![](a.png)').setTextContent('![](javascript:b)'), {
        format: 'mdx',
      }),
    ).resolves.not.toContain('](javascript');
  });
});

describe('Math that has a link', () => {
  it('is escaped as text', async () => {
    expect(isUnsafeMath('$[a](javascript:b)$')).toBe(true);
    expect(isUnsafeMath('$a_b$')).toBe(false);
  });
});

describe('A list typed in the text of a link with Liquid code', () => {
  it('is escaped', async () => {
    const markdown = await convert('[a]({% link b.md %}) c', () => {
      const node = /** @type {TextNode} */ (getRoot().getFirstDescendant());

      node.setTextContent(node.getTextContent().replace('[a', '[a{: onclick="b"}'));
    });

    expect(markdown).not.toMatch(/(?<!\\)\{: onclick/);
  });
});

describe('A web address typed before inline code with a tag', () => {
  it.each([
    [['a', 'b'], true],
    [['a', 'b', 'c'], true],
    // The line break is written as a character reference
    [['a', 'b\nc'], true],
    [['a', 'b c'], false],
  ])('is escaped if it runs into the code: %j', async (texts, isEscaped) => {
    const markdown = await convert('', () => {
      const nodes = texts.map((text, index) => createTextNode(text).setFormat(index % 2 ? 1 : 4));

      getRoot()
        .clear()
        .append(
          createParagraphNode().append(
            createTextNode('http://x.y/'),
            ...nodes,
            createTextNode(TAG).setFormat('code'),
          ),
        );
    });

    expect(markdown.startsWith('http\\://')).toBe(isEscaped);
    expect(markdown).toContain(`\`${TAG}\``);
  });

  it('is left alone before anything else', async () => {
    await expect(convert('http://x.y/ **a** `<b>`', () => undefined)).resolves.toBe(
      'http://x.y/ **a** `<b>`',
    );
    await expect(convert('http://x.y/<b>`<c>`</b>', () => undefined)).resolves.toBe(
      'http://x.y/<b>`<c>`</b>',
    );
  });
});

describe('Inline code typed after a pipe', () => {
  it('isn’t read as HTML in kramdown if it starts with a space', async () => {
    await expect(
      convert('', () => {
        getRoot()
          .clear()
          .append(
            createParagraphNode().append(
              createTextNode('|'),
              createTextNode(' <b>').setFormat('code'),
            ),
          );
      }),
    ).resolves.not.toContain('` <b>');
  });
});

describe('A `<` typed before italic text', () => {
  it('doesn’t make a tag with its marker in kramdown', async () => {
    await expect(
      convert('', () => {
        getRoot()
          .clear()
          .append(
            createParagraphNode().append(
              createTextNode('a <'),
              createTextNode('b onclick="c">').setFormat('italic'),
            ),
          );
      }),
    ).resolves.toBe('a \\<_b onclick="c">_');
  });
});

describe('Typed math', () => {
  it.each([
    [`$a${TAG}$`, `$a< ${TAG.slice(1)}$`],
    ['$a<!--b$', '$a< !--b$'],
    ['$a<?b$', '$a< ?b$'],
    ['$$\n<div\n$$', '$$\n< div\n$$'],
    ['$a</b>$', '$a< /b>$'],
    ['$a<b$', '$a< b$'],
    // The tag would end after the math
    ['$a<img src=x onerror="b$', '$a< img src=x onerror="b$'],
    ['$a < b > c$', '$a < b > c$'],
    ['$1<2>0$', '$1<2>0$'],
  ])('can’t have a tag: %j', (source, result) => {
    expect(separateLessThan(source)).toBe(result);
  });
});

describe('A blank line in a code block with a title', () => {
  it('stays in the block', async () => {
    await expect(
      convert('```js\na\n```', () => {
        /** @type {ElementNode} */ (getRoot().getFirstChildOrThrow()).append(
          createLineBreakNode(),
          createLineBreakNode(),
          createTextNode('b'),
        );
      }),
    ).resolves.toBe('```js\na\n\nb\n```');
  });
});

describe('A backtick typed next to raw syntax', () => {
  it.each([
    ['Press <kbd>F1</kbd> or', '</kbd>', '</kbd>`'],
    ['a &copy; b', '&copy;', '&co`py;'],
    ['a[^1] b', '[^1]', '[^1]`'],
    ['a <https://e.com/a> b', '<https://e.com/a>', '<https://e.com/a>`'],
  ])('doesn’t open the code span after it: %j', async (start, text, newText) => {
    const markdown = `${start} \`${TAG}\``;

    await expect(convert(markdown, () => undefined)).resolves.toBe(markdown);
    await expect(
      convert(markdown, () => {
        const node = getRoot()
          .getAllTextNodes()
          .find((textNode) => textNode.getTextContent().includes(text));

        node?.setTextContent(node.getTextContent().replace(text, newText));
      }),
    ).resolves.toMatch(/^[^`]*&#96;[^`]*`<img[^`]*`$/);
  });

  it('is escaped in MDX', async () => {
    await expect(
      convert(
        'a <b>c</b> `<B d={1} />`',
        () => {
          $findText('</b>').selectEnd().insertText('`');
        },
        { format: 'mdx' },
      ),
    ).resolves.toBe('a <b>c</b>\\` `<B d={1} />`');
  });

  it('is escaped if it’s left from a code span that isn’t enabled', async () => {
    await expect(
      convert(
        `a \`${TAG}\` b`,
        () => {
          $findText(`\`${TAG}\``).setTextContent(`${TAG}\``);
        },
        { enabledButtons: ['bold'] },
      ),
    ).resolves.not.toMatch(/(?<!\\)<img/);
  });
});

describe('A tag in an indented code block', () => {
  const CODE = `\n\n    ${TAG}`;
  const LIVE_TAG_REGEX = /(?<!\\)<img/;

  it.each([
    ['the comment that ends the list above', `- a\n\n<!-- b -->${CODE}`, '<!-- b -->'],
    ['the paragraph that ends the list above', `1) a\n\nb${CODE}`, 'b'],
    ['the paragraph that ends the footnote above', `[^1]: a\n\nb${CODE}`, 'b'],
  ])('is escaped once %s is removed', async (_label, markdown, text) => {
    await expect(convert(markdown, () => undefined)).resolves.toMatch(LIVE_TAG_REGEX);
    await expect(
      convert(markdown, () => {
        $findText(text).getTopLevelElementOrThrow().remove();
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it.each([
    ['a marker', `<div>a</div>${CODE}`, '<div>a</div>', '1. <div>a</div>'],
    ['an element without Markdown', `<div>\n\na${CODE}`, '<div>', '<pre>'],
  ])('is escaped once the line above has %s', async (_label, markdown, text, newText) => {
    await expect(
      convert(markdown, () => {
        $findText(text).setTextContent(newText);
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it.each([
    ['the closing fence', '  ~~~', '  ~~'],
    ['the opening fence', '~~~', '~~'],
    ['the start of the item', '~~~', '1. ~~~'],
  ])('is escaped in a list item once %s is changed', async (_label, text, newText) => {
    const markdown = `- ~~~\n  a\n\n  ${TAG}\n  ~~~`;

    await expect(convert(markdown, () => undefined)).resolves.toBe(markdown);
    await expect(
      convert(markdown, () => {
        $findText(text).setTextContent(newText);
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it.each([
    ['a backtick is removed from a fence in a blockquote', '> ```\n> TAG\n> ```', '```', '``'],
    ['a fence in a blockquote is gone', '> ~~~\n> TAG\n> ~~~', '~~~', 'a'],
    [
      'its indentation in a nested blockquote is removed',
      '> > a\n> >\n> >     TAG',
      '     TAG',
      ' TAG',
    ],
    [
      'its line with an unsafe link isn’t indented',
      'a\n\n    TAG [b](javascript:c)',
      '    TAG [b](javascript:c)',
      'TAG [b](javascript:c)',
    ],
    ['the fence in an item has a second word', '- ~~~ js\n  TAG\n  ~~~', '~~~ js', '~~~ js x'],
    ['the item above only has an attribute list', '- {: .x} a\n\n      TAG', ' a', ''],
    [
      'the tag above over two lines isn’t closed',
      '<div\n  class="a">\n\nb\n\n</div>\n\n    TAG',
      '</div>',
      '<br>',
    ],
  ])('is escaped once %s', async (_label, markdown, text, newText) => {
    /**
     * Put the tag in a text.
     * @param {string} source Text.
     * @returns {string} Result.
     */
    const addTag = (source) => source.replace('TAG', TAG);

    await expect(convert(addTag(markdown), () => undefined)).resolves.toBe(addTag(markdown));
    await expect(
      convert(addTag(markdown), () => {
        $findText(addTag(text)).setTextContent(addTag(newText));
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it.each([
    ['   - a\n\n    b\n      TAG', '- a\n\n    b\n'],
    ['   - a\n| b\n\n    TAG', '- a\n| b\n\n'],
    ['   - a\n===\n\n    TAG', '- a\n===\n\n'],
  ])('is escaped if the list above is moved to the left: %j', async (markdown, start) => {
    const result = await convert(markdown.replace('TAG', TAG), () => undefined);

    expect(result).not.toMatch(LIVE_TAG_REGEX);
    expect(result.startsWith(start)).toBe(true);
  });

  it('is escaped if only the tag was told from the text of an item', async () => {
    const markdown = `-      ${TAG}`;

    await expect(convert(markdown, () => undefined)).resolves.toBe(markdown);
    await expect(
      convert(markdown, () => {
        const node = getRoot().getAllTextNodes()[0];

        node.setTextContent(node.getTextContent().trimStart());
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it('is escaped once the paragraph above goes on in its blockquote', async () => {
    const markdown = `1. a\n\n   > b\n   >\n   >     ${TAG}`;

    await expect(convert(markdown, () => undefined)).resolves.toBe(markdown);
    await expect(
      convert(markdown, () => {
        const [list, quote] = /** @type {ElementNode[]} */ (getRoot().getChildren());

        /** @type {ElementNode} */ (list.getFirstChildOrThrow()).append(...quote.getChildren());
        quote.remove();
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it('is escaped if the text has a line break', async () => {
    await expect(
      convert(`a${CODE}`, () => {
        const node = $findText(`    ${TAG}`);

        node.setTextContent(`    b\n\n${TAG}`);
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });

  it('is escaped if it’s typed where only CommonMark has code', async () => {
    await expect(
      convert('<div>\n\n    *a*', () => {
        const node = $findText('    *a*');

        node.setTextContent(`${node.getTextContent()} ${TAG}`);
      }),
    ).resolves.not.toMatch(LIVE_TAG_REGEX);
  });
});
