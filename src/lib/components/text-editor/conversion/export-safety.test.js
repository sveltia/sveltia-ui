// @vitest-environment happy-dom

import { $createLinkNode as createLinkNode } from '@lexical/link';
import {
  $createListItemNode as createListItemNode,
  $createListNode as createListNode,
} from '@lexical/list';
import { $createCodeNode as createCodeNode } from '@lexical/code-core';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { exportMarkdown } from './update.js';

/**
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * Text must stay text in every Markdown processor a site may use, like CommonMark and kramdown,
 * while the content that isn’t edited has to be saved as it was.
 */

const TAG = '<img src="x" onerror="alert(1)">';

/**
 * Import the given Markdown, change the content, and export it.
 * @param {string} markdown Markdown.
 * @param {() => void} [edit] Function to change the content.
 * @param {'markdown' | 'mdx'} [format] Format.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (markdown, edit = () => undefined, format = 'markdown') => {
  const { editor, enabledTransformers } = createEditor({ format });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);
  editor.update(edit, { discrete: true });

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Create inline code.
 * @param {string} text Text.
 * @returns {TextNode} Node.
 */
const code = (text) => createTextNode(text).setFormat('code');
/**
 * Create a link.
 * @param {...LexicalNode} children Children.
 * @returns {ElementNode} Node.
 */
const link = (...children) => createLinkNode('/u').append(...children);

/**
 * Export a paragraph with the given nodes, after the given Markdown.
 * @param {() => LexicalNode[]} getNodes Function to create the nodes.
 * @param {'markdown' | 'mdx'} [format] Format.
 * @returns {Promise<string>} Markdown.
 */
const type = (getNodes, format) =>
  convert(
    '',
    () =>
      getRoot()
        .clear()
        .append(createParagraphNode().append(...getNodes())),
    format,
  );

afterEach(disposeEditors);

describe('Content that isn’t edited', () => {
  it.each([
    'Example:\n\n    <script>\n    const t = `<b>hi</b>`;\n    </script>',
    // eslint-disable-next-line no-template-curly-in-string
    '> <script>\n> const t = `${a<b}`;\n> </script>',
    '- <div class="note">\n  Run `git checkout <branch>` now.\n  </div>',
    '- <p>Use `<br>` here</p>',
    '<math>`<b>`</math>',
    '<img src="a.png"\n  alt="b">',
    'See <img src="a.png"\n  alt="b"> here and <a\nhref="/x">link</a>.',
    'a <!-- b\nc --> d',
    'a <?b\nc?> <!B\nc> <![CDATA[b\nc]]> d',
    'a < b\nc > d',
    'a\n\n: [b]: /c',
    'a\n{: onclick="b"}',
    'a\n{: .b\nonclick="c"}',
    '[a](/b){: onclick="if(a){b()\\}"}',
    'a\n{: .b\n#c}',
    '{::nomarkdown}a{:/}',
    'a\n{: .b }',
    '` <b>` a',
    '``  <b> `` a',
  ])('is saved as it was: %j', async (markdown) => {
    expect(await convert(markdown)).toBe(markdown);
  });

  it('is no longer trusted once it’s edited', async () => {
    expect(
      await convert('- <div>\n  `<b>` `<i>`\n  </div>', () => {
        getRoot()
          .getAllTextNodes()
          .find((node) => node.getTextContent() === '<b>')
          ?.setTextContent('<u>');
      }),
    ).toBe('- <div>\n  `&#60;u>` `<i>`\n  </div>');
  });

  it.each([
    // The line without indentation is out of the list
    ['- <div>\npara `<b>`', '- <div>\n  para `&#60;b>`'],
    ['- <div>\npara `<b>`\n  `<b>`', '- <div>\n  para `&#60;b>`\n  `&#60;b>`'],
  ])('isn’t trusted if it may not have been live: %j', async (markdown, expected) => {
    expect(
      await convert(markdown, () => {
        const node = getRoot()
          .getAllTextNodes()
          .find((text) => text.getTextContent() === 'para ');

        node?.setTextContent('  para ');
      }),
    ).toBe(expected);
  });

  it('isn’t trusted if it wasn’t live', async () => {
    // The blank line starts an HTML block
    expect(await convert('- a\n  <b-c>\n  `<b>`\n- `<i>`')).toBe('- a\n  <b-c>\n  `<b>`\n- `<i>`');
  });
});

