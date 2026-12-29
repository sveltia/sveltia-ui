// @vitest-environment happy-dom

import { $toggleLink as toggleLink } from '@lexical/link';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createComponent } from '#lib/test-utils/editor-component.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { convertMarkdownToLexical } from './import.js';
import { pasteMarkdown } from './paste.js';
import { exportMarkdown } from './update.js';

/**
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

/**
 * Create an editor with the given Markdown.
 * @param {string} markdown Markdown.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<ReturnType<typeof createEditor> & { read: () => string }>} Editor, and a
 * function to export it.
 */
const open = async (markdown, config = {}) => {
  const result = createEditor({ format: 'markdown', ...config });

  await convertMarkdownToLexical(result.editor, markdown, result.enabledTransformers);

  return {
    ...result,
    /**
     * Export the content.
     * @returns {string} Markdown.
     */
    read: () => result.editor.read(() => exportMarkdown(result.enabledTransformers)),
  };
};

/**
 * Import the given Markdown, add a paragraph, and export the content without it.
 * @param {string} markdown Markdown.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<string>} Markdown.
 */
const roundTrip = async (markdown, config) => {
  const { editor, read } = await open(markdown, config);

  editor.update(() => getRoot().append(createParagraphNode().append(createTextNode('Added'))), {
    discrete: true,
  });

  return read().replace(/\n\nAdded$/, '');
};

/**
 * Export a paragraph with the given text, as if it were typed.
 * @param {string} text Text.
 * @returns {Promise<string>} Markdown.
 */
const exportTyped = async (text) => {
  const { editor, read } = await open('');

  editor.update(
    () =>
      getRoot()
        .clear()
        .append(createParagraphNode().append(createTextNode(text))),
    { discrete: true },
  );

  return read();
};

afterEach(() => {
  disposeEditors();
});

const ABBREVIATIONS = [
  '*[MY]: My Abbr',
  '*[MY]: My Abbr\n*[HTML]: Hyper Text',
  '*[A_B]: a *b* c',
  '*[A]: a *b*',
  '*[A]: b  \n*[B]: c',
  '*[A]: b\\\n*[B]: c',
  '*[A]: _x\n*[B]: y_',
  '*[A]: **x\n*[B]: y**',
  'Text\n*[A]: b',
  '*[A]: b\ntext',
  '*[A]: {% x_y %} *',
  '*[A]: <b>x</b> \\* &copy; a\tb',
  '*[A]: `x`',
];

const LINKS = [
  '[Link to my post]({% link _post/my-post.md %})',
  '[Link]({{ site.baseurl }}{% link _post/my_post.md %})',
  '[Link]({% post_url 2020-01-01-my_post %} "Title")',
  '[L]({{ site.url | append: "/a" }})',
  '![Alt]({% link a_b.png %})',
  '[a]({{ x }}/b_c#d)',
  '[a]({% a_ %}) and [b]({% b_ %}) [c](/c) [d]({{ d }})',
  '- [a]({% a_b %})',
  '1. [a]({% a_b %})',
  '## [a]({% a_b %})',
  '> [a]({% a_b %})',
  '| h |\n| --- |\n| [a_]({% a_b %}) |',
  '| h |\n| --- |\n| x [a]({{ b \\| c }}) |',
  '**[a]({% a_b %})**',
  '_[a]({% a_b %})_',
  '_x [a]({% a_b %}) y_',
  '**x** [a]({% a ** %}) **y**',
  '[a]({% x ")" \'*\' _y_ %})',
  '[`a`]({% a_b %})',
  '[![i]({% link a_b.png %})]({% link x_y %})',
  '[a]({% link a_b.md %}#x_y)',
  '[a](b)[c]({% d_ %})',
  'Wow\\![a]({% b_ %})',
  '**Wow!**[a]({% b_ %})',
];

describe.each([
  ['Markdown', {}],
  ['Markdown with math', { math: true }],
  ['Markdown with few buttons', { enabledButtons: /** @type {any} */ (['link']) }],
])('Jekyll syntax in %s', (_label, config) => {
  it.each(ABBREVIATIONS)('keeps the abbreviation definitions %j', async (markdown) => {
    expect(await roundTrip(markdown, config)).toBe(markdown);
  });
});

