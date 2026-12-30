// @vitest-environment happy-dom

import { $generateNodesFromDOM as generateNodesFromDOM } from '@lexical/html';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { $createCodeNode as createCodeNode } from '@lexical/code-core';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { createComponent } from '#lib/test-utils/editor-component.js';
import { $appendBlocks } from './blocks.js';
import { convertMarkdownToLexical } from './import.js';
import { TABLE_ROW_REGEX } from './markdown/block-structure.js';
import { encodeSyntax } from './markdown/custom-syntax/mask.js';
import { exportMarkdown } from './update.js';

/**
 * Text in a document must never turn into a tag, a statement or a link when it’s exported, as an
 * app may have checked the document before passing it to the editor.
 */

const TAG = 'img src="x" onerror="alert(1)" />';
/** {@link TAG} with its quotes escaped, as in a link title written in double quotes. */
const ESCAPED_TAG = TAG.replaceAll('"', '\\"');
const STATEMENT = 'import x from "https://example.com/x.js"';

/**
 * Import the given Markdown, change the content, and export it.
 * @param {'markdown' | 'mdx'} format Format.
 * @param {string} markdown Markdown.
 * @param {(transformers: import('@lexical/markdown').Transformer[]) => void} [edit] Function to
 * change the content.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (format, markdown, edit = () => undefined) => {
  const { editor, enabledTransformers } = createEditor({ format });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);
  editor.update(() => edit(enabledTransformers), { discrete: true });

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Turn the last paragraph into a table row, like the Markdown shortcut does.
 * @param {import('@lexical/markdown').Transformer[]} transformers Transformers.
 */
const typeTableRow = (transformers) => {
  const paragraph = /** @type {any} */ (getRoot().getLastChild());

  const table = /** @type {any} */ (
    transformers.find(
      (transformer) => 'regExp' in transformer && transformer.regExp === TABLE_ROW_REGEX,
    )
  );

  table.replace(paragraph, [], ['| c |'], false);
};

afterEach(() => {
  disposeEditors();
});

describe.each(/** @type {const} */ (['markdown', 'mdx']))('Text in %s', (format) => {
  it.each([
    ['a character reference', `\\| &#60;${TAG} \\|`],
    ['an escape', `\\| \\<${TAG} \\|`],
  ])('stays text before a table with %s', async (_label, line) => {
    const output = await convert(format, `${line}\n| a |\n| --- |`);

    expect(output).toContain(`\\<${TAG}`);
    expect(output).toContain('| a |\n| --- |');
  });

  it('stays text when a table row is typed after it', async () => {
    const output = await convert(format, `\\| \\<${TAG} \\|\n\nb`, typeTableRow);

    expect(output).toBe(`| \\<${TAG} |\n| c |`);
  });

  it.each([
    ['a heading', '# a', '# a'],
    ['a paragraph with formatting', '\\| **a** \\|', '\\| **a** \\|'],
    ['a line break', '\\| a\nb \\|', '| a\nb |'],
    ['other text', 'a', 'a'],
    ['another row and text', 'a\n\n\\| b \\|', 'a\n\n| b |'],
  ])('is kept before a typed table row: %s', async (_label, markdown, rest) => {
    await expect(convert(format, `${markdown}\n\nb`, typeTableRow)).resolves.toMatch(
      new RegExp(`^${RegExp.escape(rest)}\\n+\\| c \\|$`),
    );
  });

  it.each([
    ['a paragraph', `a&#10;&#10;${STATEMENT}`],
    ['a paragraph with other line breaks', `a&#13;&#13;${STATEMENT}`],
    ['bold text', `**a&#10;&#10;${STATEMENT}**`],
    ['a heading', `# a&#10;&#10;${STATEMENT}`],
    ['a list', `- a&#10;&#10;${STATEMENT}`],
    ['a link', `[a&#10;&#10;${STATEMENT}](/b)`],
    ['a table', `| a&#10;&#10;${STATEMENT} |\n| --- |`],
  ])('stays on its line in %s', async (_label, markdown) => {
    await expect(convert(format, markdown)).resolves.toBe(markdown);
  });

  it('stays on its line when it’s turned into code', async () => {
    await expect(
      convert(format, `a&#10;&#10;${STATEMENT}`, () => {
        getRoot()
          .getAllTextNodes()
          .forEach((node) => node.toggleFormat('code'));
      }),
    ).resolves.toBe(`\`a  ${STATEMENT}\``);
  });

  it('keeps the references to reserved characters', async () => {
    const markdown =
      '[a]: java&#xFDD2;script:alert(1)\n\n[a] b&#64978;c `&#xFDD2;`\n\n# d&#xFDD7;e';

    await expect(convert(format, markdown)).resolves.toBe(markdown);
  });

  it('replaces the references to reserved characters in a link', async () => {
    await expect(convert(format, '[a](java&#xFDD2;script:b "c&#64978;d")')).resolves.toBe(
      '[a](java\uFFFDscript:b "c\uFFFDd")',
    );
  });
});