describe('Text like a definition', () => {
  it.each([
    [': [a]: b', ': \\[a\\]: b'],
    [': : [a]: b', ': : \\[a\\]: b'],
    ['   [[^a]: b', '\\[\\[^a\\]: b'],
    ['\\[a]: b', '\\\\[a]: b'],
  ])('stays visible: %j', async (text, expected) => {
    expect((await type(() => [createTextNode(text)])).trimStart()).toBe(expected);
  });

  it.each(['    [a]: b', '\t[a]: b', '\f[a]: b', '    a'])(
    'stays visible in a list item: %j',
    async (text) => {
      const markdown = await convert('', () => {
        getRoot()
          .clear()
          .append(
            createListNode('bullet').append(createListItemNode().append(createTextNode(text))),
          );
      });

      expect(markdown).toMatch(/\\\[a\\\]: b$|a$/);
    },
  );

  it('stays visible in a paragraph of a list item', async () => {
    expect(
      await convert('- x\n\n    y', () => {
        getRoot().getAllTextNodes().at(-1)?.setTextContent('    [a]: b');
      }),
    ).toContain('\\[a\\]: b');
  });

  it('is only read at the start of a line', async () => {
    expect(await type(() => [createTextNode('x'), code('y'), createTextNode('[a]: b')])).toBe(
      'x`y`[a]: b',
    );
  });

  it.each([
    ['a]: b', '[a&#93;: b](/u)'],
    ['[]:]: b', '[[&#93;:&#93;: b](/u)'],
    ['a\\]:]: b', '[a\\\\&#93;:&#93;: b](/u)'],
    ['a] b', '[a\\] b](/u)'],
  ])('stays visible in a link: %j', async (text, expected) => {
    expect(await type(() => [link(createTextNode(text))])).toBe(expected);
    expect(await type(() => [createTextNode('x '), link(createTextNode(text))])).toMatch(/\\\]/);
    expect(await type(() => [link(createTextNode(text))], 'mdx')).toMatch(/\\\]/);
  });
});

