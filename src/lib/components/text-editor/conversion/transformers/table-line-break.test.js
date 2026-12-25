// @vitest-environment happy-dom

import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $isTableNode as isTableNode } from '@lexical/table';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $isLineBreakNode as isLineBreakNode,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { createComponent } from '#lib/test-utils/editor-component.js';
import { convertMarkdownToLexical } from '../import.js';
import { TABLE_ROW_REGEX } from '../markdown/block-structure.js';
import { exportMarkdown } from '../update.js';

/**
 * @import { ElementNode } from 'lexical';
 */

/**
 * Line breaks in table cells, which are written as break tags.
 */

/**
 * Wrap the given content in a table with a single body cell.
 * @param {string} content Cell content.
 * @returns {string} Markdown.
 */
const table = (content) => `| a |\n| --- |\n| ${content} |`;
/**
 * Get the content of the body cell.
 * @param {string} markdown Markdown of a table made by {@link table}.
 * @returns {string} Cell content.
 */
const getCell = (markdown) => markdown.split('\n')[2].slice(2, -2);

/**
 * Import the given Markdown, change the content, and export it.
 * @param {'markdown' | 'mdx'} format Format.
 * @param {string} markdown Markdown.
 * @param {(cell: ElementNode) => void} [edit] Function to change the body cell.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (format, markdown, edit) => {
  const { editor, enabledTransformers } = createEditor({ format });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  if (edit) {
    editor.update(
      () => {
        const tableNode = /** @type {any} */ (getRoot().getChildren().find(isTableNode));

        edit(tableNode.getChildAtIndex(1).getFirstChild());
      },
      { discrete: true },
    );
  }

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Check that the given Markdown is exported as expected, and that the output stays the same when
 * it’s imported again.
 * @param {'markdown' | 'mdx'} format Format.
 * @param {string} content Cell content.
 * @param {string} expected Expected cell content.
 */
const expectCell = async (format, content, expected) => {
  const output = await convert(format, table(content));

  expect(output).toBe(table(expected));
  await expect(convert(format, output)).resolves.toBe(output);
};

/**
 * Count the line breaks in the body cell of the table.
 * @param {'markdown' | 'mdx'} format Format.
 * @param {string} content Cell content.
 * @returns {Promise<number>} Number of line break nodes.
 */
const countBreaks = async (format, content) => {
  let count = 0;

  await convert(format, table(content), (cell) => {
    count = /** @type {any} */ (cell)
      .getChildren()
      .flatMap((/** @type {any} */ child) => child.getChildren())
      .filter(isLineBreakNode).length;
  });

  return count;
};

afterEach(() => {
  disposeEditors();
});