describe('a link with Liquid code in its destination', () => {
  it.each(LINKS)('is kept as written: %j', async (markdown) => {
    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it('is kept as written with math', async () => {
    const markdown = '[a]({% link a_b.md %}) $x_1$';

    expect(await roundTrip(markdown, { math: true })).toBe(markdown);
  });

  it('isn’t read in code', async () => {
    expect(await roundTrip('`[a]({% a_b %})`')).toBe('`[a]({% a_b %})`');
    expect(await roundTrip('```js\n[a]({% a_b %})\n*[A]: b\n```')).toBe(
      '```js\n[a]({% a_b %})\n*[A]: b\n```',
    );
  });

  it('stays escaped with a scheme that runs a script', async () => {
    expect(await roundTrip('[a](javascript:{% x %})')).toBe('[a\\](javascript:{% x %})');
    expect(await roundTrip('[a](java{% x %}script:b)')).toBe('[a\\](java{% x %}script:b)');
  });

  it('is left to a syntax, if there is one', async () => {
    expect(await roundTrip('[a]({% link a_b %})', { syntax: liquidSyntax })).toBe(
      '[a\\](\\{% link a_b %})',
    );
    expect(await roundTrip('[a]({% link a_b %})', { format: 'mdx' })).toContain('[a\\]');
  });
});

describe('Jekyll syntax and other formats', () => {
  it.each([
    ['liquid', { syntax: liquidSyntax }],
    ['MDX', { format: /** @type {const} */ ('mdx') }],
  ])('keeps abbreviation definitions with %s', async (_label, config) => {
    const markdown = '*[MY]: My Abbr\n*[A_B]: a *b* c';

    expect(await roundTrip(markdown, config)).toBe(markdown);
  });

  it('keeps text like a statement after an abbreviation definition in MDX', async () => {
    const markdown = '*[A]: b\nimport x from "y"';

    expect(await roundTrip(markdown, { format: 'mdx' })).toBe(markdown);
  });

  it('keeps syntax before a hard line break', async () => {
    const liquid = '*[A]: {{ a_b }}  \n*[B]: c\n\n<div>{{ x }}  \nfoo\\\nbar</div>';
    const mdx = '*[A]: {x} <Foo />  \n*[B]: {y}\\\nc';

    expect(await roundTrip(liquid, { syntax: liquidSyntax })).toBe(liquid);
    expect(await roundTrip(mdx, { format: 'mdx' })).toBe(mdx);
  });

  it('keeps syntax in an abbreviation definition', async () => {
    const liquid = '*[A]: {{ a_b }} and {% c %}';
    const mdx = '*[A]: {x} <Foo />';

    expect(await roundTrip(liquid, { syntax: liquidSyntax })).toBe(liquid);
    expect(await roundTrip(mdx, { format: 'mdx' })).toBe(mdx);
  });

  it.each([
    // A bullet list item
    ['* [MY]: x', '* [MY]: x'],
    ['*[MY]*', '_[MY]_'],
    ['*[a](b)*', '_[a](b)_'],
    ['*[Note]:* text', '_[Note]:_ text'],
    ['*[Note]: some text*', '_[Note]: some text_'],
    ['*[Note]:* See **bold\ntext**', '_[Note]:_ See **bold**\n**text**'],
    ['*[Note]: a* b *c*', '_[Note]: a_ b _c_'],
    ['*[Note]: **a** b*', '_[Note]: **a** b_'],
    ['*[Note]: a _b\nc_ d*', '_[Note]: a b_\n_c d_'],
    ['*[Note]: a ~~b\nc~~*', '_[Note]: a ~~b~~_\n_~~c~~_'],
    ['*[Note]: a\nb* c', '_[Note]: a_\n_b_ c'],
    ['`foo\n*[A]: b`', '`foo`\n`*[A]: b`'],
    ['Wow![^1]\n\n[^1]: x', 'Wow![^1]\n\n[^1]: x'],
    ['<div>  \nfoo</div>', '<div>  \nfoo</div>'],
    ['[A]: /b  \n[B]: /c', '[A]: /b  \n[B]: /c'],
    ['[a]({{x}}/b)', '[a]({{x}}/b)'],
  ])('reads %j as before', async (markdown, expected) => {
    expect(await roundTrip(markdown)).toBe(expected);
  });
});

describe('text that only looks like Jekyll syntax', () => {
  it.each([
    ['*[MY]: x', '\\*[MY]: x'],
    ['[a]({% b %})', '[a\\]({% b %})'],
  ])('is escaped when typed: %j', async (text, expected) => {
    const output = await exportTyped(text);

    expect(output).toBe(expected);
    expect(await roundTrip(output)).toBe(expected);
  });

  it.each(['\\*[MY]: x', '[a\\]({% b %})'])('stays escaped: %j', async (markdown) => {
    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it('is escaped in a table row typed by the user', async () => {
    const { editor, enabledTransformers, read } = await open('');

    const table = /** @type {any} */ (
      enabledTransformers.find(
        (t) => 'regExp' in t && t.regExp.test('| a |') && t.type === 'element',
      )
    );

    editor.update(
      () => {
        const paragraph = createParagraphNode().append(createTextNode('| [a]({% b %}) |'));

        getRoot().clear().append(paragraph);
        table.replace(paragraph, [], ['| [a]({% b %}) |'], false);
      },
      { discrete: true },
    );

    expect(read()).toContain('[a\\]({% b %})');
  });
});

describe('editing Jekyll syntax', () => {
  /**
   * Import the given Markdown, edit its last text, and export the content.
   * @param {string} markdown Markdown.
   * @param {number} start Start of the text to select.
   * @param {number} end End of the text to select.
   * @param {string | undefined} text Text to replace the selection with, or `undefined` to insert a
   * paragraph break.
   * @returns {Promise<string>} Markdown.
   */
  const edit = async (markdown, start, end, text) => {
    const { editor, read } = await open(markdown);

    editor.update(
      () => {
        const selection = getRoot().getAllTextNodes().slice(-1)[0].select(start, end);

        if (text === undefined) {
          selection.insertParagraph();
        } else {
          selection.insertText(text);
        }
      },
      { discrete: true },
    );

    return read();
  };

  it('escapes text typed next to a link with Liquid code', async () => {
    const link = '[a]({% x_ %})';

    expect(await edit(link, link.length, link.length, ' *b* [c](/d)')).toBe(
      `${link} \\*b\\* [c\\](/d)`,
    );
    expect(await edit(link, 0, 0, '*b* ')).toBe(`\\*b\\* ${link}`);
  });

  it('keeps a link with Liquid code that is edited', async () => {
    const link = 'See [a]({% x_ y %})';

    expect(await edit(link, 1, 2, 'z')).toBe('See [z]({% x_ y %})');
    expect(await edit(link, 2, 2, 'b')).toBe('See [ab]({% x_ y %})');
    expect(await edit(link, 1, 2, '')).toBe('See []({% x_ y %})');
    expect(await edit(link, 7, 9, 'z_')).toBe('See [a]({% z_ y %})');
    expect(await edit(link, 2, 2, undefined)).toBe('See [a\n\n\\]({% x\\_ y %})');
    // A piece left by an edit that breaks the link is ordinary text
    expect(await edit(link, 0, 1, 'z')).toBe('See za\\]({% x\\_ y %})');
  });

  it('escapes a link with Liquid code that is no longer one until it’s one again', async () => {
    const { editor, read } = await open('[a]({% x_ y %})');

    /**
     * Replace a part of the text.
     * @param {number} start Start.
     * @param {number} end End.
     * @param {string} text New text.
     */
    const replace = (start, end, text) => {
      editor.update(
        () => {
          getRoot().getAllTextNodes()[0].select(start, end).insertText(text);
        },
        { discrete: true },
      );
    };

    replace(2, 3, '');
    expect(read()).toBe('[a({% x\\_ y %})');
    replace(2, 2, ']');
    expect(read()).toBe('[a]({% x_ y %})');
    replace(1, 2, '[c](javascript:d)');
    expect(read()).toBe('\\[[c\\](javascript:d)\\]({% x\\_ y %})');
  });

  it('keeps a link with Liquid code when a part of it is formatted', async () => {
    const { editor, read } = await open('[a]({% x_ y %})');

    editor.update(
      () => {
        getRoot().getAllTextNodes()[0].select(1, 2).formatText('bold');
      },
      { discrete: true },
    );

    expect(read()).toBe('[**a**]({% x_ y %})');

    editor.update(
      () => {
        const selection = getRoot().getAllTextNodes().slice(-1)[0].select();

        // The caret keeps the bold format otherwise
        selection.setFormat(0);
        selection.insertText(' *b*');
      },
      { discrete: true },
    );

    expect(read()).toBe('[**a**]({% x_ y %}) \\*b\\*');

    editor.update(
      () => {
        getRoot().getAllTextNodes()[1].select(0, 1).formatText('bold', 0);
      },
      { discrete: true },
    );

    expect(read()).toBe('[a]({% x_ y %}) \\*b\\*');
    expect(editor.read(() => getRoot().getAllTextNodes().length)).toBe(2);
  });

  it.each([
    ['*[A]: b {{ x_y }} c', { syntax: liquidSyntax }, '*[A]: bz {{ x_y }} c'],
    ['*[A]: b {x} <Foo /> c_', { format: /** @type {const} */ ('mdx') }, '*[A]: bz {x} <Foo /> c_'],
    ['*[A]: b $x_1$', { math: true }, '*[A]: bz $x_1$'],
  ])(
    'keeps the syntax in an edited abbreviation definition: %j',
    async (text, config, expected) => {
      const { editor, read } = await open(text, config);

      expect(read()).toBe(text);

      editor.update(
        () => {
          getRoot().getAllTextNodes()[0].select(7, 7).insertText('z');
        },
        { discrete: true },
      );

      expect(read()).toBe(expected);
    },
  );

  it('keeps an abbreviation definition that is still one', async () => {
    expect(await edit('*[A]: b c', 8, 9, 'd_e')).toBe('*[A]: b d_e');
  });

  it('keeps the HTML in an abbreviation definition with formatted text', async () => {
    const { editor, read } = await open('*[A]: x <b>y</b> z_');

    editor.update(
      () => {
        getRoot().getAllTextNodes()[0].select(6, 7).formatText('bold');
      },
      { discrete: true },
    );

    expect(read()).toBe('*[A]: **x** <b>y</b> z_');
  });

  it('doesn’t escape an edited line of an HTML block', async () => {
    const { editor, read } = await open('<div>\n*[A]: b\n</div>');

    editor.update(
      () => {
        getRoot().getAllTextNodes()[1].select(0, 1).insertText('');
      },
      { discrete: true },
    );

    expect(read()).toBe('<div>\n[A]: b\n</div>');
  });

  it.each([
    ['*[A]: <b>x</b>', '\\[A\\]: <b>x</b>', undefined],
    [
      '*[A]: a_ <b>x_</b> &copy; &#169; \\* <https://b.c> y',
      '\\[A\\]: a\\_ <b>x_</b> &copy; &#169; \\* <https://b.c> y',
      '\\[A\\]: a\\_ <b>x\\_</b> &copy; © * <https://b.c> y',
    ],
    [
      '*[A]: `<b>` \\<i> <br><br>',
      '\\[A\\]: `<b>` \\<i> <br><br>',
      '\\[A\\]: `<b>` &#60;i> <br><br>',
    ],
    ['*[A]: b <!-- *c* -->  \nd', '\\[A\\]: b <!-- *c* -->  \nd', undefined],
  ])('keeps the HTML in a line that is no longer one: %j', async (markdown, expected, reloaded) => {
    const { editor, read } = await open(markdown);

    /**
     * Replace the start of the line.
     * @param {number} end End.
     * @param {string} text New text.
     */
    const replaceStart = (end, text) => {
      editor.update(
        () => {
          getRoot().getAllTextNodes()[0].select(0, end).insertText(text);
        },
        { discrete: true },
      );
    };

    replaceStart(1, '');

    expect(read()).toBe(expected);
    // The line is ordinary text from then on, which is saved in an equivalent form
    expect(await roundTrip(expected)).toBe(reloaded ?? expected);
    // It’s a definition again
    replaceStart(0, '*');
    expect(read()).toBe(markdown);
  });

  it('escapes the text typed in a line that is no longer an abbreviation definition', async () => {
    const { editor, read } = await open('*[A]: a <b>x</b> y');

    editor.update(
      () => {
        const nodes = getRoot().getAllTextNodes();

        nodes.at(-1)?.select().insertText(' *c* <i>');
        nodes[0].select(0, 1).insertText('');
      },
      { discrete: true },
    );

    expect(read()).toBe('\\[A\\]: a <b>x</b> y \\*c\\* &#60;i>');
  });

  it('escapes a definition that an asterisk after a tag would turn into italics', async () => {
    expect(await edit('*[A]: <b>x</b> y', 2, 2, '*')).toBe('\\*[A]: <b>x</b> y\\*');
  });

  it.each([
    'a\n*[A]: [x](\njavascript:b + 1)',
    'a\n*[A]: [x](java\nscript:b)',
    'a\n*[A]: [x](\njavascript:b//{% assign y = 1 %})',
    'a\n*[A]: [x]({% c ")" %}\njavascript:b + 1)',
  ])('escapes a link in a definition that goes on in the next line: %j', async (markdown) => {
    const output = await roundTrip(markdown);

    expect(output).toContain('\n\\*[A]: ');
    expect(output).not.toMatch(/(?<!\\)\]\(/);
    expect(await roundTrip(output)).toBe(output);
  });

  it('escapes an open link typed in an abbreviation definition', async () => {
    expect(await edit('*[A]: b', 7, 7, ' [x](')).toBe('*[A]: b [x]&#40;');
  });

  it('escapes HTML and script links typed in an abbreviation definition', async () => {
    const line = '*[A]: b <i>c</i> [d](/e) f';

    expect(await edit('*[A]: b', 7, 7, ' <img src=x onerror=a> <u')).toBe(
      '*[A]: b &#60;img src=x onerror=a> &#60;u',
    );
    expect(await edit('*[A]: b', 7, 7, ' <javascript:alert(1)>')).toBe(
      '*[A]: b &#60;javascript:alert(1)>',
    );
    expect(await edit(line, 11, 11, ' g <i>')).toBe(`${line} g &#60;i>`);
    expect(await edit('*[A]: b', 7, 7, ' [x](javascript:alert(1))')).toBe(
      '*[A]: b [x]&#40;javascript:alert(1))',
    );
    expect(await edit('*[A]: b', 7, 7, ' [x](/y)')).toBe('*[A]: b [x](/y)');
    expect(await edit('*[A]: a <b c', 12, 12, 'd')).toBe('*[A]: a <b cd');

    const output = '*[A]: b [x]&#40;javascript:alert(1)) &#60;img src=x onerror=a>';

    expect(await roundTrip(output)).toBe(output);
  });

  it('escapes HTML typed in a link with Liquid code', async () => {
    const link = 'See [a]({% x_ y %})';

    expect(await edit(link, 2, 2, '<img src=x onerror=a>')).toBe(
      'See [a\\<img src=x onerror=a>\\]({% x\\_ y %})',
    );
    expect(await edit(link, 9, 9, '[b](javascript:c)')).toBe(
      'See [a\\]({% x\\_[b\\](javascript:c) y %})',
    );
    expect(await edit(link, 1, 2, '<i>')).toBe('See [\\<i>]({% x_ y %})');
    expect(await edit(link, 2, 2, '&copy;')).toBe('See [a\\&copy;\\]({% x\\_ y %})');
    expect(await edit('[<i>a</i>]({% x_ y %})', 5, 5, 'b')).toBe('[<i>ab</i>]({% x_ y %})');
  });

  it.each([
    ['*[A]: b <br># c', '*[A]: b <br>\n\n\\# c'],
    ['*[A]: b <br>- c', '*[A]: b <br>\n\n\\- c'],
    ['*[A]: b <br>[B]: /c', '*[A]: b <br>\n\n\\[B\\]: /c'],
  ])('escapes text split off an abbreviation definition: %j', async (markdown, expected) => {
    expect(await edit(markdown, 0, 0, undefined)).toBe(expected);
  });

  it.each([
    [0, 1, '**\\***[A]: b c'],
    [1, 4, '\\***[A]**: b c'],
    [0, 9, '**\\*[A]: b c**'],
    [6, 7, '*[A]: **b** c'],
  ])('escapes a definition with a formatted label: %d to %d', async (start, end, expected) => {
    const { editor, read } = await open('*[A]: b c');

    editor.update(
      () => {
        getRoot().getAllTextNodes()[0].select(start, end).formatText('bold');
      },
      { discrete: true },
    );

    expect(read()).toBe(expected);
  });

  it.each([
    ['*[A]: b', '[\\*[A&#93;: b](/u)'],
    ['[a]({% x_ y %})', '[\\[a\\]({% x\\_ y %})](/u)'],
    ['![a]({% x_ y %})', '[![a]({% x_ y %})](/u)'],
  ])('escapes a link or a definition in a link, but not an image: %j', async (text, expected) => {
    const { editor, read } = await open(text);

    editor.update(
      () => {
        getRoot().getAllTextNodes()[0].select(0, text.length);
        toggleLink('/u');
      },
      { discrete: true },
    );

    expect(read()).toBe(expected);
  });

  it('escapes a line that is no longer an abbreviation definition', async () => {
    expect(await edit('*[A]: b', 0, 1, '')).toBe('\\[A\\]: b');
    expect(await edit('*[A]: b', 0, 0, 'x ')).toBe('x \\*[A]: b');
    expect(await edit('*[A]: b', 7, 7, '*')).toBe('\\*[A]: b\\*');
    expect(await edit('*[A]: b # c', 8, 8, undefined)).toBe('*[A]: b \n\n\\# c');
  });
});

describe('an editor component', () => {
  it('takes precedence over a link with Liquid code', async () => {
    const component = createComponent('image', /!\[(.*?)\]\((.*?)\)/);
    const config = { components: [component] };

    expect(await roundTrip('![a_]({% link b %})', config)).toBe('[[image:a_|{% link b %}]]');
  });
});

describe('an editor component for a whole line', () => {
  it('takes precedence over an abbreviation definition', async () => {
    const component = createComponent('image', /^\*\[(.+)\]: (.+)$/);

    expect(await roundTrip('*[A]: b_c', { components: [component] })).toBe('[[image:A|b_c]]');
  });
});

describe('pasted Markdown', () => {
  it.each([
    ['*[A]: b', '*[A]: b'],
    ['[a]({% b_c %})', '[a]({% b_c %})'],
    ['[a](javascript:{% x %})', '[a\\](javascript:{% x %})'],
    // A link that runs a script in what would be kept as is
    ['[[c](javascript:alert(1))]({% x %})', '[[c\\](javascript:alert(1))\\]({% x %})'],
    ['![[c](javascript:alert(1))]({% x %})', '![[c\\](javascript:alert(1))\\]({% x %})'],
    ['[a](<javascript:`{% x %}`>)', '[a\\](\\<javascript:\\`{% x %}\\`>)'],
    ['*[A]: [x](javascript:alert(1))', '\\*[A]: x'],
    ['*[A]: [x](\njavascript:alert(1))', '\\*[A]: x'],
    ['*[A]: [x](/y)', '*[A]: [x](/y)'],
    ['*[A]: <javascript:alert(1)>', '\\*[A]: \\<javascript:alert(1)>'],
    ['[<javascript:a>]({% x y %})', '[\\<javascript:a>\\]({% x y %})'],
    [
      '*[A]: [x]({{ "}" | remove: "}" }}javascript:alert(1))',
      '\\*[A]: [x\\]({{ "}" | remove: "}" }}javascript:alert(1))',
    ],
  ])('is read like the value: %j', async (text, expected) => {
    const { editor, enabledTransformers, read } = await open('');

    editor.update(() => getRoot().selectEnd(), { discrete: true });
    await pasteMarkdown(editor, text, enabledTransformers);
    await vi.waitFor(() => expect(read()).toBe(expected));
  });
});