describe('Code', () => {
  it('has double backticks if kramdown wouldn’t read single ones', async () => {
    expect(await type(() => [code(` ${TAG}`)])).toBe(`\`\`  ${TAG} \`\``);
    expect(await type(() => [code(' a'), createTextNode('\\ '), code('<b>')])).toBe(
      '``  a ``\\ `<b>`',
    );
    expect(await convert('`` <b>`` a')).toBe('``  <b> `` a');
    expect(await type(() => [code(' \n<b>')])).toBe('``   <b> ``');
    expect(
      await type(() => [createTextNode('a'), code(' <b>').toggleFormat('strikethrough')]),
    ).toBe('a~~``  <b> ``~~');
    expect(await type(() => [code(' a')])).toBe('` a`');
    expect(await type(() => [createTextNode('a'), code(' <b>')])).toBe('a` <b>`');
    expect(await type(() => [code(' '), createTextNode('a '), code('<b>')])).toBe(
      '<code> </code>a `<b>`',
    );
    expect(await type(() => [code(' a'), createTextNode(' '), link(code('<b>'))])).toBe(
      '``  a `` [`<b>`](/u)',
    );
    expect(await type(() => [link(createTextNode('a '), code(' b')), code('<b>')])).toBe(
      '[a ``  b ``](/u)`<b>`',
    );
    expect(await type(() => [code(' <b>')], 'mdx')).toBe('` <b>`');
  });

  it('is written as HTML in what kramdown takes for a table', async () => {
    expect(await type(() => [createTextNode('| '), code(' <b>|')])).toBe(
      '| <code> &#60;b&#62;&#124;</code>',
    );
    expect(await convert('| ``  <b> ``')).toBe('| ``  <b> ``');
    expect(await convert('| ` <b>`')).toBe('| ` <b>`');
  });

  it('isn’t cut by a web address before it', async () => {
    expect(
      await type(() => [createTextNode('www.a.b'), code('c'), createTextNode(' '), code('<d>')]),
    ).toBe('www\\.a.b`c` `<d>`');
    expect(await type(() => [createTextNode('www.a.b'), code('c')])).toBe('www&#46;a.b`c`');
    expect(
      await type(() => [createTextNode('www.a.b'), link(createTextNode('c')), code('<d>')]),
    ).toBe('www\\.a.b[c](/u)`<d>`');
  });

  it('isn’t split at a pipe after a backtick', async () => {
    expect(await type(() => [createTextNode('*` '), code('[a](b)|')])).toBe('\\*&#96; `[a](b)|`');
    expect(await type(() => [createTextNode('*` '), code('[a](b)')])).toBe('\\*\\` `[a](b)`');
  });

  it('can’t end an HTML block', async () => {
    expect(
      await convert('<!-- a', () => {
        getRoot().append(createCodeNode('js').append(createTextNode(`-->\n${TAG}`)));
      }),
    ).toBe(`<!-- a\n\n\`\`\`js\n-->\n${TAG.replace('<', '&#60;')}\n\`\`\``);
  });

  it.each([
    ['<math>', '</math>', true],
    ['<video controls>', '</video>', true],
    ['<kbd>', '</KBD>', true],
    ['<math><video></video>', '</math>', true],
    ['<span markdown="0">', '</span>', true],
    ['<span markdown="0"><span></span>', '</span>', true],
    ['<math title="</math>">', '</math>', true],
    ['<math><!-- </math> -->', '</math>', true],
    ['<span>', '</span>', false],
    ['<math></math>', '<b>', false],
    ['<math/>', '<b>', false],
    ['</math>', '<b>', false],
  ])('is written as HTML in an element kramdown keeps as is: %s', async (open, close, isHtml) => {
    expect(
      await convert(`a ${open}b${close} c`, () => {
        const paragraph = /** @type {ElementNode} */ (getRoot().getFirstChild());
        const b = paragraph.getAllTextNodes().find((node) => node.getTextContent() === 'b');

        b?.insertAfter(code('<i>'));
        paragraph.append(createLineBreakNode());
      }),
    ).toContain(`b${isHtml ? '<code>&#60;i&#62;</code>' : '`<i>`'}${close} c`);
  });

  it('is escaped if a tag is typed in the raw syntax in an HTML block', async () => {
    const { editor, enabledTransformers } = createEditor({ enabledButtons: ['bold'] });

    await convertMarkdownToLexical(editor, '- <div>\n  `code`\n\n`code`', enabledTransformers);
    editor.update(
      () => {
        getRoot()
          .getAllTextNodes()
          .filter((node) => node.getTextContent() === '`code`')
          .forEach((node) => node.setTextContent(`\`${TAG}\``));
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(
      `- <div>\n  \`${TAG.replace('<', '&#60;')}\`\n\n\`${TAG}\``,
    );
  });
});

describe('Attribute lists', () => {
  it('are escaped if they can run a script', async () => {
    // The markers of the format are in the way
    expect(
      await type(() => [
        createTextNode('a{: .b}{'),
        createTextNode(': on').setFormat('bold'),
        createTextNode('click="c"} {: .d}'),
      ]),
    ).toBe('a{: .b}{**: on**click="c"} {: .d}');
    expect(await type(() => [createTextNode('{: onclick="c" \\}')])).toMatch(/^\\\{:/);
    expect(await type(() => [createTextNode('{: href="\u0001javascript:c"}')])).toMatch(/^\\\{:/);
    expect(await type(() => [link(createTextNode('{: a')), createTextNode(' onclick="c"}')])).toBe(
      '[\\{: a](/u) onclick="c"}',
    );
    expect(
      await convert('a\n{:\n\nb', () => {
        getRoot()
          .getLastChild()
          ?.replace(createParagraphNode().append(createTextNode('onclick="c"}')));
      }),
    ).toBe('a\n\\{:\n\nonclick="c"}');

    expect(await type(() => [createTextNode('*{*{: onclick="c"}')])).toBe(
      '\\*{\\*\\{: onclick="c"}',
    );
    expect(
      await type(() => [
        createTextNode('{:'),
        createLineBreakNode(),
        createTextNode('onclick="c"}'),
      ]),
    ).toBe('\\{:\nonclick="c"}');
    expect(await type(() => [createTextNode('{::nomarkdown}')])).toBe('\\{::nomarkdown}');
  });

  it('are kept otherwise', async () => {
    expect(await type(() => [createTextNode('a{: .b}')])).toBe('a{: .b}');
  });
});

describe('Text typed into a tag', () => {
  /**
   * Edit the text of the first node.
   * @param {string} markdown Markdown.
   * @param {string} text New text.
   * @returns {Promise<string>} Markdown.
   */
  const edit = (markdown, text) =>
    convert(markdown, () => {
      getRoot().getAllTextNodes()[0].setTextContent(text);
    });

  it.each([
    ['<p class="a">b</p>', '<p onclick="x" class="a">', '<p onclick&#61;"x" class="a">'],
    ['<p class="a">b</p>', '<p srcdoc = "x">', '<p srcdoc &#61; "x">'],
    ['<a href="/a">b</a>', '<a href="javascript:x">', '<a href&#61;"javascript:x">'],
    ['<a href="/a">b</a>', '<a href="java&Tab;script:x">', '<a href&#61;"java&Tab;script:x">'],
    ['<a href="/a">b</a>', '<a href="&#0106;avascript:x">', '<a href&#61;"&#0106;avascript:x">'],
    ['<a href="/a">b</a>', '<a href="&#x6a;avascript:x">', '<a href&#61;"&#x6a;avascript:x">'],
    ['<a href="/a">b</a>', '<a href="/b?c&d">', '<a href="/b?c&d">'],
    ['<p onclick="a">b</p>', '<p onclick="b">', '<p onclick="b">'],
    ['<b>b</b>', '<script>', '&#60;script>'],
    ['<iframe src="/a"></iframe>', '<iframe src="/b">', '<iframe src="/b">'],
  ])('can’t run a script: %j to %j', async (markdown, text, expected) => {
    expect((await edit(`a ${markdown}`, 'a ')).startsWith('a ')).toBe(true);
    expect(
      await convert(`a ${markdown}`, () => {
        getRoot().getAllTextNodes()[1].setTextContent(text);
      }),
    ).toContain(expected);
  });
});

describe('Text in MDX', () => {
  it.each([
    ['a <\u00a0b', 'a \\<\u00a0b'],
    ['a < b', 'a < b'],
  ])('has a tag with other whitespace escaped: %j', async (text, expected) => {
    expect(await type(() => [createTextNode(text)], 'mdx')).toBe(expected);
  });
});

describe('A tag after a web address', () => {
  it('is escaped in a link as well', async () => {
    expect(
      await type(() => [createTextNode('www.a.b'), link(createTextNode('[<style>'))]),
    ).toContain('&#60;style>');
  });
});

describe('A tag only kramdown reads', () => {
  it.each([
    ['a <名前> b', 'a \\<名前> b'],
    ['<_a> <:b> <é>', '<\\_a> \\<:b> \\<é>'],
    ['a <3 < b <。 <=', 'a <3 < b <。 <='],
  ])('is escaped: %j', async (text, expected) => {
    expect(await type(() => [createTextNode(text)])).toBe(expected);
  });

  it('is escaped over nodes and in HTML', async () => {
    expect(
      await type(() => [
        createTextNode('<').setFormat('italic'),
        createTextNode('> '),
        code('<b>'),
      ]),
    ).toBe('_\\<_> `<b>`');
    expect(await type(() => [createTextNode('a <'), createTextNode('名').setFormat('bold')])).toBe(
      'a \\<**名**',
    );
    expect(await type(() => [createTextNode('a <'), createTextNode('3').setFormat('bold')])).toBe(
      'a <**3**',
    );
    expect(
      await convert('<b>a</b> c', () => {
        getRoot().getAllTextNodes().at(-1)?.setTextContent(' <名前>');
      }),
    ).toContain('&#60;名前>');
  });
});