describe.each(/** @type {const} */ (['markdown', 'mdx']))('Line break in a %s table', (format) => {
  const br = format === 'mdx' ? '<br />' : '<br>';
  const spellings = format === 'mdx' ? ['<br />', '<br/>'] : ['<br>', '<br/>', '<br />', '<BR>'];

  it.each(spellings)('keeps %s as written', async (tag) => {
    await expectCell(format, `a${tag}b`, `a${tag}b`);
    await expect(countBreaks(format, `a${tag}b`)).resolves.toBe(1);
  });

  it.each([
    ['a tag with an attribute', format === 'mdx' ? 'a<br class="x" />b' : 'a<br class="x">b'],
    ['an escaped tag', 'a\\<br>b'],
    ['a tag in code', `\`a${br}b\``],
    ['a `\\n` in code', '`a\\nb`'],
    ['an escaped backslash', 'C:\\\\new'],
  ])('leaves %s alone', async (_label, content) => {
    await expectCell(format, content, content);
    await expect(countBreaks(format, content)).resolves.toBe(0);
  });

  it.each([
    ['a `\\n`', 'a\\nb', `a${br}b`],
    ['two of them', 'a\\n\\nb', `a${br}${br}b`],
    ['one after an escaped backslash', 'a\\\\\\nb', `a\\\\${br}b`],
    ['one in bold text', '**a\\nb**', `**a**${br}**b**`],
    ['one in a link', '[a\\nb](/u)', `[a${br}b](/u)`],
  ])('turns %s into a tag', async (_label, content, expected) => {
    await expectCell(format, content, expected);
  });

  it.each([
    ['a tag after an escaped backslash', `a\\\\${br}b`],
    ['a link', `[a${br}b](/u)`],
    ['a break at the start', `${br}a`],
    ['a break at the end', `a${br}`],
    ['a break alone', br],
    ['two breaks', `a${br}${br}b`],
    ['text like a list after a break', `a${br}- b`],
    ['text like a number after a break', `a${br}1. b`],
    ['text like a heading after a break', `a${br}# b`],
    ['text like a quote after a break', `a${br}> b`],
    ['text like an underline after a break', `a${br}---`],
    ['bold text on both sides', `**a**${br}**b**`],
    ['spaces before a break', `a  ${br}b`],
  ])('keeps %s', async (_label, content) => {
    await expectCell(format, content, content);
  });

  // Lexical closes the formatting at a line break and opens it again after it
  it.each(['**', '_'])('splits formatted text with “%s” at a break', async (marker) => {
    const mark = marker === '_' ? '*' : marker;

    await expectCell(format, `${marker}a${br}b${marker}`, `${mark}a${mark}${br}${mark}b${mark}`);
  });

  it('keeps a line break in a link URL as written', async () => {
    const output = await convert(format, table('[a](/b\\nc)'));

    expect(output).not.toMatch(/[\uFDD0-\uFDEF]/);
    expect(getCell(output)).toContain('\\n');
  });

  it('writes a tag between paragraphs', async () => {
    const output = await convert(format, table('a'), (cell) => {
      cell.append(createParagraphNode().append(createTextNode('b')));
    });

    expect(output).toBe(table(`a${br}b`));
    await expect(convert(format, output)).resolves.toBe(output);
  });

  it('writes a tag for each of two breaks', async () => {
    const output = await convert(format, table('a'), (cell) => {
      /** @type {any} */ (cell)
        .getFirstChild()
        .append(createLineBreakNode(), createLineBreakNode(), createTextNode('b'));
    });

    expect(output).toBe(table(`a${br}${br}b`));
  });

  it.each(['\\', '  '])('writes a tag for a hard line break made with “%s”', async (marker) => {
    const output = await convert(format, `b${marker}\nc\n\n${table('a')}`, (cell) => {
      const paragraph = /** @type {any} */ (getRoot().getFirstChild());

      /** @type {any} */ (cell).getFirstChild().append(...paragraph.getChildren());
      paragraph.remove();
    });

    expect(output).toBe(table(`ab${br}c`));
    await expect(convert(format, output)).resolves.toBe(output);
  });

  it('writes a typed tag as text', async () => {
    const output = await convert(format, table('a'), (cell) => {
      /** @type {any} */ (cell).getFirstChild().append(createTextNode(br));
    });

    expect(getCell(output)).toBe(`a\\${br}`);
    await expect(convert(format, output)).resolves.toBe(output);
    await expect(countBreaks(format, getCell(output))).resolves.toBe(0);
  });

  it('reads a tag in a typed row', async () => {
    const { editor, enabledTransformers } = createEditor({ format });

    await convertMarkdownToLexical(editor, 'b', enabledTransformers);
    editor.update(
      () => {
        const transformer = /** @type {any} */ (
          enabledTransformers.find((t) => 'regExp' in t && t.regExp === TABLE_ROW_REGEX)
        );

        transformer.replace(getRoot().getFirstChild(), [], ['| c<br>d\\ne |'], false);
      },
      { discrete: true },
    );
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(`| c${br}d${br}e |`);
  });
});

