// @vitest-environment happy-dom

import { $getRoot as getRoot } from 'lexical';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { afterEach, describe, expect, it } from 'vitest';

import { listNewActiveContent } from '#lib/test-utils/active-content.js';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { encodeSyntax } from './markdown/custom-syntax/mask.js';
import { RAW_ADDRESS, RAW_NOTE_FENCE } from './transformers/raw-syntax.js';
import { exportMarkdown } from './update.js';

/**
 * What’s inert in untrusted content has to stay so when it’s saved, and so does what’s left of it
 * once it’s edited.
 */

const TAG = '<img src=x onerror=alert(1)>';

disableCodeHighlighter();
afterEach(disposeEditors);

/**
 * Import the given Markdown, change the last text, or the first one, and export it.
 * @param {string} markdown Markdown.
 * @param {(text: string) => string} [edit] Function to change the text.
 * @param {object} [options] Options.
 * @param {number} [options.index] Index of the text node, from the end if it’s negative.
 * @param {'markdown' | 'mdx'} [options.format] Format.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (markdown, edit, { index = -1, format = 'markdown' } = {}) => {
  const { editor, enabledTransformers } = createEditor({ format });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  if (edit) {
    editor.update(
      () => {
        const node = getRoot().getAllTextNodes().at(index);

        node?.setTextContent(edit(node.getTextContent()));
      },
      { discrete: true },
    );
  }

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Get what the given Markdown means to GitHub Flavored Markdown.
 * @param {string} markdown Markdown.
 * @returns {string} Syntax tree as JSON.
 */
const parse = (markdown) =>
  JSON.stringify(unified().use(remarkParse).use(remarkGfm).parse(markdown));

describe('A link on the line of an opening fence', () => {
  it.each([
    ': ~~~ [x](javascript:alert(1))',
    '# : ~~~ [x](javascript:alert(1))',
    '**b** : ~~~ [x](javascript:alert(1))',
    '[^1]: ~~~ [x](javascript:alert(1))',
    '[^1]: ``` ![x](JaVaScRiPt:alert(1))',
    'a\n: ~~~ [x](javascript:alert(1))\n  b\n  ~~~',
  ])('doesn’t run a script: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.not.toMatch(/\]\(javascript/i);
  });

  it('is escaped if it’s an autolink', async () => {
    await expect(convert(': ~~~ <javascript:alert(1)>')).resolves.toContain('\\<javascript:');
  });

  it('is left alone if it’s safe', async () => {
    await expect(convert(': ~~~ [x](https://a.com)')).resolves.toBe(': ~~~ [x](https://a.com)');
  });
});

describe('A fence within the code of a footnote', () => {
  it.each([
    '[^1]: ~~~\n    - ~~~\n    x',
    '[^1]: ~~~\n    - ~~~',
    '[^1]: ~~~\n    - ~~~\n    {alert(1)}\n    ~~~\n\nb {c}',
    '[^1]: ~~~\n    > ~~~\n    x\n    ~~~\n\nb',
    '[^1]: ~~~\n    1. ```\n    x\n    ~~~\n\n- b\n\n  ~~~\n  {c}\n  ~~~',
  ])('isn’t written twice in MDX: %j', async (markdown) => {
    await expect(convert(markdown, undefined, { format: 'mdx' })).resolves.toBe(markdown);
  });
});

