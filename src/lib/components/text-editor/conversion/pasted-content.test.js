// @vitest-environment happy-dom

import { $createLinkNode as createLinkNode, $isLinkNode as isLinkNode } from '@lexical/link';
import {
  $addUpdateTag as addUpdateTag,
  $createTabNode as createTabNode,
  $createLineBreakNode as createLineBreakNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $isElementNode as isElementNode,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  DROP_COMMAND,
  PASTE_TAG,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidLinksSyntax, liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { mdxSyntax } from '../syntaxes/mdx/index.js';
import { registerGuards } from '../editing/guards.js';
import { registerLinkCommands } from '../editing/link.js';
import { convertMarkdownToLexical } from './import.js';
import { pasteMarkdown } from './paste.js';
import { rawSyntaxState } from './transformers/raw-syntax-nodes.js';
import { exportMarkdown } from './update.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 */

/**
 * Open an editor with the given Markdown, with the transforms of links.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax} [syntax] Syntax.
 * @returns {Promise<any>} Editor, and a function to export it.
 */
const open = async (markdown, syntax = liquidLinksSyntax) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', syntax });

  registerLinkCommands(editor);
  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  return {
    editor,
    /**
     * Change the content right away.
     * @param {() => void} callback Function to change it.
     */
    update: (callback) => {
      editor.update(callback, { discrete: true });
    },
    /**
     * Export the content.
     * @returns {string} Markdown.
     */
    read: () => editor.read(() => exportMarkdown(enabledTransformers)),
  };
};

/**
 * Append a link to the first paragraph.
 * @param {string} url URL.
 * @param {string} [title] Title.
 */
const $appendLink = (url, title) => {
  const paragraph = /** @type {any} */ (getRoot().getFirstChild());

  paragraph.append(createTextNode(' '), createLinkNode(url, { title }).append(createTextNode('l')));
};

afterEach(() => {
  disposeEditors();
});

describe('pasted link', () => {
  it.each([
    ['URL', '/{{ site.secret }}', undefined],
    ['URL with unfinished syntax', '/{% if', undefined],
    ['title', '/a', '{{ b }}'],
  ])('is unwrapped for syntax in its %s', async (_label, url, title) => {
    const { update, read } = await open('a');

    update(() => {
      addUpdateTag(PASTE_TAG);
      $appendLink(url, title);
    });

    expect(read()).toBe('a l');
  });

  it('is kept with a URL the value has, or with no syntax', async () => {
    const { update, read } = await open('[a]({{ x }})');

    update(() => {
      addUpdateTag(PASTE_TAG);
      $appendLink('{{ x }}');
      $appendLink('/b', 'c');
    });

    expect(read()).toBe('[a]({{ x }}) [l]({{ x }}) [l](/b "c")');
  });

  it('is kept in MDX, which doesn’t run a URL', async () => {
    const { update, read } = await open('a', mdxSyntax);

    update(() => {
      addUpdateTag(PASTE_TAG);
      $appendLink('/{a}');
    });

    expect(read()).toContain('[l](/{a})');
  });

  /**
   * Do nothing.
   */
  const preventDefault = () => {};

  it.each([
    ['dropped', DROP_COMMAND, { preventDefault, dataTransfer: null }],
    [
      'dropped as an input event',
      CONTROLLED_TEXT_INSERTION_COMMAND,
      { inputType: 'insertFromDrop' },
    ],
  ])('is told as such when %s', async (_label, command, payload) => {
    const { editor, update, read } = await open('a');

    update(() => {
      editor.dispatchCommand(command, /** @type {any} */ (payload));
      $appendLink('/{{ y }}');
    });

    expect(read()).toBe('a l');
  });

  it('isn’t told by a spell check replacement', async () => {
    const { editor, update, read } = await open('a');

    update(() => {
      editor.dispatchCommand(
        CONTROLLED_TEXT_INSERTION_COMMAND,
        /** @type {any} */ ({ inputType: 'insertReplacementText' }),
      );
      $appendLink('/{{ r }}');
    });

    expect(read()).toContain('[l](/{{ r }})');
  });

  it('isn’t told by typed text', async () => {
    const { editor, update, read } = await open('a');

    update(() => {
      editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, 'x');
      $appendLink('/{{ z }}');
    });

    expect(read()).toContain('[l](/{{ z }})');
  });
});

describe('raw syntax in JSON', () => {
  /**
   * Get the node state parsed from JSON.
   * @param {unknown} value Value.
   * @returns {string} State.
   */
  const parse = (value) => /** @type {any} */ (rawSyntaxState).parse(value);

  it('is taken only if an editor of the page has written it', () => {
    expect(parse('<img src=x onerror=alert(1)>')).toBe('');
    expect(parse(1)).toBe('');

    /** @type {any} */ (rawSyntaxState).unparse('{{ written }}');

    expect(parse('{{ written }}')).toBe('{{ written }}');
  });
});