describe('Line break in other table cells', () => {
  it('keeps syntax with `\\n` in MDX', async () => {
    await expectCell('mdx', "{a.split('\\n')}<br />b", "{a.split('\\n')}<br />b");
  });

  it('keeps a tag around a break in MDX', async () => {
    await expectCell('mdx', '<b>a<br />b</b>', '<b>a<br />b</b>');
  });

  it('keeps an element written as a pair of tags in MDX', async () => {
    await expectCell('mdx', 'a<br></br>b', 'a<br></br>b');
  });

  it('leaves a component in MDX alone', async () => {
    await expectCell('mdx', 'a<BR />b', 'a<BR />b');
    await expect(countBreaks('mdx', 'a<BR />b')).resolves.toBe(0);
  });

  it('keeps a `\\n` in an HTML attribute', async () => {
    await expectCell('markdown', '<i title="a\\nb">c</i>', '<i title="a\\nb">c</i>');
  });

  it('writes `<br>` with math', async () => {
    const { editor, enabledTransformers } = createEditor({
      format: 'markdown',
      enabledButtons: /** @type {any[]} */ (['bold', 'math']),
    });

    await convertMarkdownToLexical(editor, table('$a$\\nb'), enabledTransformers);
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(table('$a$<br>b'));
  });

  it('keeps a component with a break tag', async () => {
    const components = [createComponent('my-link', /\[\[(.*?)\]\]/, { around: ['[[', ']]'] })];
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });

    await convertMarkdownToLexical(editor, table('[[a]]<br>b'), enabledTransformers);
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(table('[[a]]<br>b'));
  });

  it.each(['$\\nu$', 'x $a \\neq b$ y', '$$\\nabla f$$', '$a$ and $\\not b$'])(
    'keeps the TeX command in %j',
    async (content) => {
      await expectCell('markdown', content, content);
      await expectCell('mdx', content, content);
    },
  );

  it.each([
    ['$a$\\nb', '$a$<br>b'],
    ['$a$\\n$b$', '$a$<br>$b$'],
    ['$5\\n$10', '$5<br>$10'],
    ['\\$a\\nb$', '$a<br>b$'],
    ['$\\nu$\\nb', '$\\nu$<br>b'],
  ])('reads the `\\n` outside math in %j', async (content, expected) => {
    await expectCell('markdown', content, expected);
  });

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'gives a component its Markdown as is in the %s format',
    async (format) => {
      /** @type {string[][]} */
      const seen = [];

      const components = [
        createComponent('my-link', /\[\[(?<text>.*?)(?:\|(.*?))?\]\]/, {
          /**
           * Record the captured strings.
           * @param {string[]} captures Captured strings.
           * @returns {string} Markdown.
           */
          getMarkdown: (captures) => {
            seen.push(captures);

            return `[[${captures[0]}]]`;
          },
        }),
      ];

      const { editor, enabledTransformers } = createEditor({ format, components });
      const breakTag = format === 'mdx' ? '<br />' : '<br>';

      await convertMarkdownToLexical(editor, table('[[a\\nb]]\\nc'), enabledTransformers);
      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(
        table(`[[a\\nb]]${breakTag}c`),
      );
      expect(seen[0]).toEqual(['a\\nb', undefined]);
    },
  );

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'keeps the backslashes before a `\\n` in a component in the %s format',
    async (format) => {
      const components = [createComponent('my-link', /\[\[(.*?)\]\]/, { around: ['[[', ']]'] })];
      const { editor, enabledTransformers } = createEditor({ format, components });
      const markdown = table('[[a\\\\\\nb]] [[c\\\\nd]] [[\\\\\\\\\\ne]]');

      await convertMarkdownToLexical(editor, markdown, enabledTransformers);
      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(markdown);
    },
  );

  it.each([
    ['US$\\nCA$', 'US$<br>CA$'],
    ['$5\\nor 10 US$', '$5<br>or 10 US$'],
    ['$a$\\nnu $b$', '$a$<br>nu $b$'],
  ])('reads the `\\n` between dollar signs in %j', async (content, expected) => {
    await expectCell('markdown', content, expected);
  });

  it('keeps TeX in a component after a dollar sign', async () => {
    const components = [createComponent('my-link', /\[\[(.*?)\]\]/, { around: ['[[', ']]'] })];
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', components });
    const markdown = table('$x [[$\\nu$]] [[<b title="\\nb">]]');

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(markdown);
  });

  it.each(
    /** @type {const} */ ([
      ['markdown', '@bob\\nnext', '@bob<br>next', ['bob']],
      ['markdown', '@bob<br>@eve<br>next', '@bob<br>@eve<br>next', ['bob', 'eve']],
      ['markdown', '@bob next<br>x', '@bob next<br>x', ['bob']],
      ['mdx', '@bob\\nnext', '@bob<br />next', ['bob']],
      ['mdx', '@bob<br />next', '@bob<br />next', ['bob']],
    ]),
  )(
    'ends a component with an open end at a line break in the %s format in %j',
    async (format, content, expected, values) => {
      /** @type {string[]} */
      const seen = [];

      const components = [
        createComponent('mention', /@(\S+)/, {
          /**
           * Record the value.
           * @param {string[]} captures Captured strings.
           * @returns {string} Markdown.
           */
          getMarkdown: ([value]) => {
            seen.push(value);

            return `@${value}`;
          },
        }),
      ];

      const { editor, enabledTransformers } = createEditor({ format, components });

      await convertMarkdownToLexical(editor, table(content), enabledTransformers);
      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(table(expected));
      expect([...new Set(seen)]).toEqual(values);
    },
  );

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'keeps a `\\n` in a link URL and title out of the editor in the %s format',
    async (format) => {
      const { editor, enabledTransformers } = createEditor({ format });
      const markdown = table('[a](/b\\nc "d\\ne") [![f\\ng](/h\\ni)](/j\\nk)');

      await convertMarkdownToLexical(editor, markdown, enabledTransformers);
      expect(editor.read(() => getRoot().getTextContent())).toContain('![f\\ng](/h\\ni)');
      expect(
        editor.read(() =>
          getRoot()
            .getAllTextNodes()
            .map((node) => node.getParent())
            .filter(isLinkNode)
            .map((node) => [node.getURL(), node.getTitle()]),
        ),
      ).toEqual(
        expect.arrayContaining([
          ['/b\\nc', 'd\\ne'],
          ['/j\\nk', null],
        ]),
      );
      // A backslash in a link is escaped, like outside a table
      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(
        table('[a](/b\\\\nc "d\\\\ne") [![f\\ng](/h\\ni)](/j\\\\nk)'),
      );
    },
  );

  it.each(
    /** @type {const} */ ([
      ['markdown', '@bob<br>x', ['bob']],
      ['markdown', '@bob\\n@eve', ['bob', 'eve']],
      ['markdown', '@bob<br>@eve', ['bob', 'eve']],
      ['mdx', 'a @bob<br />x', ['bob']],
      ['mdx', '@bob<br />@eve @', ['bob', 'eve']],
    ]),
  )(
    'reads a component between whitespace at a line break in the %s format in %j',
    async (format, content, values) => {
      /** @type {Set<string>} */
      const seen = new Set();

      const components = [
        createComponent('mention', /(?<=^|\s)@(\w+)(?=\s|$)/, {
          /**
           * Record the value.
           * @param {string[]} captures Captured strings.
           * @returns {string} Markdown.
           */
          getMarkdown: ([value]) => {
            seen.add(value);

            return `@${value}`;
          },
        }),
      ];

      const { editor, enabledTransformers } = createEditor({ format, components });

      await convertMarkdownToLexical(editor, table(content), enabledTransformers);
      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(
        table(content.replace('\\n', '<br>')),
      );
      expect([...seen]).toEqual(values);
    },
  );
});
