// @vitest-environment happy-dom

import { $isHeadingNode as isHeadingNode } from '@lexical/rich-text';
import { $createTextNode as createTextNode, $getRoot as getRoot } from 'lexical';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors, markdownToHtml } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { findFootnoteCodeBlocks } from './markdown/custom-syntax/tokens.js';
import { joinMultilineLinks } from './markdown/multiline-links.js';
import { addImportPlaceholders } from './markdown/placeholders.js';
import { UNREAD_MARKERS } from './transformers/raw-syntax.js';
import { exportMarkdown } from './update.js';

/**
 * Content that isn’t edited has to keep its meaning when it’s saved, even if it’s written another
 * way.
 */

disableCodeHighlighter();
afterEach(disposeEditors);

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
 * Get what the given Markdown means to GitHub Flavored Markdown.
 * @param {string} markdown Markdown.
 * @returns {object} Syntax tree without the positions.
 */
const parse = (markdown) =>
  JSON.parse(
    JSON.stringify(unified().use(remarkParse).use(remarkGfm).parse(markdown), (key, value) =>
      key === 'position' ? undefined : value,
    ),
  );

/**
 * Check that the Markdown keeps its meaning, and doesn’t change when saved again.
 * @param {string} markdown Markdown.
 * @returns {Promise<string>} Markdown once saved.
 */
const expectSameMeaning = async (markdown) => {
  const output = await convert(markdown);

  expect(parse(output)).toEqual(parse(markdown));
  await expect(convert(output)).resolves.toBe(output);

  return output;
};

describe('Markdown that is saved without edits', () => {
  it.each([
    ['an escaped pipe in a table in a blockquote', '> | a |\n> | - |\n> | b\\|c |'],
    ['an escaped pipe in a table in a list item', '- | a |\n  | - |\n  | b\\|c |'],
    ['an escaped pipe in a table without outer pipes', 'a | b\n--|--\nc\\|d | e'],
    ['text that looks like a table row', '\\|x\\|'],
    ['formatted text between escaped pipes', '\\| **a** `b` [c](d) \\|'],
    ['text that looks like a table row on a later line', 'a\n\\| b \\|\nc'],
    ['text that looks like a table row before a table', '\\| a \\|\n\n| b |\n| --- |\n| c |'],
    ['pipes around text over two lines', '| a\nb |'],
    ['pipes in a list item and a blockquote', '- | a |\n\n> | b |'],
    ['a line with only two pipes', '||'],
    ['a pipe at one end', '| a\n\nb |'],
    ['a hard line break in a link text', '[a\\\nb](c)'],
    ['a hard line break in a link text in a blockquote', '> [a\\\n> b](c)'],
    ['asterisks in a web address', 'https://a.com/x?q=*&r=*'],
    ['asterisks in a web address path', 'http://a.com/*b*'],
    ['a web address after bold text', '**a** http://a.com/*b*'],
    ['a heading that ends with an escaped hash', '# Issue \\#'],
    ['a heading in a blockquote that ends with an escaped hash', '> # Issue \\#'],
    ['asterisks in a web address after a spaced one', 'a * b http://a.com/*y*'],
    ['a heading that ends with escaped hashes', '## a \\#\\#'],
    ['a heading with a closing sequence', '# a ##'],
    ['an escaped image', '\\![a](b)'],
    ['an image', '![a](b)'],
  ])('is written as before: %s', async (_label, markdown) => {
    await expect(expectSameMeaning(markdown)).resolves.toBe(markdown);
  });

  it.each([
    ['bold text before backticks', '**a** ```x```', '**a** `x`'],
    ['italic text before backticks', '_a_ ```x```', '_a_ `x`'],
    ['struck text before backticks', '~~a~~ ```x```', '~~a~~ `x`'],
    ['a link before backticks', '[a](b) ```x```', '[a](b) `x`'],
    ['code before backticks', '`a` ```x```', '`a` `x`'],
    ['a break tag before backticks', 'a<br> ```x```', 'a<br> `x`'],
    ['an image before backticks', '![a](b) ```x```', '![a](b) `x`'],
    ['code with backticks after a link', '[a](b)`d``d`', '[a](b)``` d``d ```'],
    ['a nested quote', '> a\n>> b', '> a\n> > b'],
    ['a nested quote after a blank line', '> a\n>\n>> b', '> a\n>\n> > b'],
    ['a nested quote after another one', '> > a\n>> b', '> > a\n> > b'],
    ['a quote line without a space', '> a\n>b', '> a\n> b'],
    ['a setext heading that ends with a hash', 'a #\n===', '# a \\#'],
    ['a hash before a closing sequence', '# a \\# ##', '# a # ##'],
    ['an empty table row', '|a|\n|-|\n||', '| a |\n| --- |\n|  |'],
    ['an empty header row', '||\n|-|\n|a|', '|  |\n| --- |\n| a |'],
  ])('keeps its meaning: %s', async (_label, markdown, expected) => {
    await expect(expectSameMeaning(markdown)).resolves.toBe(expected);
  });

  // The formatting is split into lines, which shows the same
  it('keeps a link with a hard line break in bold text', async () => {
    const output = await convert('[**a\\\nb**](c)');

    expect(output).toBe('[**a**\\\n**b**](c)');
    await expect(convert(output)).resolves.toBe(output);
  });

  it.each([
    ['a code block', '```\n> a\n>> b\n||\n\\![a](b) b\\|c\n# a #\nhttp://a.com/*x*\n```'],
    ['code spans', 'a `b\\|c` `\\![a](b)` `>> d` `||` `# e #`'],
    ['a table cell', '| a |\n| --- |\n| b\\|c |'],
    ['code in a table cell', '| `x\\|y` |\n| --- |\n| z |'],
    ['a pipe in prose', 'a | b'],
    ['pipes without a table', 'a\n\n||'],
    ['a heading that ends with a hash after a letter', '## C#'],
    ['a quote in an HTML block', '<div>\n> a\n>> b\n</div>'],
    ['an exclamation mark before a link', 'Wow! [a](b)'],
    ['italic text with a web address', '_see http://a.com/x_'],
  ])('is left alone: %s', async (_label, markdown) => {
    await expect(expectSameMeaning(markdown)).resolves.toBe(markdown);
  });
});

