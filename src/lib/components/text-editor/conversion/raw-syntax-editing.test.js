// @vitest-environment happy-dom

import {
  $insertDataTransferForRichText as insertDataTransferForRichText,
  $insertGeneratedNodes as insertGeneratedNodes,
} from '@lexical/clipboard';
import {
  $getRoot as getRoot,
  $getSelection as getSelection,
  $parseSerializedNode as parseSerializedNode,
  COPY_COMMAND,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { registerGuards } from '../editing/guards.js';
import { convertMarkdownToLexical } from './import.js';
import { exportMarkdown } from './update.js';

/**
 * @import { TextNode } from 'lexical';
 */

/**
 * Text to be saved as text.
 */
const HTML = '<img src=x onerror=alert(1)>{alert(2)}';

/**
 * Open an editor with the given Markdown.
 * @param {string} markdown Markdown.
 * @param {'markdown' | 'mdx'} [format] Format.
 * @param {any} [config] Other options of the editor.
 * @returns {Promise<any>} Functions to change and export the content.
 */
const open = async (markdown, format = 'markdown', config = {}) => {
  const { editor, enabledTransformers } = createEditor({ format, ...config });

  registerGuards(editor, { format, enabledButtons: [] });
  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  /**
   * Find the text node with the given text.
   * @param {string} text Text.
   * @returns {TextNode} Node.
   */
  const find = (text) =>
    /** @type {TextNode} */ (
      getRoot()
        .getAllTextNodes()
        .find((node) => node.getTextContent() === text)
    );

  return {
    /**
     * Type over a part of a node, or at the end of it, which edits the node in place.
     * @param {string} text Text of the node.
     * @param {string} typed Text to type.
     * @param {[start: number, end: number]} [range] Part.
     */
    type: (text, typed, range = [text.length, text.length]) => {
      editor.update(
        () => {
          find(text).spliceText(range[0], range[1] - range[0], typed);
        },
        { discrete: true },
      );
    },
    /**
     * Copy a node as Lexical does.
     * @param {string} text Text of the node.
     * @returns {any} Serialized node.
     */
    copy: (text) => {
      editor.update(
        () => {
          find(text).select(0, text.length);
          editor.dispatchCommand(
            COPY_COMMAND,
            new ClipboardEvent('copy', { clipboardData: new DataTransfer() }),
          );
        },
        { discrete: true },
      );

      return editor.read(() => find(text).exportJSON());
    },
    /**
     * Paste plain text over a part of a node, or at the end of it, as Lexical does.
     * @param {string} text Text of the node.
     * @param {string} pasted Text to paste.
     * @param {[start: number, end: number]} [range] Part.
     */
    pasteText: (text, pasted, range = [text.length, text.length]) => {
      editor.update(
        () => {
          insertDataTransferForRichText(
            /** @type {any} */ ({
              /**
               * Get the clipboard data.
               * @param {string} type Type.
               * @returns {string} Data.
               */
              getData: (type) => (type === 'text/plain' ? pasted : ''),
              types: ['text/plain'],
            }),
            find(text).select(...range),
            editor,
          );
        },
        { discrete: true },
      );
    },
    /**
     * Paste nodes as Lexical does.
     * @param {any[]} nodes Serialized nodes.
     * @param {string | number} [place] Text whose first node the nodes are pasted after, or child
     * index in the first block. The end by default.
     */
    paste: (nodes, place) => {
      editor.update(
        () => {
          if (typeof place === 'string') {
            getRoot()
              .getAllTextNodes()
              .find((node) => node.getTextContent().startsWith(place))
              ?.selectEnd();
          } else if (typeof place === 'number') {
            /** @type {any} */ (getRoot().getFirstChild()).select(place, place);
          } else {
            getRoot().selectEnd();
          }

          insertGeneratedNodes(
            editor,
            nodes.map((node) => parseSerializedNode(node)),
            /** @type {any} */ (getSelection()),
          );
        },
        { discrete: true },
      );
    },
    /**
     * Export the content.
     * @returns {string} Markdown.
     */
    read: () => editor.read(() => exportMarkdown(enabledTransformers)),
  };
};

afterEach(() => {
  disposeEditors();
});

describe('Text typed right after raw syntax in Markdown', () => {
  it.each([
    [' # x', ' #'],
    [' > x', ' >'],
    [' 1) x', ' 1)'],
    ['a <b>c</b> d', '<b>'],
    ['a <https://b.co> c', '<https://b.co>'],
    ['<div>\nq\n</div>', 'q'],
    ['x &copy; y', '&copy;'],
    ['[a]: https://b.co', '[a]: https://b.co'],
  ])('has its HTML escaped: %j', async (markdown, text) => {
    const { type, read } = await open(markdown);

    type(text, HTML);

    // With HTML in the document, the text could be within a tag, where the equal sign matters
    const hasTag = /<\/?[a-z]+>/.test(markdown);
    const escaped = HTML.replace('<', '&#60;').replace('=alert', hasTag ? '&#61;alert' : '=alert');

    expect(read()).toBe(markdown.replace(text, `${text}${escaped}`));
  });

  it('has an unsafe or unfinished link or tag escaped', async () => {
    const { type, read } = await open(' # x');

    type(' #', '[a](javascript:alert(1))');
    expect(read()).toBe(' #[a]&#40;javascript:alert(1)) x');

    const other = await open(' #<b>');

    other.type(' #', '<');
    expect(other.read()).toBe(' #&#60;<b>');
  });

  it('is otherwise raw syntax, as is an edited tag', async () => {
    const marker = await open(' 1) x');

    marker.type(' 1)', '2', [1, 2]);
    expect(marker.read()).toBe(' 2) x');

    const tag = await open('a <b title="x">c</b>');

    tag.type('<b title="x">', 'y', [10, 11]);
    expect(tag.read()).toBe('a <b title="y">c</b>');

    const autolink = await open('a <https://b.co>');

    autolink.type('<https://b.co>', 'javascript', [1, 6]);
    expect(autolink.read()).toBe('a &#60;javascript://b.co>');
  });
});

describe('Text around the raw syntax in Markdown', () => {
  it('has a tag that goes on in the next node escaped', async () => {
    const { pasteText, read } = await open('a <br>');

    pasteText('<br>', '<b\tonmouseover="alert(1)">x');
    expect(read()).toBe('a <br>&#60;b\tonmouseover="alert(1)">x');

    const block = await open('<div\n  class="a">\nq\n</div>');

    block.pasteText('<div', '<div\tonmouseover="alert(1)">');
    expect(block.read()).not.toContain('<div\t');
    expect(block.read()).not.toContain('<div<');
  });

  it('is only left out in a single code span', async () => {
    const config = { enabledButtons: ['bold'] };
    const { type, read } = await open('a `x` b', 'markdown', config);

    type('`x`', '<img src=x onerror=alert(1)>`y`');
    expect(read()).toBe('a `x`&#60;img src=x onerror=alert(1)>&#96;y&#96; b');

    const edited = await open('a ``x ` y`` b', 'markdown', config);

    edited.type('``x ` y``', '<b>', [2, 3]);
    expect(edited.read()).toBe('a ``<b> ` y`` b');
  });

  it.each([
    ['<script>\nif (a<b) x();\n\ny();\n</script>', 'if (a<b) x();', ' if (c<d) y();'],
    ['<script>\nif (a<b) x();\n\ny();\n</script>', 'y();', ' if (c<d) y();'],
    ['<div>\n<STYLE media="print">\na>b{}\n</STYLE>\n</div>', 'a>b{}', ' /* <x> */'],
  ])('is left out in a script and a style sheet: %j', async (markdown, text, typed) => {
    const { type, read } = await open(markdown);

    type(text, typed);
    expect(read()).toBe(markdown.replace(text, `${text}${typed}`));
  });

  it.each([
    ['<script>\nx();\n</script>\n<p>\nq\n</p>', 'q', '<img src=x>'],
    ['<script>\nx();\n</script>', 'x();', '</script><img src=x>'],
    ['<script>\nx();\n</script>', '</script>', '<img src=x>'],
    ['<script-a>\nx();\n</script-a>', 'x();', '<img src=x>'],
    ['a <!-- no <script> here --> b <b>c</b>', '<b>', '<img src=x>'],
    ['<!--\n<script>\n-->\n<p>\nq\n</p>', 'q', '<img src=x>'],
    ['<div title="<script>">\nq\n</div>', 'q', '<img src=x>'],
    ['<div\n  title="\n<script>\n">\nq\n</div>', 'q', '<img src=x>'],
    ['<textarea>\n<script>\n</textarea>\n<p>\nq\n</p>', 'q', '<img src=x>'],
    ['<select>\n<style>\nq\n</style>\n</select>', 'q', '<img src=x>'],
    ['<svg>\n<style>\n.a{}\n</style>\n</svg>', '.a{}', '<img src=x>'],
    ['<script src="a.js"></script>\nq\n<hr>', 'q', '<img src=x>'],
  ])('is escaped outside of a script: %j', async (markdown, text, typed) => {
    const { type, read } = await open(markdown);

    type(text, typed);
    expect(read()).toBe(markdown.replace(text, `${text}${typed.replaceAll('<', '&#60;')}`));
  });

  it.each([
    ['<div>\nx <\n</div>', 'x <', 'img src=x>', 'x &#60;img src=x>'],
    ['<div>\nx <\n</div>', 'x <', ' y', 'x < y'],
    ['<div>\nx \\<\n</div>', 'x \\<', '!--', 'x \\&#60;!--'],
    ['<script>\na<\nb\n</script>', 'a<', '/script>', 'a&#60;/script>'],
    ['<script>\na<\nb\n</script>', 'a<', 'c', 'a<c'],
  ])('is escaped after a `<` at the end of a line of %j', async (markdown, line, text, saved) => {
    const pasted = await open(markdown);
    const typed = await open(markdown);

    pasted.pasteText(line, text);
    expect(pasted.read()).toBe(markdown.replace(line, saved));
    typed.type(line, text);
    expect(typed.read()).toBe(markdown.replace(line, saved));
  });

  it('is escaped in place of the address of an autolink', async () => {
    const { pasteText, read } = await open('a <https://b.co> c');

    pasteText('<https://b.co>', 'img src=x', [1, 13]);
    expect(read()).toBe('a &#60;img src=x> c');
  });

  it('is escaped if the script is no longer one, or only mentioned', async () => {
    const { type, read } = await open('<script>\nx();\n</script>');

    type('<script>', '<div>', [0, 8]);
    type('x();', '<img src=x>');
    expect(read()).toContain('x();&#60;img');

    const code = await open('a `<script>` b <b>c</b>', 'markdown', { enabledButtons: ['bold'] });

    code.type('<b>', '<img src=x>');
    expect(code.read()).toBe('a `<script>` b <b>&#60;img src=x>c</b>');
  });
});

describe('Code in an HTML block', () => {
  const html = '<img src=x onerror=alert(1)>';

  /**
   * Create serialized inline code.
   * @param {string} text Text.
   * @returns {any} Serialized node.
   */
  const inlineCode = (text) => ({
    type: 'text',
    text,
    detail: 0,
    format: 16,
    mode: 'normal',
    style: '',
    version: 1,
  });

  /**
   * Create a serialized block.
   * @param {string} type Type.
   * @param {...any} children Serialized nodes.
   * @returns {any} Serialized node.
   */
  const block = (type, ...children) => ({
    type,
    children,
    direction: null,
    format: '',
    indent: 0,
    version: 1,
  });

  const lineBreak = { type: 'linebreak', version: 1 };

  it.each([
    ['a tag on a line of its own', 'a <br>', '<br>', html, `<br>\n\`&#60;${html.slice(1)}\``],
    ['whitespace around the code', 'a <br>', '<br>', `\t${html}\t`, `<br>\n\`\` \t&#60;`],
  ])('is saved as text after %s', async (_label, markdown, text, code, expected) => {
    const { copy, paste, read } = await open(markdown);
    const tag = copy(text);

    paste([
      block('paragraph', inlineCode('a')),
      block('paragraph', tag, lineBreak, inlineCode(code)),
    ]);
    expect(read()).toContain(expected);
    expect(read()).not.toContain('<img');
  });

  it('is saved as text in a list and over blank lines', async () => {
    const { copy, paste, read } = await open('<pre>\na\n</pre>\n\n- <div>');
    const [pre, div] = [copy('<pre>'), copy('<div>')];

    paste([lineBreak, inlineCode(html)]);
    expect(read()).toContain('`&#60;img');

    paste([
      block('paragraph', inlineCode('a')),
      block('paragraph', pre),
      block('code', { ...inlineCode(`</pre>\n${html}`), format: 0 }),
      block('paragraph', div),
    ]);
    expect(read()).toContain('```plain\n&#60;/pre>\n&#60;img');
    expect(read()).not.toContain('<img');
  });

  it('is saved as is anywhere else', async () => {
    const markdown = 'a <br> `<b>`\n\n<div>\nq\n</div>\n\n```plain\n<b>\n```\n\n- `` <`b> ``';
    const { type, read } = await open(markdown);

    expect(read()).toBe(markdown);
    type('<b>', 'c', [1, 2]);
    expect(read()).toBe(markdown.replace('`<b>`', '`<c>`'));

    const mdx = await open('<div>\n`<b>`\n</div>', 'mdx');

    expect(mdx.read()).toBe('<div>\n`<b>`\n</div>');
  });

  it('is escaped next to a backtick in raw syntax', async () => {
    const { copy, paste, read } = await open('<div>\nq `\n</div>');
    const text = copy('q `');

    paste([block('paragraph', inlineCode('a')), block('paragraph', text, inlineCode(html))]);
    expect(read()).toContain('q ``&#60;img');
  });
});

describe('Pasted Lexical data that claims to be raw syntax', () => {
  it.each(
    /** @type {['markdown' | 'mdx', string, string][]} */ ([
      ['markdown', ' > x', ' >'],
      ['markdown', 'a <b>c</b> d', '<b>'],
      ['mdx', ' > x', ' >'],
      ['mdx', 'a <b>c</b> d', '<b>'],
      ['mdx', 'a {b} c', '{b}'],
    ]),
  )('is escaped in %s unless it’s from an editor: %j', async (format, markdown, text) => {
    const { copy, paste, read } = await open(markdown, format);
    const node = copy(text);

    expect(node.$?.suiRawSyntax).toBeTruthy();
    paste([{ ...node, text: HTML }]);

    expect(read()).toContain('img src=x');
    expect(read()).not.toMatch(/(?<!\\)<img/);

    // Nested in a block
    paste([
      {
        type: 'paragraph',
        children: [{ ...node, text: HTML }],
        direction: null,
        format: '',
        indent: 0,
        version: 1,
      },
    ]);
    expect(read()).not.toMatch(/(?<!\\)<img/);
  });

  it('is kept as is if it’s from an editor', async () => {
    const { copy, paste, read } = await open('a <b title="x">c</b>');

    paste([copy('<b title="x">')]);
    expect(read()).toBe('a <b title="x">c</b><b title="x">');
  });

  it('is kept as is if it has been edited in an editor', async () => {
    const { type, copy, paste, read } = await open('a <b title="x">c</b>');

    type('<b title="x">', 'y', [10, 11]);
    paste([copy('<b title="y">')]);
    expect(read()).toBe('a <b title="y">c</b><b title="y">');

    // Lexical merges the nodes
    const single = await open('<b title="x">');

    single.type('<b title="x">', 'y', [10, 11]);
    single.paste([single.copy('<b title="y">')]);
    expect(single.read()).toBe('<b title="y"><b title="y">');
  });

  it('is escaped if it’s a part of raw syntax', async () => {
    const { copy, paste, read } = await open('a <br>');
    const tag = copy('<br>');
    const text = { ...tag, $: undefined };

    paste([
      { ...tag, text: '<' },
      { ...text, text: 'img src=x>' },
      { ...tag, mode: 'token', text: '<' },
      { ...text, text: 'script>' },
    ]);
    expect(read()).toBe('a <br>&#60;img src=x>&#60;script>');

    const mdx = await open('a <br /> {/* b */}', 'mdx');
    const [node, expression] = [mdx.copy('<br />'), mdx.copy('{/* b */}')];

    mdx.paste([
      { ...expression, text: '{' },
      { ...text, text: 'alert(1)' },
      { ...expression, text: '}' },
      { ...node, text: '<' },
      { ...text, text: 'b>' },
    ]);
    expect(mdx.read()).toBe('a <br /> {/* b */}\\{alert(1)\\}\\<b>');
  });

  it('is escaped if it’s a tag that goes on in ordinary text', async () => {
    const { copy, paste, read } = await open('<div\n  class="a">\nq\n</div>');
    const [start, end] = [copy('<div'), copy('  class="a">')];
    const text = { ...start, $: undefined, text: ' onmouseover="alert(1)">' };
    const lineBreak = { type: 'linebreak', version: 1 };

    paste([lineBreak, lineBreak, start, lineBreak, end]);
    expect(read()).toBe('<div\n  class="a">\nq\n</div>\n\n<div\n  class="a">');

    paste([lineBreak, start, text]);
    expect(read()).not.toContain('<div onmouseover');

    paste([lineBreak, start, copy('q'), text, start]);
    expect(read().match(/(?<!\\)<div/g)).toHaveLength(2);
  });

  it('is escaped if a quote in it is still open, even after a `>`', async () => {
    const { copy, paste, read } = await open(
      '<div title="a > b"\n  title="c\n  d">\nq<br>\n</div>',
    );

    const [start, quote] = [copy('<div title="a > b"'), copy('  title="c')];
    const text = { ...start, $: undefined, text: '" onmouseover="alert(1)">' };
    const lineBreak = { type: 'linebreak', version: 1 };

    paste([lineBreak, start, text, lineBreak, start, quote, copy('q<br>'), text]);
    expect(read().match(/(?<!\\)<div/g)).toHaveLength(1);
  });

  it('is escaped if it’s a script around ordinary text', async () => {
    const markdown = '<script>\nx(a<b);\n</script>';
    const { copy, paste, read } = await open(markdown);
    const [start, line, end] = [copy('<script>'), copy('x(a<b);'), copy('</script>')];
    const lineBreak = { type: 'linebreak', version: 1 };

    paste([lineBreak, start, lineBreak, line, lineBreak, end]);
    expect(read()).toBe(`${markdown}\n${markdown}`);
    paste([lineBreak, start, { ...start, $: undefined, text: 'alert(1)' }, end]);
    expect(read().match(/(?<!\\)<script/g)).toHaveLength(2);
  });

  it('is kept as is if it’s a line of a script pasted in a script', async () => {
    const { copy, paste, read } = await open('<script>\nif (a<b) x();\ny();\n\n</script>');
    const line = copy('if (a<b) x();');

    // On the blank line
    paste([line], 6);
    expect(read()).toBe('<script>\nif (a<b) x();\ny();\nif (a<b) x();\n</script>');
    paste([line], 'y();');
    expect(read()).toContain('\ny();if (a<b) x();\nif (a<b) x();\n</script>');

    paste([line, { ...copy('</script>') }, { ...line, $: undefined, text: '<img src=x>' }], 'y();');
    expect(read()).not.toContain('<img');
  });

  it('is kept as is if it’s complete with a `<` in it', async () => {
    const { copy, paste, read } = await open('a {b <c} d', 'mdx');

    paste([copy('{b <c}'), { ...copy(' d'), text: ' e' }]);
    expect(read()).toBe('a {b <c} d{b <c} e');

    const code = await open('a `b <c` d', 'markdown', { enabledButtons: ['bold'] });

    code.paste([code.copy('`b <c`'), { ...code.copy(' d'), text: ' e' }]);
    expect(code.read()).toBe('a `b <c` d`b <c` e');
  });

  it('is escaped if it claims to be an escaped character', async () => {
    const { copy, paste, read } = await open('a', 'mdx');

    paste([{ ...copy('a'), type: 'sui-escaped-char', mode: 'token', text: `b${HTML}` }]);
    expect(read()).toBe('ab\\<img src=x onerror=alert(1)>\\{alert(2)\\}');
  });
});