describe('Text next to other syntax', () => {
  it.each(
    /** @type {['markdown' | 'mdx', string, string, string][]} */ ([
      ['markdown', 'a web address', `http://a.b&#60;${TAG}`, `http://a.b&#60;${TAG}`],
      [
        'markdown',
        'an address and a line break',
        `www.a.b&#10;&#60;${TAG}`,
        `www.a.b&#10;&#60;${TAG}`,
      ],
      ['mdx', 'an address and a line break', `www.a.b&#10;&#60;${TAG}`, `www.a.b&#10;&#60;${TAG}`],
      ['mdx', 'an address after an underscore', `_www.a.b&#60;${TAG}`, `\\_www.a.b&#60;${TAG}`],
      [
        'mdx',
        'an address and syntax',
        `http://a.b&#38;{1}&#60;${TAG}`,
        `http://a.b&#38;{1}&#60;${TAG}`,
      ],
      ['markdown', 'a tag in a blockquote', `> <p>&#60;${TAG}</p>`, `> <p>&#60;${TAG}</p>`],
      ['markdown', 'a tag in a list', `- <p>&#60;${TAG}</p>`, `- <p>&#60;${TAG}</p>`],
      ['markdown', 'a tab in HTML', `<p>\n&#9;&#60;${TAG}\n</p>`, `<p>\n&#9;&#60;${TAG}\n</p>`],
      ['markdown', 'neither', `a &#60;${TAG} <https://b.c>`, `a \\<${TAG} <https://b.c>`],
      ['mdx', 'a tag', `<p>&#60;${TAG}</p>`, `<p>\\<${TAG}</p>`],
    ]),
  )('isn’t a tag in %s after %s', async (format, _label, markdown, result) => {
    await expect(convert(format, markdown)).resolves.toBe(result);
  });

  it('isn’t a tag after an address in an editor component', async () => {
    const components = [createComponent('my-link', /\[\[(.*?)\]\]/, { around: ['', ''] })];
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });

    await expect(
      convertMarkdownToLexical(editor, `[[http://a.b]]&#60;${TAG}`, enabledTransformers),
    ).resolves.toBe(`http://a.b&#60;${TAG}`);
  });

  it.each([
    ['a thematic break', ' ---', ' ---'],
    ['a heading', ' # a', ' # a'],
    ['an underline', '|\n===', '|\n==='],
    ['a bullet', '*', '*'],
    ['an expression', 'a {b}', 'a {b}'],
  ])('isn’t a statement after %s', async (_label, line, result) => {
    await expect(convert('mdx', `${line}\n&#105;${STATEMENT.slice(1)}`)).resolves.toBe(
      `${result}\n&#105;${STATEMENT.slice(1)}`,
    );
  });

  it('can start with the word that starts a statement after a line of text', async () => {
    await expect(convert('mdx', 'a\nimport b\n&#101;xport c')).resolves.toBe(
      'a\nimport b\nexport c',
    );
  });

  it.each([
    ['in separate nodes', '<p>import<sub> x</sub></p>', '&#105;mport x'],
    ['with the word in separate nodes', '<p>im<sub>port x</sub></p>', '&#105;mport x'],
    ['in a heading', '<h1>a<br>import x</h1>', '# a\n&#105;mport x'],
    ['that only starts alike', '<p>im<sub>pair x</sub></p>', 'impair x'],
  ])('isn’t a statement when pasted as HTML %s', (_label, html, result) => {
    const { editor, enabledTransformers } = createEditor({ format: 'mdx' });

    editor.update(
      () => {
        $appendBlocks(
          getRoot().clear(),
          generateNodesFromDOM(editor, new DOMParser().parseFromString(html, 'text/html')),
        );
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(result);
  });

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'is kept as code in %s if inline code isn’t enabled',
    async (format) => {
      const { editor, enabledTransformers } = createEditor({ format, enabledButtons: ['bold'] });
      const markdown = `**a** \`<${TAG}\` \\\`\`<b>\` \`\`c \` d\`\``;

      await expect(convertMarkdownToLexical(editor, markdown, enabledTransformers)).resolves.toBe(
        markdown,
      );
    },
  );

  it('is kept after a code fence if code blocks aren’t enabled', async () => {
    const { editor, enabledTransformers } = createEditor({ enabledButtons: ['bold'] });
    const markdown = `\`\`\` &#96;<${TAG}\na`;

    await expect(convertMarkdownToLexical(editor, markdown, enabledTransformers)).resolves.toBe(
      markdown,
    );
  });

  it.each([
    ['a link definition before a rule', `[a]: <${TAG}\n---`, `[a]: <${TAG}\n\n***`],
    ['a link definition before an underline', `[a]: <${TAG}\n===`, `[a]: <${TAG}\n===`],
    ['a definition that looks like a link', '[a]: \\[b](c)', '[a]: \\[b](c)'],
    [
      'text that looks like a definition',
      '\\[a](javascript:b)\n[c]: &#91;d](javascript:b)',
      '[a\\](javascript:b)\n\\[c\\]: [d\\](javascript:b)',
    ],
    ['a definition with a tab', `[a]: \`<b>\`\`&#9;c`, `[a]: \`<b>\`\`&#9;c`],
    // A title over lines is read as one, in which a tag is inert. The title is written in double
    // quotes, so those in it are escaped
    ['a link title over lines', `[a](b 'c\n<${TAG}')`, `[a](b 'c\n&#60;${TAG}')`],
    ['a link destination on a new line', `[a](\n<${TAG})`, `[a\\](\n\\<${TAG})`],
    ['code over lines in a blockquote', `> a\`b\n> <${TAG}\` c`, `> a\\\`b\n> \\<${TAG}\\\` c`],
    ['a code span over table-like lines', `\`<${TAG}\n| b\``, `\\\`\\<${TAG}\n| b\\\``],
    ['a code span after a line of dashes', `--\n\`<${TAG}\n| b\``, `--\n\\\`\\<${TAG}\n| b\\\``],
    [
      'a link title with a parenthesis over lines',
      `[a](/x 'b)c\n<${TAG}')`,
      `[a](/x 'b)c\n&#60;${TAG}')`,
    ],
    [
      'a link title with a table-like line',
      `[a](/x 'a|b|c\n|-|\n<${TAG}')`,
      `[a\\](/x 'a|b|c\n\n\\<${TAG}')`,
    ],
    ['a link title with a backtick', `[a](/b "\`") \`<${TAG}\``, `[a](/b "&#96;") \`<${TAG}\``],
    ['a link destination with a backtick', `[a](/\`) \`<${TAG}\``, `[a](/%60) \`<${TAG}\``],
    ['text that only looks like a link', `x](\`<${TAG}\`)`, `x\\](\`<${TAG}\`)`],
    [
      'a link with a backtick in a list item',
      `- a\n\n    [b](/\`) \`<${TAG}\``,
      `- a\n\n    [b](/%60) \`<${TAG}\``,
    ],
    ['a footnote reference', '[^1]\\(javascript:a)', '[^1]\\(javascript:a)'],
    ['an address and code', `www.a.b_\`<${TAG}\``, `www\\.a.b\\_\`<${TAG}\``],
  ])('stays inert in %s', async (_label, markdown, result) => {
    await expect(convert('markdown', markdown)).resolves.toBe(result);
  });

  it.each([
    // The line break of a title with syntax is written as a reference, which keeps it on one line
    [
      'an expression in a link title over lines',
      '[a](/x "b\n{alert(1)}")',
      '[a](/x "b&#10;{alert(1)}")',
    ],
    [
      'a tag in a link title over lines',
      `[a](/x 'b)c\n<${TAG}')`,
      `[a](/x "b)c&#10;<${ESCAPED_TAG}")`,
    ],
    ['a link destination with a backtick', '[a](/`) `<B />`', '[a](/%60) `<B />`'],
  ])('stays inert in MDX with %s', async (_label, markdown, result) => {
    await expect(convert('mdx', markdown)).resolves.toBe(result);
  });

  it.each([
    ['{f[0](`a`)}'],
    ['b {f[0](`a`)} c'],
    ['export const d = f[0](`a`)\n\ne'],
    ['<A b={f[0](`a`)} />'],
  ])('keeps MDX code that looks like a link with a backtick: %j', async (markdown) => {
    await expect(convert('mdx', markdown)).resolves.toBe(markdown);
  });

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'keeps definitions and other syntax in %s',
    async (format) => {
      const markdown = [
        'a[^1] (b) [c]: d [e][f]\n[g]: _h_ [i](j)',
        '[f]: /k "l"\n[m]: <n> (o)',
        '[^1]: p **q**',
        '> [r]: /s',
      ].join('\n\n');

      await expect(convert(format, markdown)).resolves.toBe(markdown);
    },
  );

  it.each(
    /** @type {['markdown' | 'mdx', string, string?][]} */ ([
      ['markdown', '[Note]: a b\n---', '## [Note]: a b'],
      ['markdown', '[Note]: a b\n===\n\n[^1]: c\nd', '# [Note]: a b\n\n[^1]: c\nd'],
      ['markdown', '[a\\](\n<b>x</b>)'],
      ['markdown', '[a\\](b "c\n\n<b>x</b> "d"'],
      ['markdown', '[a\\](b "c\n<b>x</b>" d)'],
      ['markdown', '| a | b |\n| --- | --- |\n| c \\` <b>d</b> | e |\n| f \\` | g |'],
      ['markdown', '- a \\`\n- <b>b</b> \\`'],
      ['markdown', 'a[^1](/b) c[^1](/b "d") e[^1](see note) f[^1][g]'],
      ['markdown', 'a http://b.c/d_e(f)`g`'],
      ['markdown', 'a http://b.c \\<d> \\<https://e.f>'],
      ['mdx', 'a &copy;\nimport b'],
      ['mdx', '&copy; a\nimport b'],
      ['mdx', '<https://a.b>\nexport c'],
      ['mdx', '[^1] a\nimport b'],
      ['mdx', '[^1]: a\nimport b'],
      ['markdown', '[a\\](\n<b />)'],
      ['mdx', '[a\\](\n<B />)'],
      ['markdown', 'Call `arr[0](`x`)` now'],
      ['mdx', 'Call `arr[0](`x`)` now'],
    ]),
  )('leaves harmless content alone in %s: %j', async (format, markdown, result = markdown) => {
    await expect(convert(format, markdown.replaceAll('\\`', '`'))).resolves.toBe(result);
  });

  it('leaves a statement keyword alone after a code span kept as text', async () => {
    const { editor, enabledTransformers } = createEditor({
      format: 'mdx',
      enabledButtons: ['bold'],
    });

    const markdown = '`a` b\nimport c';

    await expect(convertMarkdownToLexical(editor, markdown, enabledTransformers)).resolves.toBe(
      markdown,
    );
  });

  it.each([['a`b\n<c>` d'], ['[a](b "c\n<d>")'], ['[e]: /f "g"\n\nh`<i>`']])(
    'is given to an editor component as written: %j',
    async (content) => {
      const components = [
        createComponent('my-note', /^::\n(.*?)\n::$/ms, {
          inline: false,
          around: ['::\n', '\n::'],
        }),
      ];

      const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });
      const markdown = `::\n${content}\n::`;

      await expect(convertMarkdownToLexical(editor, markdown, enabledTransformers)).resolves.toBe(
        markdown,
      );
    },
  );

  it('only escapes a parenthesis after an editor component that ends with a bracket', async () => {
    const components = [createComponent('my-mark', /(\[\[.*?\]\]|@\w+@)/, { around: ['', ''] })];
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });

    await expect(
      convertMarkdownToLexical(
        editor,
        '[[a]]\\(javascript:b) @a@(b) [[a]](see b)',
        enabledTransformers,
      ),
    ).resolves.toBe('[[a]]\\(javascript:b) @a@(b) [[a]](see b)');
  });

  it('keeps a table with a backtick in two rows', async () => {
    const markdown = '| a\\` <b>c</b> |\n| --- |\n| d\\` |';

    await expect(convert('markdown', markdown)).resolves.toBe(markdown);
  });

  it('looks for addresses and HTML in linear time', { timeout: 20000 }, () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    expectLinearTime(
      (size) => size,
      (size) => {
        editor.update(
          () => {
            getRoot()
              .clear()
              .append(
                createParagraphNode().append(
                  ...Array.from({ length: size }, (_, index) =>
                    createTextNode('a <b> ').toggleFormat(index % 2 ? 'bold' : 'italic'),
                  ),
                ),
              );
            exportMarkdown(enabledTransformers);
          },
          { discrete: true },
        );
      },
      300,
    );
  });
});