describe('link export', () => {
  it('keeps line breaks and references in a title from making new blocks', async () => {
    const markdown = '[a](/{{ x }} "&#10;&#10;<img src=x onerror=alert(1)>&#10;&#10;b &#38;#42;")';
    const { read } = await open(markdown);

    // The `<` of the title is escaped, so it can’t start HTML wherever it ends up
    expect(read()).toBe(markdown.replace('<img', '\\<img'));
  });

  it('encodes syntax that isn’t finished in a URL', async () => {
    const { update, read } = await open('a');

    update(() => {
      $appendLink('x{{ a b');
    });

    expect(read()).toBe('a [l](x%7B%7B%20a%20b)');
  });

  it('keeps a URL with syntax on one line in a table', async () => {
    const { read } = await open('| h |\n| --- |\n| [x]({{ a }}) |');
    const { update, read: readEdited } = await open('| h |\n| --- |\n| b |');

    update(() => {
      const table = /** @type {any} */ (getRoot().getFirstChild());
      const cell = table.getLastChild().getFirstChild();
      const paragraph = isElementNode(cell.getFirstChild()) ? cell.getFirstChild() : cell;

      paragraph.append(createLinkNode('{{ a\nb }}').append(createTextNode('x')));
    });

    expect(read()).toContain('[x]({{ a }})');
    expect(readEdited()).toContain('[x]({{ a b }})');
  });

  it.each([
    '[a]({{ a }}\\_b)',
    '[a]({{ a }}&b)',
    '[a](x\\_{{ a }})',
    '[a]({{ a }}&#65;)',
    '[a](b<c{{ d }})',
  ])('keeps the link in %s', async (markdown) => {
    const { editor, read } = await open(markdown);

    expect(read()).toBe(markdown);
    expect(
      editor.read(() => /** @type {any} */ (getRoot().getFirstDescendant()?.getParent())),
    ).toSatisfy(isLinkNode);
  });

  it.each([
    '[a](javascript\\:{{ a }})',
    '[a](javascript&colon;{{ a }})',
    '[a](&#106;avascript:{{ a }})',
  ])('still unwraps the unsafe %s', async (markdown) => {
    const { read } = await open(markdown);

    expect(read()).toBe('a');
  });

  it('keeps syntax in a link over lines', async () => {
    const markdown = 'a [b]({{c}}\n"t")';
    const { read } = await open(markdown, liquidSyntax);

    expect(read()).toContain('{{c}}');
    expect(read()).not.toContain('\\{');
  });
});

describe('pasted and imported links', () => {
  it.each(['/`{{ s }}`', '/\\{{ s }}', '<https://a{{s}}>'])(
    'unwraps a pasted URL with syntax that Markdown would hide: %s',
    async (url) => {
      const { update, read } = await open('a');

      update(() => {
        addUpdateTag(PASTE_TAG);
        $appendLink(url);
      });

      expect(read()).toBe('a l');
    },
  );

  it('keeps a link with syntax in its title pasted as Markdown', async () => {
    const { editor, read } = await open('a');
    const { enabledTransformers } = createEditor({ format: 'markdown', syntax: liquidLinksSyntax });

    editor.update(() => getRoot().selectEnd(), { discrete: true });
    await pasteMarkdown(editor, ' [x](/a "{{ t }}")', enabledTransformers);

    await expect.poll(read).toContain('[x](/a "{{ t }}")');
  });

  it.each([
    '[a]({{ x }} "a &amp; b")',
    '[a]({{ x }} "a &copy; `b` c")',
    '[a]({{ x }} "{{ a `b` }}")',
  ])('keeps the title as written in %s', async (markdown) => {
    const { read } = await open(markdown);

    expect(read()).toBe(markdown);
  });

  it.each([
    '[c](&#1{{ "" }}06;avascript:alert(1))',
    '[c](&{{ "" }}#106;avascript:alert(1))',
    '[c](javascript&#5{{ "" }}8;alert(1))',
  ])('unwraps a scheme split by syntax: %s', async (markdown) => {
    const { read } = await open(markdown);

    expect(read()).toBe('c');
  });
});

describe('line breaks in a link title', () => {
  /**
   * Export a link with the given title, in the block the Markdown makes.
   * @param {string} markdown Markdown with a link to `{{ x }}`.
   * @param {string} title New title of the link.
   * @returns {Promise<string>} Markdown.
   */
  const exportWithTitle = async (markdown, title) => {
    const { editor, update, read } = await open(markdown);

    update(() => {
      const nodes = [getRoot()];

      while (nodes.length) {
        const node = /** @type {any} */ (nodes.shift());

        if (isLinkNode(node)) {
          node.setTitle(title);
        }

        nodes.push(...(node.getChildren?.() ?? []));
      }
    });

    return editor.read(read);
  };

  it.each([
    '\r\r<img src=x onerror=alert(1)>',
    '\n___\nb <img src=x onerror=alert(1)>',
    't\nb <img src=x onerror=alert(1)>',
    '{{ "\n\n<img src=x>" }}',
    '{{ "a\n<img src=x>" }}',
    '{{ "a\n___" }}',
  ])('can’t start a block: %j', async (title) => {
    const output = await exportWithTitle('[a]({{ x }})', title);

    expect(output).not.toMatch(/[\r\n][ \t]*(?:[\r\n<_]|$)/);
  });

  it.each(['# [a]({{ x }})', '| h |\n| --- |\n| [a]({{ x }}) |'])(
    'are all gone in %j',
    async (markdown) => {
      const lines = markdown.split('\n').length;

      expect((await exportWithTitle(markdown, 't\nb {{ c\nd }}')).split('\n')).toHaveLength(lines);
    },
  );
});