describe('HTML typed below a list item after the label of a footnote', () => {
  // Kramdown takes the whitespace after the label for indentation, so it’s not code there
  it.each([
    `[^1]: - a\n\n${' '.repeat(10)}x`,
    `[^1]:  - a\n\n${' '.repeat(11)}x`,
    `[^1]: 1. a\n\n${' '.repeat(11)}x`,
    `[^1]: - - a\n\n${' '.repeat(12)}x`,
    `[^1]: - a\n      - b\n\n${' '.repeat(12)}x`,
  ])('is escaped: %j', async (markdown) => {
    const output = await convert(markdown, (text) => `${text}${TAG}`);

    expect(output).toMatch(/x(?:\\<|&#60;)img/);
  });
});

describe('The code of a footnote', () => {
  it.each(['[^1 2]: ```', '[^1[]: ```'])(
    'is escaped once the label is not one: %j',
    async (label) => {
      const markdown = `[^1]: \`\`\`\n    ${TAG}\n    \`\`\`\n\nb`;
      const output = await convert(markdown, () => label, { index: 0 });

      expect(output).toContain('&#60;img');
      expect(parse(output)).not.toContain('"type":"html"');
    },
  );
});

describe('Hostile text', () => {
  it('is matched in linear time with a long run of tildes', () => {
    expectLinearTime(
      (size) => `: ${'~'.repeat(size)}\tx`,
      (text) => text.match(/** @type {RegExp} */ (RAW_NOTE_FENCE.importRegExp)),
      2000,
    );
  });

  it('isn’t looked back at unless there’s a web address', () => {
    const { source } = /** @type {RegExp} */ (RAW_ADDRESS.importRegExp);

    // The lookbehind is only tried once the start of an address is found
    expect(source.indexOf('(?=(?:https?:')).toBeGreaterThan(-1);
    expect(source.indexOf('(?=(?:https?:')).toBeLessThan(source.indexOf('(?<!(?:https?:'));
    expectLinearTime(
      (size) => `aaaaa://e.com/${encodeSyntax('{x}')} `.repeat(size),
      (text) => text.match(new RegExp(source, 'gu')),
      50,
    );
  });
});

describe('A fence in the middle of a line', () => {
  it('is escaped, however much formatting there is before it', async () => {
    const markdown = `a ${'**>** _>_ '.repeat(60)}\`\`\`\\${TAG}`;

    await expect(convert(markdown)).resolves.toContain(`\\\`\\\`\\\`\\${TAG}`);
    await expect(convert(markdown, (text) => text.replace(/^ ?`*\\?/, ''))).resolves.toMatch(
      /(?:\\<|&#60;)img[^<]*$/,
    );
  });
});

describe('A web address with expressions', () => {
  it('keeps them once it’s edited', async () => {
    const markdown = 'https://e.com/{a}/b{c}';

    await expect(convert(markdown, undefined, { format: 'mdx' })).resolves.toBe(markdown);
    await expect(
      convert(markdown, (text) => text.replace('e.com', 'f.com'), { index: 0, format: 'mdx' }),
    ).resolves.toBe('https://f.com/{a}/b{c}');
  });
});

describe('A tag in a code span over lines', () => {
  it.each([
    '`\nhttps://e.com/~<script>alert(1)//`\n\n</script>',
    '**`\nhttps://e.com/<script>alert(1)//`**\n\n</script>',
    '`\nhttps://e.com/*<script>alert(1)//`\n\n</script>',
  ])('isn’t made active by a web address: %j', async (markdown) => {
    await Promise.all(
      /** @type {('markdown' | 'mdx')[]} */ (['markdown', 'mdx'])
        // A closing tag alone is an error in MDX
        .map(async (format) => {
          const source = format === 'mdx' ? markdown.replace(/\n\n.*$/, '') : markdown;

          expect(parse(await convert(source, undefined, { format }))).not.toContain(
            '"value":"<script>',
          );
        }),
    );
  });
});

describe('An escaped tag in raw syntax', () => {
  it.each([`> \`\`\`\\${TAG}`, `> ~~~ \\${TAG}`, `- a\n  - \`\`\`\\${TAG}`])(
    'stays inert without the escape: %j',
    async (markdown) => {
      const output = await convert(markdown, (text) => text.replace(/^.*\\/, ''));

      expect(output).toMatch(/&#60;img|\\<img/);
      expect(parse(output)).not.toContain('"type":"html"');
    },
  );

  it('is left alone if it’s still escaped', async () => {
    const markdown = `> \`\`\`\\${TAG}`;

    await expect(convert(markdown)).resolves.toBe(markdown);
    await expect(convert(markdown, (text) => `${text} b`)).resolves.toBe(`${markdown} b`);
  });
});

describe('The code of a footnote that isn’t edited', () => {
  it.each([
    ['with an escaped bracket in the label', `[^a\\]b]: ~~~\n    ${TAG}\n    ~~~\n\nb`],
    ['with escapes in the label', `[^\\[a\\\\]: \`\`\`\n    ${TAG}\n    \`\`\`\n\nb`],
    ['on a line in a blockquote', `[^1]: > ~~~ ${TAG}`],
    ['in a blockquote', `[^1]: > ~~~\n    > ${TAG}\n    > ~~~\n\nb`],
    ['in a nested blockquote', `[^1]: > > \`\`\`\n    > > ${TAG}\n    > > \`\`\`\n\nb`],
    ['in a blockquote in a list item', `[^1]: - > ~~~\n      > ${TAG}\n      > ~~~\n\nb`],
    ['in a list item in a blockquote', `[^1]: > - ~~~\n    >   ${TAG}\n    >   ~~~\n\nb`],
    ['above a rule', `[^1]: ~~~ ${TAG}\n\n***\n\nb`],
  ])('stays inert: %s', async (_label, markdown) => {
    const output = await convert(markdown);

    expect(parse(markdown)).not.toContain('"type":"html"');
    expect(output).toBe(markdown);
  });

  it.each(['  ---', '---', '==='])('isn’t made a heading by %j below it', async (underline) => {
    const markdown = `[^1]: ~~~ ${TAG}\n${underline}\n\nb`;
    const output = await convert(markdown);

    expect(parse(markdown)).not.toContain('"type":"html"');
    expect(parse(output)).not.toContain('"type":"html"');
    expect(output).not.toMatch(/^#/);
  });

  it.each([
    '[^a\\]b]: ~~~\n    {x}\n    ~~~\n\nb {c}',
    '[^1]: > ~~~\n    > {x}\n    > ~~~\n\nb {c}',
    '[^1]: > ~~~\n    > {x}\n\nb {c}',
    '[^1]: - > ```\n      > {x}\n      > ```\n\nb {c}',
  ])('is kept in MDX: %j', async (markdown) => {
    await expect(convert(markdown, undefined, { format: 'mdx' })).resolves.toBe(markdown);
  });

  it('is escaped once the footnote is gone', async () => {
    const output = await convert(`[^1]: > ~~~\n    > ${TAG}\n    > ~~~\n\nb`, () => 'a', {
      index: 0,
    });

    expect(parse(output)).not.toContain('"type":"html"');
  });

  it('still lets other text be a heading', async () => {
    await expect(convert('[^1]: a\n\nb\n---')).resolves.toBe('[^1]: a\n\n## b');
  });
});

describe('A footnote', () => {
  it.each(['[^a\u00A0b]: a\n\n    x', '[^注\u3000釈]: a\n\n    x', '[^a\u00A0b]: - a\n\n      x'])(
    'has text escaped if its label has other whitespace: %j',
    async (markdown) => {
      const output = await convert(markdown, (text) => `${text}${TAG} [y](javascript:alert(1))`);

      expect(parse(output)).not.toMatch(/"type":"(?:html|link)"/);
    },
  );

  it.each([
    '[^1]: -\t~~~\n      ```\n    ~~~\n\n    <b>',
    '[^1]: -\t~~~\n      ~~~\n      x',
    '[^1]:\t\t~~~\n    <b>',
    '[^1]:\t    ~~~\n    <b>\n    ~~~\n\nb',
    '[^1]:     ~~~\n    a\n    ~~~\n\n~~~\n<b>\n~~~',
    '[^1]: a\n    ---\n        ~~~\n\n~~~\n<b>\n~~~',
  ])('has code that stays inert whatever the whitespace: %j', async (markdown) => {
    expect(parse(markdown)).not.toContain('"type":"html"');
    expect(parse(await convert(markdown))).not.toContain('"type":"html"');
    expect(parse(await convert(markdown, (text) => `${text}${TAG}`))).not.toContain(
      '"type":"html"',
    );
  });

  it.each([
    ['in the code of a list item', '- ~~~\n  [^1]: ~~~\n  ~~~'],
    ['before an expression', '1. ~~~\n   [^1]: ~~~\n   ~~~\n   {x}'],
    [
      'in code with a footnote',
      '- a\n\n  ```md\n  Text[^1]\n\n  [^1]: ```js\n      const a = {b};\n      ```\n  ```\n\nb',
    ],
    ['in code', '~~~\n[^1]: ```\n    {x}\n~~~\n\nb {c}'],
    [
      'in a list item before a list',
      '- a\n\n  [^1]: ~~~\n      {y}\n      ~~~\n\n    - c\n    - e\n\nd',
    ],
  ])('is left alone in MDX: %s', async (_label, markdown) => {
    await expect(convert(markdown, undefined, { format: 'mdx' })).resolves.toBe(markdown);
  });
});

describe('Code in a deeply nested blockquote', () => {
  it.each([
    `${'> >    '.repeat(34)}~~~ ${TAG}`,
    ['~~~', TAG, '~~~'].map((line) => `${'> '.repeat(120)}${line}`).join('\n'),
  ])('stays code', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('stays code with tabs', async () => {
    const markdown = `${'>\t'.repeat(52)}~~~ ${TAG}`;

    expect(parse(await convert(markdown))).not.toContain('"type":"html"');
  });
});

describe('A web address with markers after an expression', () => {
  it.each(['/__init__.py', '_c', '/a*b', '/~a', '/b_c', '{b}_a', ''])(
    'is left alone: %s',
    async (end) => {
      const markdown = `https://e.com/{a}${end}`;

      await expect(convert(markdown, undefined, { format: 'mdx' })).resolves.toBe(markdown);
    },
  );
});

describe('Syntax in a code span over lines', () => {
  it.each([
    `\`\n{: title="${TAG}"}\``,
    `> \`\n> {: title="${TAG}"}\``,
    '`\n*[HTML]: <script>alert(1)</script>`',
    '`\n[^1](javascript:alert&#40;1&#41;)`',
    '`\n[^1](JaVaScRiPt:alert "x")`',
    '`\n[^1](data:text/html,x)`',
  ])('stays inert: %j', async (markdown) => {
    expect(parse(await convert(markdown))).not.toMatch(/"type":"(?:html|link)"/);
  });

  it('doesn’t affect other HTML in the paragraph', async () => {
    await expect(convert(`\`\n*[HTML]: <script>\` a <kbd>b</kbd>`)).resolves.toContain(
      'a <kbd>b</kbd>',
    );
  });
});

describe('A tag in an info string', () => {
  it.each([
    ['a shorter fence', '~~~', '~~'],
    ['no fence', '~~~ ', ''],
    ['no label', '[^1]', '[^1 2]'],
    ['a definition', '[^1]', ''],
  ])('is escaped with %s', async (_label, search, replacement) => {
    const output = await convert(
      `[^1]: ~~~ ${TAG}\n    x\n    ~~~\n\nb`,
      (text) => text.replace(search, replacement),
      { index: 0 },
    );

    expect(output).toContain('&#60;img');
    expect(parse(output)).not.toContain('"type":"html"');
  });

  it('is left alone if there’s still a fence', async () => {
    await expect(convert(`[^1]: ~~~ ${TAG}`, (text) => text.replace('[^1]', '[^2]'))).resolves.toBe(
      `[^2]: ~~~ ${TAG}`,
    );
  });
});

describe('Inert content', () => {
  /** @type {[label: string, markdown: string, edit?: (text: string) => string][]} */
  const cases = [
    ['a code span that ends on an indented line', `x \`\`\`\n${TAG}\n    \`\`\``],
    ['a code span in a list item', `- x \`\`\`\n  ${TAG}\n      \`\`\``],
    ['HTML after an indented list item', `   - a\n\n     ---\n     <p>\n    ${TAG}`],
    ['code after an indented list item', `   1. a\n\n    b\n[^1]: a\n\n     ${TAG}`],
    ['code in a footnote after an indented list item', `   - a\n[^1]: a\n\n        ${TAG}`],
    ['code after a comment in a blockquote', `[^1]: a\n> a\n<!-- a -->\nb\n>     ${TAG}`],
    ['a former fence in a blockquote', `> ~~~ ${TAG}`, (text) => text.replace('~~~', '')],
    ['a former backtick fence', `> \`\`\`js ${TAG}`, (text) => text.replace('```', '``')],
    ['a former label', `[^1]: ~~~\n    ${TAG}\n    ~~~`, (text) => text.replace('[^1]', '')],
    ['a former label of a quote', `[^1]: > ~~~\n    > ${TAG}`, (text) => text.replace('[^1]', '')],
  ];

  it.each(cases)('never runs once it’s saved: %s', async (_label, markdown, edit) => {
    const output = await convert(markdown, edit, { index: 0 });

    expect(listNewActiveContent(markdown, output)).toEqual([]);
  });

  it('never runs without the fence in a list item', async () => {
    const markdown = `- a\n  - ~~~ ${TAG}`;
    const output = await convert(markdown, (text) => text.replace('~~~', ''));

    expect(output).toBe('- a\n    -  &#60;img src=x onerror=alert(1)>');
  });
});

describe('An indented list', () => {
  it.each([
    '   - a\n\n    b',
    `   - a\n\n    ${TAG}\n\nb`,
    `   1. a\n\n    b\n[^1]: a\n\n     ${TAG}`,
    '   - a\n   - b\n\n    c',
    '   - a\n[^1]: b\n\n        c',
    '   - a\n\n     b\n\n   - c\n\n    d',
    '  1. a\n      - b\n\n    c',
  ])('keeps the indentation if a block below has less: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each([
    ['   - a\n\nb', '- a\n\nb'],
    ['   - a\n   - b', '- a\n- b'],
  ])('loses it otherwise: %j', async (markdown, output) => {
    await expect(convert(markdown)).resolves.toBe(output);
  });
});

it('keeps an HTML block out of the blockquote above', async () => {
  await expect(convert('> a\n<!-- b -->\nc')).resolves.toBe('> a\n\n<!-- b -->\nc');
  await expect(convert('> a\n<div>\nb\n</div>')).resolves.toBe('> a\n\n<div>\nb\n</div>');
  await expect(convert('<div>\n> a\n<!-- b -->')).resolves.toBe('<div>\n> a\n<!-- b -->');
  await expect(convert('> a\nb <b>c</b>')).resolves.toBe('> a\n> b <b>c</b>');
});