describe.each(/** @type {const} */ (['markdown', 'mdx']))('Pasted HTML in %s', (format) => {
  it.each([
    ['a fence', `js\n\`\`\`\n\n${STATEMENT}`, '```js\na\n```'],
    ['a line break', `js\r\n<${TAG}`, '```js\na\n```'],
    ['a backtick', 'js`', '```js\na\n```'],
    ['a tilde and a backtick', '~js`', '```js\na\n```'],
  ])('can’t end a code block with %s in the language', (_label, language, result) => {
    const { editor, enabledTransformers } = createEditor({ format });
    const dom = new DOMParser().parseFromString('<pre>a</pre>', 'text/html');

    dom.querySelector('pre')?.setAttribute('data-language', language);

    editor.update(
      () => {
        $appendBlocks(getRoot().clear(), generateNodesFromDOM(editor, dom));
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(result);
  });
});

describe('Encoded MDX syntax', () => {
  it.each([
    [
      'after a code span that looks like a code block',
      '`~~~\n~~~js `{ok}`\nb {c}\n~~~',
      '~~~js `{ok}`\nb {c}\n~~~',
    ],
    ['after an expression with a fence', '{`\n~~~\n`}\n~~~js {b}\nc\n~~~', '~~~js {b}\nc\n~~~'],
    [
      'over lines',
      '{`\n~~~\n`}\n~~~js {b\n} {c}\nd\n~~~\n\ne {f}',
      '~~~js {b\n} {c}\nd\n~~~\n\ne {f}',
    ],
  ])('is restored in a code block %s', async (_label, markdown, result) => {
    const output = await convert('mdx', markdown);

    expect(output).toContain(result);
    expect(output).not.toMatch(/[\uFDD0-\uFDEF]/);
  });

  it('is restored again after a fence within it', async () => {
    const output = await convert(
      'mdx',
      '{`\n~~~\n`}\n~~~js\n{`\n~~~\n`}\n~~~css {a}\nb {c}\n~~~\n\nd {e}',
    );

    expect(output).toContain('b {c}');
    expect(output.endsWith('d {e}')).toBe(true);
    expect(output).not.toMatch(/[\uFDD0-\uFDEF]/);
  });

  it('is kept in a code block in a list item, which is imported as text', async () => {
    const markdown = '{`\n~~~\n`}\n\n- ~~~js {b}\n  x {c}\n  ~~~';

    await expect(convert('mdx', markdown)).resolves.toBe(markdown);
  });

  it('is told from a `<` before a line break', async () => {
    await expect(convert('mdx', 'a \\<&#10;b &lt;&#10;c')).resolves.toBe('a \\<&#10;b &lt;&#10;c');
  });

  it('is never exported with the key', async () => {
    const encoded = encodeSyntax('{a}');

    const output = await convert('mdx', 'b', () => {
      getRoot().append(createCodeNode(encoded));
    });

    expect(output).toContain('\uFDD8');
    expect(output).not.toContain(encoded);
  });
});

describe('Text like a link reference definition', () => {
  /**
   * Export lines of text, each of which can have a bold part between `**`.
   * @param {string} text Text.
   * @param {'markdown' | 'mdx'} [format] Format.
   * @returns {Promise<string>} Markdown.
   */
  const exportText = (text, format = 'markdown') =>
    convert(format, '', () => {
      getRoot()
        .clear()
        .append(
          ...text.split('\n').map((line) =>
            createParagraphNode().append(
              ...line
                .split('**')
                .map((part, index) => createTextNode(part).setFormat(index % 2 ? 'bold' : 0))
                .filter((node) => node.getTextContent()),
            ),
          ),
        );
    });

  // Kramdown hides the line, and makes a link of any reference to it
  it.each([
    ['[a]: b', '\\[a\\]: b'],
    ['  [a [b]: javascript:c', '  \\[a [b\\]: javascript:c'],
    ['[a\\]: b', '\\[a\\\\\\]: b'],
    ['[**a**]: b', '\\[**a**\\]: b'],
    ['[a **b]**: c', '\\[a **b]**: c'],
    ['[**a**', '[**a**'],
    ['[a] b]: c', '[a] b\\]: c'],
    ['a [b]: c', 'a [b]: c'],
    ['    [a]: b', '    [a\\]: b'],
  ])('stays visible: %j', async (text, expected) => {
    const markdown = await exportText(text);

    expect(markdown).toBe(expected);
    // It’s the same text once read again
    expect(await convert('markdown', markdown)).toBe(expected);
  });

  it('is only escaped where it’s needed in MDX', async () => {
    expect(await exportText('[a]: b', 'mdx')).toBe('[a\\]: b');
  });
});
