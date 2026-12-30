// @vitest-environment happy-dom

/* eslint-disable no-template-curly-in-string */

import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $isTextNode as isTextNode,
} from 'lexical';
import {
  $createListItemNode as createListItemNode,
  $createListNode as createListNode,
} from '@lexical/list';
import {
  $createHeadingNode as createHeadingNode,
  $createQuoteNode as createQuoteNode,
} from '@lexical/rich-text';
import { $toggleLink as toggleLink } from '@lexical/link';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { createComponent } from '#lib/test-utils/editor-component.js';
import { getCode, isValidMdx } from '#lib/test-utils/random-mdx.js';
import { convertMarkdownToLexical } from '#lib/components/text-editor/conversion/import.js';
import { pasteMarkdown } from '#lib/components/text-editor/conversion/paste.js';
import { exportMarkdown } from '#lib/components/text-editor/conversion/update.js';
import {
  $createSyntaxNode as createSyntaxNode,
  $isSyntaxNode as isSyntaxNode,
  SyntaxNode,
} from '#lib/components/text-editor/conversion/transformers/syntax-node.js';

/**
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

/**
 * Import the given MDX to a new editor, and export the content.
 * @param {string} markdown MDX.
 * @param {Partial<TextEditorConfig>} [config] Editor configuration.
 * @returns {Promise<string | undefined>} MDX.
 */
const roundTrip = async (markdown, config = {}) => {
  const { editor, enabledTransformers } = createEditor({ format: 'mdx', ...config });

  return convertMarkdownToLexical(editor, markdown, enabledTransformers);
};

/**
 * Create an editor with the given MDX.
 * @param {string} markdown MDX.
 * @returns {Promise<{
 * editor: import('lexical').LexicalEditor,
 * update: (callback: () => void) => void,
 * getMarkdown: () => string,
 * enabledTransformers: import('@lexical/markdown').Transformer[],
 * }>} Editor, along with functions to update it and to export the content.
 */
const openEditor = async (markdown) => {
  const { editor, enabledTransformers } = createEditor({ format: 'mdx' });

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  return {
    editor,
    enabledTransformers,
    /**
     * Update the editor right away.
     * @param {() => void} callback Function to change the content.
     */
    update: (callback) => {
      editor.update(callback, { discrete: true });
    },
    /**
     * Export the content.
     * @returns {string} MDX.
     */
    getMarkdown: () => editor.read(() => exportMarkdown(enabledTransformers)),
  };
};

afterEach(() => {
  disposeEditors();
});