describe('Code that is inert in the source', () => {
  const tag = '<img src=x onerror=alert(1)>';

  it.each([
    ['Liquid output', `a \`\n{{ a*b ${tag} }}\``],
    ['a Liquid tag', `\`\n{% include x.html a="*${tag}*" %}\``],
    ['a link with Liquid code', `\`\n[${tag}]({% link a.md %})\``],
    ['Liquid output in a list item', `- a \`\`\n  {{ "a\\b${tag}" }}\`\``],
    ['Liquid output in a blockquote', `> \`\n> {{ a*b ${tag} }}\``],
  ])('stays inert in a code span that can’t be imported: %s', async (_label, markdown) => {
    expect(JSON.stringify(parse(markdown))).not.toContain('"type":"html"');

    const output = await convert(markdown);

    expect(output).toContain('\\<img');
    expect(JSON.stringify(parse(output))).not.toContain('"type":"html"');
  });

  it.each([
    ['Liquid code with a tag', '{{ "a_b<b>" }}'],
    ['a code span with Liquid code', `\`a {{ x*${tag} }}\``],
    ['a code block in a footnote', `[^1]:\`\`\`${tag}`],
    ['a code block with tildes in a footnote', `[^1]: ~~~ ${tag}`],
  ])('is written as before: %s', async (_label, markdown) => {
    await expect(expectSameMeaning(markdown)).resolves.toBe(markdown);
  });

  it.each([
    ['an address before an expression', 'see https://e.com/{alert(1)} ok'],
    ['an address around an expression', 'https://e.com/{a}/b_c'],
    ['an address without a scheme', '(www.e.com/{x})'],
    ['a bold address', '**https://e.com/{x}**'],
    ['a code block in a footnote', '[^1]:```{x}'],
    [
      'lines of code in a footnote',
      '[^1]: ```html\n    <script>{x}</script>\n\n    a_b*\n    ```\n\nb',
    ],
    ['text after code in a footnote', 'a[^1]\n\n[^1]: ~~~\n    {x}\n    ~~~\n    c {d}'],
    ['an unclosed code block in a footnote', '[^1]: ```\n    {x}\n\nb {c}'],
  ])('is written as before in MDX: %s', async (_label, markdown) => {
    await expect(convert(markdown, undefined, 'mdx')).resolves.toBe(markdown);
  });
});