describe('character references in the syntax of a title', () => {
  it.each([liquidLinksSyntax, liquidSyntax])('are kept as written: %s', async (syntax) => {
    const markdown = `[a](/b "{{ y | replace: '&#10;', '' }}")`;
    const { read } = await open(markdown, syntax);

    expect(read()).toBe(markdown);
  });
});

describe('a line that would make a table', () => {
  it.each(['-|-', '|-|', ':--', '--- | ---', ' :-:'])('is escaped in text: %s', async (row) => {
    const { update, read } = await open('a | b');

    update(() => {
      const paragraph = /** @type {any} */ (getRoot().getFirstChild());

      paragraph.append(createLineBreakNode(), createTextNode(row.trim()));
    });

    expect(read()).toMatch(/\n\\[|:-]/);
  });

  it.each([
    '| a | b |\n| --- | :---: |\n| 1 | 2 |',
    '> | a | b |\n> | - | :-: |\n> | 1 | 2 |',
    '- item\n\n  | a | b |\n  | - | :-: |\n  | 1 | 2 |',
    'a | b\n-|-\n1 | 2',
  ])('isn’t escaped in a table of the value: %j', async (markdown) => {
    const { read } = await open(markdown);
    const output = read();

    expect(output).not.toContain('\\');
    expect((await open(output)).read()).toBe(output);
  });
});

describe('backticks in a link title', () => {
  it.each([
    '[a]({{ x }} "t\\`") and `z` end',
    '[a]({{ x }} "a `b` c") d',
    '[a]({{ x }} "``a` b``") d',
  ])('keep the link over saves: %s', async (markdown) => {
    const first = (await open(markdown)).read();
    const second = await open(first);

    expect(second.read()).toBe(first);
    expect(first).toContain('[a]({{ x }}');
  });
});

describe('a line break in the syntax of a title that can’t be kept', () => {
  it('becomes a space', async () => {
    const { read } = await open('[a](/b "{{ a\n| upcase }}")', liquidSyntax);

    expect(read()).toBe('[a](/b "{{ a | upcase }}")');
  });
});

describe('a link title outside its link', () => {
  it.each([
    ['in Markdown', undefined],
    ['with a syntax', liquidSyntax],
    ['with a syntax that reads links', liquidLinksSyntax],
  ])('has nothing that starts HTML or a link %s', async (_label, syntax) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', syntax });
    const title = 'x | <img src=x onerror=alert(1)> [y](javascript:z)';

    await convertMarkdownToLexical(editor, '[a](/b "t")', enabledTransformers);
    editor.update(
      () => {
        /** @type {any} */ (getRoot().getFirstDescendant()).getParent().setTitle(title);
      },
      { discrete: true },
    );

    const output = editor.read(() => exportMarkdown(enabledTransformers));

    expect(output).toBe('[a](/b "x | \\<img src=x onerror=alert(1)> \\[y](javascript:z)")');

    await convertMarkdownToLexical(editor, output, enabledTransformers);
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(output);
  });

  it('has its backticks counted without those in syntax', async () => {
    const { read } = await open('[a]({{ x }} "{{ \\"`\\" }} \\`")');
    const output = read();

    expect((await open(output)).read()).toBe(output);
    expect(output).toContain('[a]({{ x }}');
  });
});

describe('an indented line that would make a table', () => {
  it('is escaped after a tab', async () => {
    const { update, read } = await open('a | b');

    update(() => {
      const paragraph = /** @type {any} */ (getRoot().getFirstChild());

      paragraph.append(createLineBreakNode(), createTabNode(), createTextNode('-|-'));
    });

    expect(read()).toContain('\\-|-');
  });
});

describe('a format Markdown has no syntax for', () => {
  it('is removed from the text, which it would split', async () => {
    const { update, read, editor } = await open('a');

    registerGuards(editor, { format: 'markdown', enabledButtons: [] });
    update(() => {
      /** @type {any} */ (getRoot().getFirstDescendant()).toggleFormat('subscript');
    });

    expect(
      editor.read(() => /** @type {any} */ (getRoot().getFirstDescendant()).hasFormat('subscript')),
    ).toBe(false);
    expect(read()).toBe('a');
  });
});

describe('a title with a backtick', () => {
  it.each([undefined, liquidSyntax])('doesn’t gain backslashes on each save', async (syntax) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', syntax });
    const markdown = '[a](/b "x \\` \\<y> \\[z]")';

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(markdown);
  });
});