describe('MDX round trip', () => {
  it.each([
    ['a namespace import', "import * as _Foo_ from '../a_b/c*d.js'\nimport Bar from '../*bar*'"],
    ['an import over lines', "import {\n  Foo,\n  Bar,\n} from '@site/src/components'"],
    ['an import before a heading', "import A from './a'\n\n# Hello"],
    [
      'an export with a blank line',
      'export const f = () => {\n  const a = 1 * 2 * 3;\n\n  return a;\n}',
    ],
    ['an exported component', "export const Hi = ({ name }) => <b>Don't {name * 2 * 3}</b>"],
    ['a self-closing tag', '<Icon name="mdi:close" />'],
    ['an inline tag', 'Click <Icon name={a_b * c * d} /> to _close_ **it**.'],
    ['a tag with a member name', '<Tabs.Item value="a">Hi</Tabs.Item>'],
    ['expression attributes', '<Counter start={my_var_x} b={a * b * c} on />'],
    ['an array over lines', "<Group items={[\n    { src: 'a.png' },\n    { src: 'b.png' },\n]} />"],
    ['a template literal', '<Code code={`const a_b = ${1 * 2 * 3};\n\n# no`} />'],
    ['a spread attribute', '<Foo {...props} />'],
    ['a fragment', '<>\n  Hello\n</>'],
    [
      'Markdown in a tag',
      '<Callout type="warning">\n\nSome **bold** text.\n\n- a\n- b\n\n</Callout>',
    ],
    ['text right in a tag', '<Callout>\n  Some **bold** and _it_ text\n</Callout>'],
    [
      'attributes over lines',
      '<Card\n  title="Hello"\n  data={{ a: 1, b: [1, 2] }}\n>\n  Body\n</Card>',
    ],
    [
      'a deeply indented tag',
      '<Tabs>\n  <Tab label="A">\n\n    Content **A**\n\n  </Tab>\n</Tabs>',
    ],
    ['expressions', '{props.a_b_c} and {a * b * c} and {list[0]}'],
    ['an expression with JSX', "{items.map((x) => (\n  <li key={x.id}>Don't {x.name}</li>\n))}"],
    ['a comment', '{/* A comment with *stars* and _underscores_ */}'],
    [
      'syntax indented with tabs',
      '<A\n\tb={{\n\t\tc: 1 * 2 * 3,\n\t}}\n/>\n\n{a.map((b) => (\n\t<c>{b}</c>\n))}',
    ],
    [
      'code with tabs in a list item',
      '1. A\n\n    ```js\n    if (a) {\n    \tb(`<c>`);\n    }\n    ```',
    ],
    [
      'a tag indented with tabs in a list item',
      '1. A\n\n\t<B>\n\t```js\n\tc\n\t```\n\t</B>\n\n2. D',
    ],
    ['a comment over lines', '{/*\n  Multi\n  line\n*/}'],
    ['an arrow function', "<Button onClick={() => alert('hi')}>Go</Button>"],
    ['escaped syntax', 'Use \\{braces\\} and \\<b> and \\<3 here.'],
    ['a heading ID', '## Heading {#custom-id}'],
    ['an HTML comment', 'Text\n\n<!-- *more* -->\n\nText'],
    ['a list', '- Item <Badge color={c_o_l} />\n- {a * b * c}'],
    ['a table', '| A | B |\n| --- | --- |\n| <Icon name="x" /> | {a_b * c \\|\\| d} |'],
    ['a line break escape in a table', "| {a.split('\\\\n')} | b<br />c |\n| --- | --- |"],
    ['code', 'Use `<Foo {...a} />` here.\n\n```jsx\n<Foo {...a} b={\n  1\n} />\n```'],
    ['formatted syntax', '**<Icon /> bold** and _{a * b}_ and _a_<b>x</b>'],
    ['a link with braces in the URL', '[a](/x{y) and [b](/{id}) and [c](</a {b> "T {t}")'],
    ['a linked tag', '[<Icon name="*a*" /> text](/a)'],
    ['a comparison', 'a < b and c > d'],
    ['an admonition', ':::note\n\nSome **content**\n\n:::'],
    [
      'code within a tag in a list item',
      '1. A\n\n    <Tab>\n    ```js\n    const a = 1;\n\n    a * b;\n    ```\n    </Tab>\n\n2. B',
    ],
    ['a list within a tag in a list item', '- A\n\n  <Tree>\n  - *b*\n    - c\n  </Tree>\n\n- D'],
    ['syntax over lines in a list item', '- <Foo\n    a="b"\n  />\n- b'],
    ['code that looks like a list', '```yaml\na:\n  - b: 1\n    c: 2\n  d: 3\n\n  > e\n```'],
    ['code in a list item', '1. ```js\n   a < {b}\n   - c\n   ```\n2. B'],
    ['a tag around a list', '<Steps>\n\n1. A <b>c</b>\n2. B\n\n</Steps>'],
    ['syntax in a blockquote', '> <Note>\n> Some **text** {a * b}\n> </Note>'],
  ])('keeps %s', async (_label, markdown) => {
    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('escapes asterisks between formatted tags', async () => {
    await expect(roundTrip('- **<i>[a](/b)</i>****<i>[c](/d)</i>**')).resolves.toBe(
      '- <i>**[a](/b)**</i>**\\*\\*\\*\\***<i>**[c](/d)**</i>',
    );
  });

  it('keeps the spaces before code in a blockquote after an indented list', async () => {
    await expect(roundTrip('  - a\n  > ~~~\n  > b\n  > ~~~')).resolves.toBe(
      '- a\n > ~~~\n  > b\n  > ~~~',
    );
  });

  it.each([
    ['an indented line', '  | <A b="c\\|d" /> | e |\n  | --- | --- |'],
    ['a line with a single pipe', '| <A b="c\\|d" />'],
  ])('keeps an escaped pipe in %s, which isn’t imported as a table', async (_label, markdown) => {
    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('does not add escapes to a link title with an expression', async () => {
    const markdown = '[t](u "{\'a\\\\b\'} and {\'\\"c\\"\'}")';

    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it('keeps the braces in a link reference definition', async () => {
    await expect(roundTrip('[a][b]\n\n[b]: /x{y "t"')).resolves.toBe('[a][b]\n\n[b]: /x{y "t"');
  });

  it.each([
    ['a closing tag', '<A>\n\na\n\n</A>\n---\n\nb', '<A>\n\na\n\n</A>\n\n***\n\nb'],
    ['a comment', '{/* a */}\n---', '{/* a */}\n\n***'],
    ['several tags over lines', '<A\n/> <B/>\n---', '<A\n/> <B/>\n\n***'],
    ['a heading after a tag', '<A/>\nb\n---', '<A/>\n\n## b'],
    ['a tag after text', '<A>\na\n</A>\n---', '<A>\na\n</A>\n\n***'],
    ['a heading with syntax', 'a {b}\n---', '## a {b}'],
  ])(
    'tells a thematic break from a heading underline with %s',
    async (_label, markdown, result) => {
      await expect(roundTrip(markdown)).resolves.toBe(result);
    },
  );

  it('keeps the lines of syntax in a blockquote', async () => {
    const markdown = [
      '> <A',
      '>   b={c',
      '>   .d}',
      '> >e</A> {`f',
      '> g`} <H',
      '>   i="j"',
      '> />',
      '',
      '> > <K',
      '> >   l',
      '> > />',
      '',
      '> ```js',
      '> const m = { n: 1 };',
      '>',
      '> <O',
      '> ```',
      '>',
      '> {p}',
    ].join('\n');

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('keeps a code block after text in a nested list item', async () => {
    await expect(roundTrip('- a\n  - b:\n    ```\n    c\n      d\n    ```\n- e')).resolves.toBe(
      '- a\n    - b:\n      ```\n      c\n        d\n      ```\n- e',
    );
  });

  it('indents the lines of syntax in a nested list item', async () => {
    await expect(
      roundTrip('- a\n  - <Foo\n      a="b"\n    /> {`c\n    d`}\n  - ```\n    e\n    ```'),
    ).resolves.toBe(
      '- a\n    - <Foo\n        a="b"\n      /> {`c\n      d`}\n    - ```\n      e\n      ```',
    );
    await expect(roundTrip('1. a\n   1. <B>\n      - c\n\n      </B>')).resolves.toBe(
      '1. a\n    1. <B>\n       - c\n\n       </B>',
    );
  });

  it('keeps a component with an underlined heading in a list item', async () => {
    const markdown = '- a\n\n  <B>\n\n  c\n  ===\n  </B>';

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('tells a tag after a blockquote from its content', async () => {
    await expect(roundTrip('<A>\n> b\n</A>')).resolves.toBe('<A>\n\n> b\n\n</A>');
    await expect(roundTrip('<A>\n> b\nc\n</A>')).resolves.toBe('<A>\n\n> b\n> c\n\n</A>');
  });

  it('keeps a tag out of an indented list before it', async () => {
    await expect(
      roundTrip('<A>\n  <B>\n  - c\n  - d\n  </B>\n  <B>\n  - e\n\n  f\n  </B>\n</A>'),
    ).resolves.toBe('<A>\n  <B>\n\n- c\n- d\n</B>\n  <B>\n- e\n\nf\n  </B>\n</A>');
  });

  it('keeps an indented blockquote after an indented list as it is', async () => {
    await expect(roundTrip('<A>\n  - b\n\n  > c\n  > {d}\n</A>')).resolves.toBe(
      '<A>\n\n- b\n\n > c\n  > {d}\n</A>',
    );
  });

  it('joins the lines of syntax in a heading', async () => {
    await expect(roundTrip('a <B\n  c="d"\n/>\n===')).resolves.toBe('# a <B c="d" />');
    // There is no way to write this in a heading
    await expect(roundTrip('{`a\nb`} c\n===')).resolves.toBe('{`a\nb`}\n\n#  c');
  });

  it.each([
    ['an unclosed expression', 'a {b'],
    ['an unclosed tag', 'a <Foo b="c"'],
    ['an unclosed comment', 'a <!-- b'],
    ['an invalid attribute', '<Foo , />'],
    ['an unclosed statement', 'import { a'],
    ['a tag over the end of a blockquote', '> <a\nb>'],
  ])('rejects %s', async (_label, markdown) => {
    await expect(roundTrip(markdown)).rejects.toThrow('Unsupported MDX syntax');
  });

  it('reads the same syntax as text or HTML in Markdown', async () => {
    await expect(roundTrip('a {b} <3', { format: 'markdown' })).resolves.toBe('a {b} <3');
  });
});

describe('MDX editing', () => {
  it('escapes typed text that looks like syntax', async () => {
    const { update, getMarkdown } = await openEditor('a');

    update(() => {
      getRoot().selectEnd().insertText(' < b <= {c} <3 <d> \\{');
    });

    expect(getMarkdown()).toBe('a < b \\<= \\{c\\} \\<3 \\<d> \\\\\\{');
    await expect(roundTrip(getMarkdown())).resolves.toBe(getMarkdown());
  });

  it('escapes text that starts like a statement', async () => {
    const { update, getMarkdown } = await openEditor('a\n\nb\nc\n\n- d\n\n<E/>\nf');

    update(() => {
      const [a, , c, d, , f] = getRoot().getAllTextNodes();

      [a, c, d, f].forEach((node) => node.setTextContent('export your data'));
    });

    expect(getMarkdown()).toBe(
      [
        '&#101;xport your data',
        'b\nexport your data',
        '- export your data',
        '<E/>\n&#101;xport your data',
      ].join('\n\n'),
    );
    await expect(roundTrip(getMarkdown())).resolves.toBe(getMarkdown());
    await expect(roundTrip('import duties aren’t "low')).resolves.toBe(
      '&#105;mport duties aren’t "low',
    );
  });

  it('keeps typing after a statement on a single line', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'mdx', multiline: false });

    await convertMarkdownToLexical(editor, 'import A from "a"', enabledTransformers);
    editor.update(() => getRoot().selectEnd().insertText(' b'), { discrete: true });

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe('import A from "a" b');
  });

  it('reads a statement after a byte order mark', async () => {
    const statement = "import a from 'b'";

    await expect(roundTrip(`\uFEFF${statement}\n\nc`)).resolves.toBe(`\uFEFF${statement}\n\nc`);

    const { update, getMarkdown } = await openEditor('a');

    // The mark can be pasted
    update(() => {
      getRoot().getAllTextNodes()[0].setTextContent(`\uFEFF${statement}`);
    });
    expect(getMarkdown()).toBe("\uFEFF&#105;mport a from 'b'");
  });

  it('escapes a line of a list item that starts like a statement', async () => {
    const { update, getMarkdown } = await openEditor('- a\n  b');

    update(() => {
      getRoot().getAllTextNodes()[1].setTextContent('export c');
    });
    expect(getMarkdown()).toBe('- a\n&#101;xport c');
  });

  it('escapes a `<` before the end of a table cell in a blockquote', async () => {
    const { update, getMarkdown } = await openEditor('> | a | b |\n> | --- | --- |\n> | {c} | d |');

    update(() => {
      getRoot()
        .getAllTextNodes()
        .find((node) => node.getTextContent() === '{c}')
        ?.insertAfter(createTextNode('<'));
    });
    expect(getMarkdown()).toBe('> | a | b |\n> | --- | --- |\n> | {c}\\< | d |');
  });

  it('indents the lines of syntax in a list item that starts with spaces', async () => {
    const { update, getMarkdown } = await openEditor('- a\n\n  ```\n  b\n  ```');

    update(() => {
      const paragraph = /** @type {any} */ (getRoot().getLastChild());
      const list = createListNode('number');

      paragraph.replace(list);
      list.append(createListItemNode().append(...paragraph.getChildren()));
    });
    expect(getMarkdown()).toBe('- a\n\n1.   ```\n     b\n     ```');
  });

  it.each([
    ['a list item', '- a\n\n  {b}', '  '],
    ['a numbered list item', '1. a\n\n   {b}', '   '],
    ['a list item with several paragraphs', '- a\n\n  b\n\n  {b}', '  '],
    ['the outer item of a nested list', '- a\n    - b\n\n    {b}', '  '],
    ['the inner item of a nested list', '- a\n    - b\n\n      {b}', '      '],
    ['no list item, after a list', '- a\n\nb', ''],
    ['no list item, without a list', 'a\n\n  b', ''],
  ])('fits a tag merged into a paragraph of %s', async (_label, markdown, indent) => {
    const { update, getMarkdown } = await openEditor(`${markdown}\n\n<A\n  c="d"\n/>`);

    update(() => {
      const next = /** @type {any} */ (getRoot().getLastChild());

      next.getPreviousSibling().append(...next.getChildren());
      next.remove();
    });

    const output = getMarkdown();

    expect(output).toBe(`${markdown}<A\n${indent}  c="d"\n${indent}/>`);
    expect(isValidMdx(output)).toBe(true);
    await expect(roundTrip(output)).resolves.toBe(output);
  });

  it('drops the format of a tag formatted apart from its counterpart', async () => {
    await expect(roundTrip('**<A>[b](/c)</A>**')).resolves.toBe('<A>**[b](/c)**</A>');
    await expect(roundTrip('**<A>b\n{c} <d/></A>**')).resolves.toBe('<A>**b**\n**{c} <d/>**</A>');
    await expect(roundTrip('**<A>b _<C>d</C>_ <e/></A>** _<F>**g**</F>_')).resolves.toBe(
      '**<A>b _<C>d</C>_ <e/></A>** _<F>**g**</F>_',
    );
  });

  it('doesn’t apply the code format to syntax over lines', async () => {
    const { update, getMarkdown } = await openEditor('{a(\n  <b/>\n)}\n\n{c}');

    update(() => {
      getRoot()
        .getAllTextNodes()
        .forEach((node) => node.toggleFormat('code'));
    });
    expect(getMarkdown()).toBe('{a(\n  <b/>\n)}\n\n`{c}`');
  });

  it('drops the format of tags once the text between them is split or formatted apart', async () => {
    const source = '**<b>c</b>**\n\n**<b>c</b>**\n\n**<b>c</b>**\n\n**<b>c</b>**';
    const { update, getMarkdown } = await openEditor(source);

    expect(getMarkdown()).toBe(source);
    update(() => {
      const [first, second, third] = /** @type {any[]} */ (getRoot().getChildren());

      first.getChildAtIndex(1).selectEnd().insertLineBreak();
      second.getChildAtIndex(1).toggleFormat('bold');
      third.getChildAtIndex(1).insertAfter(createTextNode('d'));
    });
    expect(getMarkdown()).toBe('<b>**c**\n</b>\n\n<b>c</b>\n\n<b>**c**d</b>\n\n**<b>c</b>**');
  });

  it('drops the format of a tag once that of its counterpart is changed', async () => {
    const { update, getMarkdown } = await openEditor('**<b>c</b>**\n\n**<b><i>d</i></b>**');

    update(() => {
      const [first, second] = /** @type {any[]} */ (getRoot().getChildren());

      first.getLastChild().toggleFormat('bold');
      second.getLastChild().toggleFormat('strikethrough').toggleFormat('bold');
    });
    expect(getMarkdown()).toBe('<b>**c**</b>\n\n<b>**<i>d</i>**</b>');
  });

  it('joins the lines of an expression next to an inline component', async () => {
    const component = createComponent('icon', /<Icon \/>/);
    const markdown = '<Icon /> {a.map((b) => (\n  <C key={b} />\n))}';

    await expect(roundTrip(markdown)).resolves.toBe(markdown);
    await expect(roundTrip(markdown, { components: [component] })).resolves.toBe(
      '[[icon:]] {a.map((b) => ( <C key={b} /> ))}',
    );
  });

  it('splits a link at a tag whose counterpart is outside it', async () => {
    const { update, getMarkdown } = await openEditor('<b>c d</b>\n\n<b>c</b>\n\n<b>c</b> d');

    update(() => {
      const [first, second, third] = /** @type {any[]} */ (getRoot().getChildren());

      [
        [first, 0, 2],
        [second, 0, 3],
        [third, 1, 4],
      ].forEach(([paragraph, start, end]) => {
        paragraph.select(start, end);
        toggleLink('https://e.f');
      });
    });
    expect(getMarkdown()).toBe(
      [
        '<b>[c d](https://e.f)</b>',
        '[<b>c</b>](https://e.f)',
        '<b>[c](https://e.f)</b>[ d](https://e.f)',
      ].join('\n\n'),
    );
  });

  it('joins the lines of an expression in a link, and moves a code block out', async () => {
    const { update, getMarkdown } = await openEditor(
      '{a.map((b) => (\n  <C key={b} />\n))}\n\n- ```\n  d\n  ```\n\n> > {e(\n> >   f)}',
    );

    update(() => {
      getRoot()
        .getAllTextNodes()
        .filter((node) => isSyntaxNode(node))
        .forEach((node) => {
          node.select(0, node.getTextContentSize());
          toggleLink('https://g.h');
        });
    });
    expect(getMarkdown()).toBe(
      [
        '[{a.map((b) => ( <C key={b} /> ))}](https://g.h)',
        '- ```\n  d\n  ```',
        '> > [{e(\n> >   f)}](https://g.h)',
      ].join('\n\n'),
    );
  });

  it('doesn’t look for the marker of a Markdown shortcut in syntax', async () => {
    const { update, getMarkdown } = await openEditor('{/* a */}\n\n**{b}**');

    /**
     * Type the given text at the end of the first block, one character at a time.
     * @param {string} text Text.
     */
    const type = async (text) => {
      await [...text].reduce(async (previous, char) => {
        await previous;
        update(() => {
          /** @type {any} */ (getRoot().getFirstChild()).selectEnd().insertText(char);
        });
        // The shortcut runs in another update
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }, Promise.resolve());
    };

    update(() => {
      /** @type {any} */ (getRoot().getFirstChild()).selectEnd();
    });
    await type('*c*');
    expect(getMarkdown()).toBe('{/* a */}_c_\n\n**{b}**');
  });

  it('joins the lines of an expression around template literals', async () => {
    const list = '{a.map((b) => (\n  <C key={`c-${b}`} d="https://e.f" />\n))}';
    const { update, getMarkdown } = await openEditor(`${list}\n\n${list}`);

    update(() => {
      const [first, second] = getRoot().getAllTextNodes();

      first.insertBefore(createTextNode('g '));
      second.insertBefore(createTextNode(' ').toggleFormat('code'));
    });

    const joinedList = '{a.map((b) => ( <C key={`c-${b}`} d="https://e.f" /> ))}';

    expect(getMarkdown()).toBe(`g ${joinedList}\n\n\` \`${joinedList}`);
  });

  it('moves syntax that can’t be put on a single line out of a heading', async () => {
    const source = '{a // b\n}\n\n{`c\nd`}\n\n<e // f\n>g</e>';
    const { update, getMarkdown } = await openEditor(source);

    update(() => {
      getRoot()
        .getChildren()
        .slice(0, 2)
        .forEach((node) => {
          /** @type {any} */ (node).append(createTextNode('h'));
          node.replace(createHeadingNode('h2'), true);
        });
    });
    expect(getMarkdown()).toBe('{a // b\n}\n\n## h\n\n{`c\nd`}\n\n## h\n\n<e // f\n>g</e>');
  });

  it('joins the lines of formatted syntax', async () => {
    const { update, getMarkdown } = await openEditor('{a(\n  <b/>\n)}\n\n- c\n\n  ```\n  d\n  ```');

    update(() => {
      getRoot()
        .getAllTextNodes()
        .forEach((node) => isSyntaxNode(node) && node.toggleFormat('bold'));
    });
    expect(getMarkdown()).toBe('**{a( <b/> )}**\n\n- c\n\n  ```\n  d\n  ```');
  });

  it('moves statements and code out of a block that can’t have them', async () => {
    const esm = "import A from 'a'";

    const { update, getMarkdown } = await openEditor(
      `${esm}\n\n${esm}\n\nb\n\n- c\n\n  \`\`\`\n  d\n  \`\`\``,
    );

    update(() => {
      const [first, second, , , last] = getRoot().getChildren();
      const list = createListNode('bullet');

      first.replace(list);
      list.append(createListItemNode().append(.../** @type {any} */ (first).getChildren()));
      second.replace(createQuoteNode(), true);
      last.replace(createHeadingNode('h2'), true);
    });

    expect(getMarkdown()).toBe(`${esm}\n\n${esm}\n\nb\n\n- c\n\n\`\`\`\nd\n\`\`\``);
  });

  it('puts a code block on lines of its own next to other syntax', async () => {
    const { update, getMarkdown } = await openEditor('- a\n\n  ```\n  b\n  ```\n\n<C/>');

    update(() => {
      const [, code, tag] = /** @type {any[]} */ (getRoot().getChildren());

      code.append(...tag.getChildren());
      tag.remove();
    });
    expect(getMarkdown()).toBe('- a\n\n  ```\n  b\n  ```\n  <C/>');
  });

  it('keeps syntax over lines valid when text is typed next to it', async () => {
    const list = '{a.map((b) => (\n  <C key={b} />\n))}';

    const { update, getMarkdown } = await openEditor(
      `${list}\n\n${list}\n\n{d\n  .e}\n\n- f\n\n  \`\`\`js\n  g\n  \`\`\``,
    );

    expect(getMarkdown()).toContain(list);
    update(() => {
      const nodes = getRoot().getAllTextNodes();
      const code = /** @type {import('lexical').TextNode} */ (nodes.at(-1));

      nodes[0].insertBefore(createTextNode('h '));
      nodes[1].insertAfter(createTextNode(' i'));
      nodes[2].insertAfter(createTextNode(' j'));
      code.insertBefore(createTextNode('k'));
      code.insertAfter(createTextNode('l'));
    });

    await expect(roundTrip('a <B\n  c="d"\n/>')).resolves.toBe('a <B\n  c="d"\n/>');

    const joinedList = '{a.map((b) => ( <C key={b} /> ))}';

    expect(getMarkdown()).toBe(
      [
        `h ${joinedList}`,
        `${joinedList} i`,
        '{d\n  .e} j',
        '- f',
        '  k\n  ```js\n  g\n  ```\n  l',
      ].join('\n\n'),
    );
  });

  it('leaves text that starts like a statement in a table alone', async () => {
    const table = '| export a | import b |\n| --- | --- |';

    await expect(roundTrip(table)).resolves.toBe(table);
  });

  it('joins the lines of expressions next to each other', async () => {
    const list = '{a.map((b) => (\n  <C key={b} />\n))}';
    const { update, getMarkdown } = await openEditor(`${list}\n\n${list}\n\n<D /> ${list}`);

    update(() => {
      const [first, second] = /** @type {any[]} */ (getRoot().getChildren());

      first.append(...second.getChildren());
      second.remove();
    });

    const joinedList = '{a.map((b) => ( <C key={b} /> ))}';

    expect(getMarkdown()).toBe(`${joinedList}${joinedList}\n\n<D /> ${list}`);
  });

  it('uses a character reference for a less-than sign after a web address', async () => {
    const { update, getMarkdown } = await openEditor('a');
    const text = '<a href="https://b.c">d</a> www.e.f<g https://h.i < https://j.k';

    update(() => {
      getRoot().selectEnd().insertRawText(text);
    });

    const markdown = 'a\\<a href="https://b.c">d&#60;/a> www.e.f&#60;g https://h.i < https://j.k';

    expect(getMarkdown()).toBe(markdown);
    expect(isValidMdx(markdown)).toBe(true);
    await expect(roundTrip(markdown)).resolves.toBe(markdown);
  });

  it('counts all the spaces before a code block in a list item', async () => {
    const { update, getMarkdown } = await openEditor('1. a\n\n    ```\n    {b\n    ```');

    update(() => {
      const paragraph = /** @type {any} */ (getRoot().getLastChild());
      const list = createListNode('number');

      list.append(createListItemNode().append(...paragraph.getChildren()));
      paragraph.replace(list);
    });
    expect(isValidMdx(getMarkdown())).toBe(true);
    expect(getCode(getMarkdown())).toEqual(['{b']);
  });

  it('escapes text that starts like a statement after an empty line', async () => {
    const { update, getMarkdown } = await openEditor('a\n\nb\n\nc');

    update(() => {
      const [first, second, third] = /** @type {any[]} */ (getRoot().getChildren());

      first.append(createLineBreakNode(), createLineBreakNode(), createTextNode('export d'));
      second.clear().append(createLineBreakNode(), createTextNode('import e'));
      third.append(createLineBreakNode(), createTextNode('export f'));
    });
    expect(getMarkdown()).toBe('a\n\n&#101;xport d\n\n\n&#105;mport e\n\nc\nexport f');
  });

  it('moves statements out of a blockquote that holds paragraphs', async () => {
    const { update, getMarkdown } = await openEditor("a\n\nimport A from 'a'");

    // Such a blockquote comes from pasted HTML
    update(() => {
      const paragraph = /** @type {any} */ (getRoot().getFirstChild());
      const quote = createQuoteNode();

      paragraph.insertBefore(quote);
      quote.append(paragraph);
    });
    update(() => {
      const [, statement] = getRoot().getAllTextNodes();

      statement.select(0, 0).deleteCharacter(true);
    });
    expect(getMarkdown()).toBe("import A from 'a'\n\n> a");
  });

  it('joins the lines of an expression next to formatted syntax', async () => {
    const { update, getMarkdown } = await openEditor('<A />{b.map((c) => (\n  <D key={c} />\n))}');

    update(() => {
      /** @type {any} */ (getRoot().getAllTextNodes()[0]).toggleFormat('code');
    });
    expect(getMarkdown()).toBe('`<A />`{b.map((c) => ( <D key={c} /> ))}');
  });

  it('moves statements and a code block out of a table cell', async () => {
    const { update, getMarkdown } = await openEditor('| a | b |\n| --- | --- |');

    update(() => {
      const [first, second] = getRoot().getAllTextNodes();

      first.insertBefore(createSyntaxNode("import A from 'a'"));
      second.replace(createSyntaxNode('```\n  c\n    d\n  ```'));
    });
    expect(getMarkdown()).toBe("import A from 'a'\n\n```\nc\n  d\n```\n\n| a |  |\n| --- | --- |");
  });

  it('keeps the code of a code block taken out of a list', async () => {
    const { update, getMarkdown } = await openEditor('1. ```\n   a\n\n     b\n   ```');

    update(() => {
      const [code] = getRoot().getAllTextNodes();

      getRoot()
        .clear()
        .append(createParagraphNode().append(code, createTextNode('c')));
    });
    expect(getMarkdown()).toBe('```\na\n\n  b\n```\nc');
  });

  it('doesn’t take a character typed after a tag for a blockquote marker', async () => {
    const { update, getMarkdown } = await openEditor('<A /> {b(\n  <c />\n)}');

    update(() => {
      getRoot().getAllTextNodes()[1].select(1, 1).insertText('> ');
    });
    expect(getMarkdown()).toBe('<A /> > {b( <c /> )}');
  });

  it('escapes text typed into other raw syntax', async () => {
    const { update, getMarkdown } = await openEditor('a &copy;');

    update(() => {
      getRoot().selectEnd().insertText('{b} <');
    });
    expect(getMarkdown()).toBe('a &copy;\\{b\\} \\<');
  });

  it('removes a piece of syntax as a whole, leaving the text around it', async () => {
    const { update, getMarkdown } = await openEditor('a <Foo /> b');

    update(() => {
      const node = getRoot().getAllTextNodes()[1];

      expect(node).toBeInstanceOf(SyntaxNode);
      node.select(0, node.getTextContentSize()).insertText('');
    });

    expect(getMarkdown()).toBe('a  b');
  });

  it('keeps a node through JSON', async () => {
    const { editor, getMarkdown } = await openEditor('a **<Foo b={c * d} />**');

    editor.setEditorState(editor.parseEditorState(JSON.stringify(editor.getEditorState())));
    expect(getMarkdown()).toBe('a **<Foo b={c * d} />**');
  });

  it('keeps statements in a paragraph of their own', async () => {
    const { update, getMarkdown } = await openEditor("import A from 'a'");

    update(() => {
      getRoot().selectStart().insertText('before');
    });
    update(() => {
      getRoot().getAllTextNodes()[1].selectNext(0, 0).insertText('after');
    });

    expect(getMarkdown()).toBe("before\n\nimport A from 'a'\n\nafter");
  });

  it('moves the lines next to statements to other paragraphs', async () => {
    await expect(roundTrip("# a\nimport A from 'a'")).resolves.toBe("# a\n\nimport A from 'a'");
    await expect(roundTrip("{a}\nimport A from 'a'\n\nb")).resolves.toBe(
      "{a}\n\nimport A from 'a'\n\nb",
    );
  });

  it('doesn’t format statements', async () => {
    const { update, getMarkdown } = await openEditor("import A from 'a'\n\n<B />");

    update(() => {
      getRoot()
        .getAllTextNodes()
        .forEach((node) => isTextNode(node) && node.setFormat('bold'));
    });

    expect(getMarkdown()).toBe("import A from 'a'\n\n**<B />**");
  });

  it('pastes MDX, or text if it can’t be read', async () => {
    const { editor, enabledTransformers, update, getMarkdown } = await openEditor('a ');

    update(() => {
      getRoot().selectEnd();
    });
    await pasteMarkdown(editor, '<Foo b={c * d} />', enabledTransformers);
    await Promise.resolve();
    expect(getMarkdown()).toBe('a <Foo b={c * d} />');

    await pasteMarkdown(editor, ' {b', enabledTransformers);
    await Promise.resolve();
    expect(getMarkdown()).toBe('a <Foo b={c * d} /> \\{b');
  });
});

describe('MDX components', () => {
  it('lets an inline component match the syntax', async () => {
    const components = [createComponent('icon', /<Icon name="(.*?)" \/>/)];

    await expect(
      roundTrip('{a} <Icon name="x" /> *b* <Icon name={y} /> <Icon name="z" />', { components }),
    ).resolves.toBe('{a} [[icon:x]] _b_ <Icon name={y} /> [[icon:z]]');
  });

  it('skips a match that ends within the syntax', async () => {
    const components = [createComponent('name', /name=(\w)/)];

    await expect(roundTrip('<A b={name=b} /> name=c', { components })).resolves.toBe(
      '<A b={name=b} /> [[name:c]]',
    );
    await expect(roundTrip('<A b={name=b} /> c', { components })).resolves.toBe(
      '<A b={name=b} /> c',
    );
  });

  it('lets a block component match the syntax', async () => {
    const components = [
      createComponent('note', /^<Note\s+type="(\w+)"\s*>\n([\s\S]*?)\n<\/Note>$/m, {
        inline: false,
      }),
    ];

    await expect(
      roundTrip('a {b\n}\n\n<Note\n  type="x"\n>\nc {d *\n e}\n</Note>\n\n<Note a={b * c} />', {
        components,
      }),
    ).resolves.toBe('a {b\n}\n\n[[note:x|c {d *\n e}]]\n\n<Note a={b * c} />');
  });

  it('skips a block match that ends within the syntax', async () => {
    const components = [createComponent('foo', /^<Foo$/m, { inline: false })];

    await expect(roundTrip('<Foo\n  a={b * c}\n/>', { components })).resolves.toBe(
      '<Foo\n  a={b * c}\n/>',
    );
  });

  describe('with Markdown content', () => {
    const components = [
      createComponent('callout', /^<Callout>\n\n(?<text>.*?)\n\n<\/Callout>$/ms, {
        inline: false,
        around: ['<Callout>\n\n', '\n\n</Callout>'],
      }),
    ];

    it.each([
      ['a code block in a blockquote', '> ```js\n> a\n> ```'],
      ['a code block in nested quotes', '> > ```\n> > a\n> > ```'],
      ['an expression over lines in a blockquote', '> {a\n>   + b}'],
      ['a tag over lines in a blockquote', '> <A\n>   b="c" />'],
      ['a tag over lines in nested quotes', '> > <A\n> >   b="c"\n> > />\n> > d'],
      ['a template literal in a blockquote', '> {`a\n> b`}'],
      ['a tag over lines in a list in a blockquote', '> - <A\n>     b="c" />\n> - d'],
      ['a tag over lines in a blockquote in a list', '- > <A\n  >   b="c" />\n- d'],
      ['a code block in a blockquote in a list', '- a\n\n  > ```\n  > b\n  > ```'],
      ['a tag and a code block in a list', '- <A\n    b="c"\n  />\n- ```\n  d\n  ```'],
      ['an expression with a pipe in a table', '| {a \\| b} |\n| --- |'],
      ['an attribute with a pipe in a table', '| <A b="c\\|d" /> | {"\\n"} |\n| --- | --- |'],
      ['an underlined heading with a tag over lines', 'a <A\n  b="c"\n/>\n---'],
      ['an underlined heading with lines', 'a  \n{b}\nc\n===\n\n# d\n\ne\n---'],
      ['a tilde code block with backticks', '~~~js `a`\nb\n---\n~~~'],
      ['formatting over lines', '**a\nb** `c\nd`'],
      ['blank lines in a blockquote', '> a\n>\n> {b}'],
      ['tabs', '> {a\n>\t+ b}\n\n`c\td`'],
    ])('gives the source of %s to a component', async (_label, text) => {
      const markdown = `<Callout>\n\n${text}\n\n</Callout>`;

      await expect(roundTrip(markdown, { components })).resolves.toBe(markdown);

      // Everything before and after the component is still mapped to the right lines
      await expect(
        roundTrip(`a {b\n}\nc\n---\n\n> {d\n> }\n\n${markdown}\n\n${markdown}\n\ne\n===\n\nf`, {
          components,
        }),
      ).resolves.toBe(`## a {b } c\n\n> {d\n> }\n\n${markdown}\n\n${markdown}\n\n# e\n\nf`);
    });

    it('skips a match that ends within an underlined heading', async () => {
      await expect(
        roundTrip('<B>\na </B>\n---', {
          components: [createComponent('b', /^<B>\na <\/B>$/m, { inline: false })],
        }),
      ).resolves.toBe('<B>\n\n## a </B>');
    });

    it('gives the right lines after raw HTML that ends with a code block', async () => {
      const callout = '<Callout>\n\n> {a\n> }\n\n</Callout>';

      await expect(
        roundTrip(`\`b\n<!-- c\`\n\`\`\`js\nd\n\`\`\`\ne\n${callout}\nf`, {
          components: [
            createComponent('callout', /^<Callout>\n\n(.*?)\n\n<\/Callout>$/ms, { inline: false }),
          ],
        }),
      ).resolves.toContain('e\n\n[[callout:> {a\n> }]]\n\nf');
    });

    it('gives the source to a component matched by its first and last lines', async () => {
      const component = createComponent('note', /(?!)/, {
        inline: false,
        around: [':::note', ':::'],
      });

      const { editor, enabledTransformers } = createEditor({
        format: 'mdx',
        components: [
          {
            ...component,
            transformer: {
              ...component.transformer,
              handleImportAfterStartMatch: undefined,
              regExpStart: /^:::note$/,
              regExpEnd: /^:::$/,
              /**
               * Create a node.
               * @param {any} rootNode Root node.
               * @param {any} _children Children, unused.
               * @param {any} _startMatch Match of the start, unused.
               * @param {any} _endMatch Match of the end, unused.
               * @param {string[]} lines Lines.
               */
              replace: (rootNode, _children, _startMatch, _endMatch, lines) => {
                // eslint-disable-next-line new-cap
                rootNode.append(new component.node(['', lines.join('\n')]));
              },
            },
          },
        ],
      });

      const markdown = ':::note\n> {a\n>   + b}\n\n| <A b="c\\|d" /> |\n| --- |\n:::';

      await expect(convertMarkdownToLexical(editor, markdown, enabledTransformers)).resolves.toBe(
        markdown,
      );
      // The heading has been converted
      await expect(
        convertMarkdownToLexical(editor, ':::note\n\na <A\n/>\n---\n:::', enabledTransformers),
      ).resolves.toBe(':::note\n\n## a <A />\n:::');
    });

    describe('that starts with a converted line', () => {
      const convertedComponents = [
        createComponent('my-code', /^```js(.*?)\n```$/ms, { inline: false }),
        createComponent('my-heading', /^## (.*?)$/m, { inline: false }),
      ];

      it.each([
        ['a tilde code block', '~~~js\na\n~~~\n\nb', '[[my-code:\na]]\n\nb'],
        ['an underlined heading', 'a {b\n}\n---\nc', '[[my-heading:a {b }]]\n\nc'],
      ])('lets a component match %s', async (_label, markdown, result) => {
        await expect(roundTrip(markdown, { components: convertedComponents })).resolves.toBe(
          result,
        );
      });

      it.each([
        ['a code block in another language', '~~~css\na\n~~~', '~~~css\na\n~~~'],
        ['a code block with backticks after the fence', '~~~js `a`\nb\n~~~', '~~~js `a`\nb\n~~~'],
      ])('leaves %s alone', async (_label, markdown, result) => {
        await expect(roundTrip(markdown, { components: convertedComponents })).resolves.toBe(
          result,
        );
      });
    });

    it('gives a tilde code block with backticks to a component in Markdown', async () => {
      const markdown = '<Callout>\n\n~~~js `a`\nb\n~~~\n\n</Callout>';

      await expect(roundTrip(markdown, { format: 'markdown', components })).resolves.toBe(markdown);
    });

    it('gives the source to a pasted component', async () => {
      const markdown = '<Callout>\n\n> {a\n> }\n\nb {c\n}\n---\n\n</Callout>';
      const { editor, enabledTransformers } = createEditor({ format: 'mdx', components });

      editor.update(
        () => {
          getRoot().append(createParagraphNode());
          getRoot().selectEnd();
        },
        { discrete: true },
      );

      await pasteMarkdown(editor, markdown, enabledTransformers);
      await Promise.resolve();
      expect(editor.read(() => exportMarkdown(enabledTransformers)).trim()).toBe(markdown);
    });
  });

  describe('with an inline component', () => {
    const components = [
      createComponent('icon', /(<Icon\b[^>]*\/>)/, {
        around: ['', ''],
      }),
    ];

    it.each([
      ['a table', '| <Icon a="b\\|c" /> | <Icon d={e("\\n")} /> {f} |\n| --- | --- |'],
      ['a blockquote', '> a <Icon\n>   b="c"\n> />\n> d'],
      ['nested quotes', '> > a <Icon\n> >   b="c"\n> > />'],
      ['a list', '- a <Icon\n    b="c"\n  />\n- d'],
      ['a list in a blockquote', '> - a <Icon\n>     b="c" />'],
      ['a blockquote in a list', '- > a <Icon\n  >   b="c" />'],
    ])('keeps the component in %s', async (_label, markdown) => {
      await expect(roundTrip(markdown, { components })).resolves.toBe(markdown);
    });

    it.each([
      ['on its own', '**<Icon /> a** _<Icon />_ ~~<Icon />~~'],
      ['next to formatted text', '**a <Icon /> b** **c<Icon />d**'],
      ['several', '**_<Icon />_** **<Icon />**_<Icon />_'],
      ['next to code', '**` `<Icon />** `a`**<Icon />**'],
      ['over lines', '**_<Icon\n  a="b"\n/>_** c'],
      ['in a table', '| **a <Icon b="c\\|d" />** |\n| --- |'],
      ['in a link', '[**<Icon />** a](/b)'],
    ])('keeps the format of the component %s', async (_label, markdown) => {
      await expect(roundTrip(markdown, { components })).resolves.toBe(markdown);
    });

    it.each([
      ['before it', 'a **<Icon />**', 'insertBefore', 'a x<Icon />'],
      ['after it', '_<Icon />_ a', 'insertAfter', '<Icon />x a'],
      ['after formatted text', '**a <Icon />** b', 'insertAfter', '**a** <Icon />x b'],
      ['as punctuation', '**<Icon />** a', 'insertAfter', '**<Icon />**! a', '!'],
    ])(
      'only keeps the format next to typed text if it can be written there: %s',
      async (_label, markdown, method, result, text = 'x') => {
        const { editor, enabledTransformers } = createEditor({ format: 'mdx', components });

        await convertMarkdownToLexical(editor, markdown, enabledTransformers);
        editor.update(
          () => {
            const paragraph = /** @type {any} */ (getRoot().getFirstChild());

            paragraph
              .getChildren()
              .find((/** @type {any} */ node) => !isTextNode(node))
              [method](createTextNode(text));
          },
          { discrete: true },
        );

        expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(result);
      },
    );

    it('takes text with a format Markdown has no syntax for as plain', async () => {
      const { editor, enabledTransformers } = createEditor({ format: 'mdx', components });

      await convertMarkdownToLexical(editor, 'a **<Icon />**', enabledTransformers);
      editor.update(
        () => {
          getRoot().getAllTextNodes()[0].insertAfter(createTextNode('b').toggleFormat('highlight'));
        },
        { discrete: true },
      );

      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe('a b<Icon />');
    });

    it('exports many formatted components in linear time', () => {
      const { editor, enabledTransformers } = createEditor({ format: 'mdx', components });
      const [{ node: IconNode }] = components;

      expectLinearTime(
        (size) => size,
        (size) => {
          editor.update(
            () => {
              const paragraph = createParagraphNode();

              getRoot().clear().append(paragraph);
              paragraph.append(
                ...Array.from({ length: size }, () => [
                  createTextNode('a ').toggleFormat('bold'),
                  new IconNode(['', '<Icon />']).updateFromJSON({ $: { suiFormat: 1 } }),
                ]).flat(),
              );
              exportMarkdown(enabledTransformers);
            },
            { discrete: true },
          );
        },
        100,
      );

      expect(editor.read(() => exportMarkdown(enabledTransformers))).toMatch(/^\*\*a <Icon \/>a /);
    });

    it.each([
      ['x*a<Icon />*', 'x*a*<Icon />'],
      ['*<Icon />a*x', '<Icon />*a*x'],
      ['&#97;**「b」<Icon />**', '&#97;**「b」**<Icon />'],
      ['x**a<Icon />**', 'x**a<Icon />**'],
      ['**x**_<Icon />_', '**x**_<Icon />_'],
    ])(
      'doesn’t break the format of the text next to the component in %s',
      async (markdown, result) => {
        await expect(roundTrip(markdown, { components })).resolves.toBe(result);
      },
    );

    it('doesn’t give the format to the node after a component that isn’t added', async () => {
      const [component] = components;

      const transformer = {
        ...component.transformer,
        /**
         * Remove the text.
         * @param {any} node Text node.
         */
        replace: (node) => {
          node.remove();
        },
      };

      await expect(
        roundTrip('**<Icon />**[b](/c)', { components: [{ ...component, transformer }] }),
      ).resolves.toBe('[b](/c)');
    });

    it('moves the component out of a heading if it can’t be put on a single line', async () => {
      const source = '<Icon a={b // c\n\t} />';

      await expect(roundTrip(`d ${source} e\n---`, { components })).resolves.toBe(
        `${source}\n\n## d  e`,
      );
      await expect(roundTrip(`d ${source} e`, { components })).resolves.toBe(`d ${source} e`);
    });

    it('fits the component in the block it’s exported in', async () => {
      await expect(roundTrip('a <Icon\n  b="c"\n/>\n---', { components })).resolves.toBe(
        '## a <Icon b="c" />',
      );
      await expect(roundTrip('1. a\n   1. <Icon\n      b="c" />', { components })).resolves.toBe(
        '1. a\n    1. <Icon\n       b="c" />',
      );
    });
  });
});

describe('$createSyntaxNode()', () => {
  it('creates a node that is exported as its source', () => {
    const { editor, enabledTransformers } = createEditor({ format: 'mdx' });
    const statements = "import A from './a.js'\nimport { b_c } from './*b*.js'";
    const tag = '<A\n\tb={c * d}\n/>';

    editor.update(
      () => {
        getRoot().append(
          createParagraphNode().append(createSyntaxNode(statements)),
          createParagraphNode().append(createSyntaxNode(tag)),
        );
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(`${statements}\n\n${tag}`);
  });

  it('creates the same node as the import', async () => {
    const source = "import A from './a.js'";
    const { editor, getMarkdown } = await openEditor(source);
    const imported = editor.read(() => getRoot().getFirstDescendant()?.exportJSON());
    let created;

    editor.update(
      () => {
        created = createSyntaxNode(source).exportJSON();
      },
      { discrete: true },
    );

    expect(created).toEqual(imported);
    expect(getMarkdown()).toBe(source);
  });
});

describe('$isSyntaxNode()', () => {
  it('tells MDX syntax from text', async () => {
    const { editor } = await openEditor('a {b}');

    editor.read(() => {
      const [text, expression] = getRoot().getAllTextNodes();

      expect(isSyntaxNode(text)).toBe(false);
      expect(isSyntaxNode(expression)).toBe(true);
      expect(isSyntaxNode(getRoot().getFirstChild())).toBe(false);
      expect(isSyntaxNode(null)).toBe(false);
      expect(isSyntaxNode(undefined)).toBe(false);
    });
  });
});