describe('A code block right after the label of a footnote', () => {
  const tag = '<img src=x onerror=alert(1)>';

  it.each([
    ['with backticks', '[^1]: ```js\n    x\n    ```\n\nb'],
    ['with tildes, before other blocks', '[^1]: ~~~\n    x\n    ~~~\n\nb\n\n# c\n\n- d'],
    [
      'with Markdown and blank lines',
      '[^1]: ~~~\n    *a b_c\n\n    - d\n\n\n    # e\n    ~~~\n\nb',
    ],
    ['with HTML', `a[^1]\n\n[^1]: \`\`\`html\n    ${tag}\n    \`\`\`\n\nb`],
    ['indented with tabs', '[^1]: ```\n\tx\n\t```\n\nb'],
    ['with a shorter fence in it', '[^1]: ````\n    ```\n    x\n    ```\n    ````\n\nb'],
    ['that isn’t closed', '[^1]: ```\n    x\n\nb\n\n```js\nc\n```\n\nd'],
    [
      'before more in the footnote',
      '[^1]: ```\n    x\n    ```\n\n    y\n\n    ```\n    z\n    ```\n\nb',
    ],
    ['before another footnote', '[^1]: ```\n    x\n    ```\n[^2]: ~~~\n    y\n    ~~~\n\nb'],
    ['in a list item', '- a\n\n  [^1]: ```\n      x\n      ```\n\nb'],
    ['in a blockquote', '> [^1]: ```\n>     x\n>     ```\n\nb'],
    ['after a list marker', '[^1]: - ```\n      x\n      ```\n\nb'],
    ['after list markers', '[^1]: 1. - ~~~ js\n         *x\n\n         y\n         ~~~\n\nb'],
    ['after a list marker, before another item', '[^1]: - ```\n      x\n      ```\n\n    - y\n\nb'],
    ['after a tab', '[^1]:\t~~~ a\tb\n\tx\n\t~~~\n\nb'],
    ['after a tab, without any code', '[^1]:\t~~~'],
  ])('is kept apart from what’s after it: %s', async (_label, markdown) => {
    await expect(expectSameMeaning(markdown)).resolves.toBe(markdown);
  });

  // Kramdown reads the definition, while GitHub Flavored Markdown doesn’t
  it.each([
    ['with tildes', 'a\n: ~~~\n  x\n  ~~~\n\nb _c_'],
    ['with backticks', `a\n: \`\`\`html\n  ${tag}\n  \`\`\`\n\nb`],
    ['after more spaces', 'a\n:   ~~~\n    *x\n\n    - y\n    ~~~\n\nb'],
    ['after a tab', 'a\n:\t~~~\n\tx\n\t~~~\n\nb'],
    ['in a list item', 'a\n: - ~~~\n    x\n    ~~~\n\nb'],
    ['before another definition', 'a\n: ~~~\n  x\n  ~~~\n: b\n\nc'],
  ])('is kept apart from what’s after it in a definition: %s', async (_label, markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each(['[^1]: - ```{x}\n      <b>{y}\n      ```\n\nb {c}', '[^1]: - ```\n      {x}\n\nb {c}'])(
    'is kept apart from what’s after it in MDX: %j',
    async (markdown) => {
      await expect(convert(markdown, undefined, 'mdx')).resolves.toBe(markdown);
    },
  );

  it('is found in linear time', () => {
    expectLinearTime(
      (size) => `[^1]: ${'- '.repeat(size)}a`,
      (markdown) => findFootnoteCodeBlocks([markdown]),
      1000,
    );
  });

  // Not every renderer reads a footnote
  it('escapes a tag typed in the code', async () => {
    const output = await convert('[^1]: ~~~\n    x\n    ~~~\n\nb', () => {
      const node = getRoot()
        .getAllTextNodes()
        .find((textNode) => textNode.getTextContent().includes('x'));

      node?.setTextContent(`${node.getTextContent()}${tag}`);
    });

    expect(output).toBe(`[^1]: ~~~\n    x${tag.replace('<', '&#60;')}\n    ~~~\n\nb`);
  });
});

describe('A long run of block markers', () => {
  it.each(['>', '> ', '# ', '1. ', '+ ', '> # - '])('is a single node: %j', async (marker) => {
    const markdown = marker.repeat(200).trimEnd();
    let count = 0;

    const output = await convert(markdown, () => {
      count = getRoot().getAllTextNodes().length;
    });

    expect(output.trimEnd()).toBe(markdown);
    expect(count).toBeLessThan(4);
  });
});

describe('A hard line break in a link text', () => {
  it('doesn’t show the backslash', async () => {
    await expect(markdownToHtml('[a\\\nb](c)')).resolves.toBe('<p><a href="c">a<br>b</a></p>');
  });
});

describe('Text typed in a heading', () => {
  it.each([
    ['Issue #', '# Issue \\#'],
    ['#', '# \\#'],
    ['C#', '# C#'],
    ['# a', '# # a'],
  ])('keeps the hashes: %s', async (text, expected) => {
    const output = await convert('# x', () => {
      const heading = getRoot().getFirstChild();

      if (isHeadingNode(heading)) {
        heading.clear().append(createTextNode(text));
      }
    });

    expect(output).toBe(expected);
  });
});

describe('The new processing', () => {
  it.each([
    ['escaped pipes', (/** @type {number} */ size) => `> a\n> -|\n${'> \\|\n'.repeat(size)}`],
    ['spaces in a heading', (/** @type {number} */ size) => `# ${' '.repeat(size)}a`],
    ['hashes', (/** @type {number} */ size) => `# a ${'# '.repeat(size)}`],
    ['escaped images', (/** @type {number} */ size) => '\\![a'.repeat(size)],
  ])('marks %s in linear time', (_label, create) => {
    expectLinearTime(create, addImportPlaceholders, 1000);
  });

  it('reads links with hard line breaks in linear time', () => {
    expectLinearTime((size) => '[a\\\nb](c)'.repeat(size), joinMultilineLinks, 500);
  });

  it.each([
    ['* ', 'http://a.com/* '],
    ['', 'http://a.com/* '],
    ['', 'a * b http://a.com/* '],
  ])('reads web addresses after %j in linear time', (start, address) => {
    expectLinearTime(
      (size) => `${start}${address.repeat(size)}`,
      (text) => [
        ...text.matchAll(new RegExp(/** @type {RegExp} */ (UNREAD_MARKERS.importRegExp), 'gu')),
      ],
      500,
    );
  });
});
