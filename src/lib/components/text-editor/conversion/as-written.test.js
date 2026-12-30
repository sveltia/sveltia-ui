// @vitest-environment happy-dom

import { $createCodeNode as createCodeNode, $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $isListItemNode as isListItemNode, $isListNode as isListNode } from '@lexical/list';
import { $createHeadingNode as createHeadingNode } from '@lexical/rich-text';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { registerLinkCommands } from '../editing/link.js';
import {
  convertHtmlToLexical,
  convertMarkdownToLexical,
  $importMarkdown,
  prepareMarkdown,
} from './import.js';
import { hideTagsInLinks } from './markdown/hidden-tags.js';
import { getAllNodes } from './nodes.js';
import { $fixPastedFence } from './transformers/code.js';
import { withExportCache } from './transformers/export-cache.js';
import { fitInlineSource } from './transformers/syntax-escape.js';
import { $createSyntaxNode as createSyntaxNode } from './transformers/syntax-node.js';
import { exportMarkdown } from './update.js';

/**
 * @import { CodeNode } from '@lexical/code-core';
 * @import { LinkNode } from '@lexical/link';
 * @import { ElementNode, TextNode } from 'lexical';
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

/**
 * Content that isn’t edited has to be saved as it was written, even if there’s another way to write
 * it, as a site can depend on it.
 */

disableCodeHighlighter();
afterEach(disposeEditors);

/**
 * Import the given Markdown, change the content, and export it.
 * @param {string} markdown Markdown.
 * @param {() => void} [edit] Function to change the content.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (markdown, edit = () => undefined, config = {}) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown', ...config });

  registerLinkCommands(editor);
  await convertMarkdownToLexical(editor, markdown, enabledTransformers);
  editor.update(edit, { discrete: true });

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Find a text node.
 * @param {string} text Text in it.
 * @returns {TextNode} Node.
 */
const $findText = (text) =>
  /** @type {TextNode} */ (
    getRoot()
      .getAllTextNodes()
      .find((node) => node.getTextContent().includes(text))
  );

/**
 * Find the first link.
 * @returns {LinkNode} Node.
 */
const $findLink = () =>
  /** @type {LinkNode} */ (
    getRoot()
      .getAllTextNodes()
      .map((node) => node.getParent())
      .find(isLinkNode)
  );

/**
 * Find the first code block.
 * @returns {CodeNode} Node.
 */
const $findCode = () => /** @type {CodeNode} */ (getRoot().getChildren().find(isCodeNode));
/**
 * Regular expression to match a link that runs a script.
 */
const LIVE_LINK_REGEX = /(?<!\\)\]\(javascript/;

describe('Attribute lists', () => {
  it.each([
    'a\n{: .b}',
    '## a\n{: .no_toc .b }\n\n1. c\n{:toc}',
    '> a\n{: .b }',
    '> a\n>\n> b\n{: .c }\nd',
    '> a\n> {: .b}',
    '{: .a }\n> b',
    '| a |\n| --- |\n| b |\n{: .c }',
    '```js\na\n```\n{: .b c="d" }',
    '***\n{: .a }',
    '{: .a}\n\nb',
    '[a](b){: target="_blank" } c',
    '*a*{: title="*b*" }'.replace('*a*', '_a_'),
    '```\n{: .a}\nb\n```',
  ])('are kept where they are: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each(
    /** @type {[string, string, () => void, string][]} */ ([
      [
        'its block is removed',
        'a\n\n> b\n{: .c}',
        () => getRoot().getChildAtIndex(1)?.remove(),
        'a\n\n{: .c}',
      ],
      [
        'the block after it is removed',
        '{: .a}\n> b\n\nc',
        () => getRoot().getChildAtIndex(1)?.remove(),
        '{: .a}\n\nc',
      ],
      [
        'a paragraph is added in between',
        '> a\n{: .b}',
        () => {
          getRoot()
            .getFirstChildOrThrow()
            .insertAfter(createParagraphNode().append(createTextNode('c')));
        },
        '> a\n\nc\n\n{: .b}',
      ],
    ]),
  )('don’t move to another block when %s', async (_label, markdown, edit, result) => {
    await expect(convert(markdown, edit)).resolves.toBe(result);
  });

  it('stay with a block that is turned into another type', async () => {
    await expect(
      convert('## a\n{: .b}', () => {
        const heading = /** @type {ElementNode} */ (getRoot().getFirstChildOrThrow());

        heading.replace(createHeadingNode('h3'), true);
      }),
    ).resolves.toBe('### a\n{: .b}');
  });

  it('are attached in a copy as well', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });
    const markdown = '> a\n{: .b}\n\n{: .c}\n> d';

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    editor.setEditorState(editor.parseEditorState(JSON.stringify(editor.getEditorState())));
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(markdown);
  });

  it('can’t get a script while edited', async () => {
    await expect(
      convert('a\n{: .b}', () => {
        $findText('.b').setTextContent('{: .b onclick="c"}');
      }),
    ).resolves.not.toMatch(/^\{:/m);
  });
});

describe('Links', () => {
  it.each([
    '[a](b \'c "d"\')',
    '[a](b (c))',
    '[a](<b c> "d")',
    '[a](<b>)',
    '[a](b&c.md)',
    '[a](b?c=1&amp;d=2)',
    '[a](b\\_c "d\\"e")',
    '[a](b "c\nd")',
    '![](a.png) [](#b)',
    '[a](ftp://b.c/d) [e](slack://channel?id=1) [f](geo:1,2)',
    'https://a.b/c_ d (www.e.f/g_',
    // Markers in a destination aren’t paired with those outside it
    '[a](https://e.com/b)*c* d',
    '[a](/~a/) and [b](/~b/)',
    '[a](/b$$c) [d](/e$$f)',
    'https://a.b/~c/ and https://a.b/~d/',
    'https://a.b/c_ and http://a.b/_d',
    '[a](b "[c") d',
    '[a](my file.pdf) b',
  ])('are kept as written: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('are written again once they’re changed', async () => {
    await expect(convert("[a](b 'c')", () => $findLink().setURL('d'))).resolves.toBe('[a](d "c")');
    await expect(convert("[a](b 'c')", () => $findLink().setTitle('d'))).resolves.toBe(
      '[a](b "d")',
    );
    await expect(convert("[a](b 'c')", () => $findText('a').setTextContent('d'))).resolves.toBe(
      "[d](b 'c')",
    );
  });

  it('are removed if they run a script', async () => {
    await expect(convert('[a](javascript:b) [c](DATA:d)')).resolves.toBe('a c');
    await expect(convert('![](javascript:b)')).resolves.not.toMatch(LIVE_LINK_REGEX);
  });

  it('keep any harmless scheme in HTML as well', async () => {
    const { editor } = createEditor({ format: 'html' });

    registerLinkCommands(editor);
    await convertHtmlToLexical(editor, '<p><a href="ftp://a.b">c</a></p>');
    expect(editor.read(() => $findLink().getURL())).toBe('ftp://a.b');
  });

  it('keep how they were written in a copy', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, "[a](b 'c')", enabledTransformers);

    const json = JSON.stringify(editor.getEditorState());

    editor.setEditorState(editor.parseEditorState(json));
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe("[a](b 'c')");
    // One that no editor has written isn’t trusted
    editor.setEditorState(editor.parseEditorState(json.replace("(b 'c')", '(b) <img>')));
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe('[a](b "c")');
  });
});

describe('Code blocks', () => {
  it.each([
    '~~~\na\n~~~',
    '~~~~ruby\n~~~\n~~~~',
    '~~~ {.ruby}\na\n~~~',
    '~~~`a`\nb\n~~~',
    '```{r, echo=FALSE}\na\n```',
    '``` js\na\n```',
    '```js {1,3} title="a.js"\nb\n```',
    '1. a\n\n   ```sh\n   b\n   ```\n\n2. c',
    '- a\n\n  ```js\n  b\n\n  c\n  ```\n\n  d',
  ])('are kept as written: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('have a tilde fence if a new one could be read as Markdown', async () => {
    /**
     * Export a new code block.
     * @param {string} code Code.
     * @returns {Promise<string>} Markdown.
     */
    const create = (code) =>
      convert('', () => {
        getRoot()
          .clear()
          .append(createCodeNode('js').append(createTextNode(code)));
      });

    await expect(create('a\n\n<b onclick="c">')).resolves.toMatch(/^~~~js\n/);
    await expect(create('a\n\n[b](javascript:c)')).resolves.toMatch(/^~~~js\n/);
    await expect(create('a\n\nb < c')).resolves.toMatch(/^```js\n/);
    await expect(create('a\n<b onclick="c">')).resolves.toMatch(/^```js\n/);
  });

  it('have a tilde fence if a pasted one could be read as Markdown', async () => {
    /**
     * Export a code block as if it were pasted.
     * @param {string} markdown Markdown.
     * @returns {Promise<string>} Markdown.
     */
    const paste = (markdown) => convert(markdown, () => $fixPastedFence($findCode()));

    await expect(paste('````js\na\n\n<b>\n````')).resolves.toBe('~~~~js\na\n\n<b>\n~~~~');
    await expect(paste('```js\na\n\nb\n```')).resolves.toBe('```js\na\n\nb\n```');
  });

  it('stay as written in a copy', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });
    const markdown = '~~~ {.a}\nb\n~~~\n\n* * *';

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    editor.setEditorState(editor.parseEditorState(JSON.stringify(editor.getEditorState())));
    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(markdown);
  });

  it('get a longer fence if the code needs one', async () => {
    await expect(
      convert('~~~a\nb\n~~~', () => {
        $findCode().clear().append(createTextNode('~~~~'));
      }),
    ).resolves.toBe('~~~~~a\n~~~~\n~~~~~');
  });

  it('get another language', async () => {
    await expect(convert('``` js b\nc\n```', () => $findCode().setLanguage('ts'))).resolves.toMatch(
      /^``` ?ts\b/,
    );
  });
});

describe('Lists and lines', () => {
  it.each([
    'a in\n1945. It was\nb',
    'a\n2) b',
    '- 1. a',
    '- 1. a\n- b',
    '* * *',
    '- - -\n\n* * *\n\n_ _ _\n\n*****',
    '- a\n    1. b\n    2. c',
    '- a\n    - b\n\n      ```\n      c\n      ```\n\n    - d',
    '- a\n    - b\n\n      c\n      d\n\n    e',
    '- a\n    - b\n\n      ```\n      c\n      ```\n\n    - d\n\n      ```\n      e\n      ```',
    '- a\n    - b\n\n      c\n\n    - d',
    '- a\n\n  b\n\n- c',
    '* a\n  b\n* c\n  d',
    '- a\n    - b [x]\n\n      [x]: https://e.com/a_b_c',
    '- a\n    - b\n\n      | a |\n      |---|\n      | c |',
    '- a\n    - b\n\n\t\t| a |\n\t\t|---|\n\t\t| c |',
    '1. a\n\n   ```\n   b\n   ```\n\n2. c\n    1. d\n\n       e\n\n    2. f\n3. g',
    '5. a\n    1. b\n    2. c\n6. d',
    '> 1. a\n>    - b\n>\n>      ```\n>      c_d\n>      ```',
    '1. 1. x\n\n     **b** `c`',
    '- 1. x\n\n    ```js\n    a_b\n    ```',
    '1. Install:\n\n       npm i\n\n   Then configure:\n\n   ```js\n   export default {};\n   ```\n\n2. Run',
    'Text[^1].\n\n[^1]: The note.\n\n    More of the note.\n\n    - list in note\n\nd',
    '[^1]: a\n\n    1. b\n    2. c',
    'Term\n: def\n\n    - a\n    - b',
    '[^1]: A long note.\n\n    ```js\n    const x = 1;\n    ```\n\nd',
    '[^1]: a\n\n    - b\n\n      ```\n      c\n      ```',
    '- \\[x] not a task',
    '- [x]**a**',
    '- \\[x] **a**',
    'Some paragraph that wraps\n    - with a hanging dash',
    'Some paragraph\n    1. a\n    b',
    '- a\n    - b\n\n\t\t| x |\n\t\t|---|\n\t\t| y |',
    '- a\n\n    > b\n\n    # c',
    '100. a\n     - b\n\n       c',
  ])('are kept as written: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each([
    // A block in a nested item stays in it, and so do the items after it
    [
      '- a\n  - b\n\n    ```\n    c\n      d\n    ```\n\n  - e\n- f',
      '- a\n    - b\n\n      ```\n      c\n        d\n      ```\n\n    - e\n- f',
    ],
    ['- a\n  - b\n\n    c', '- a\n    - b\n\n      c'],
    ['- a\n  - b\n\n    c\n\n```\nd\n```', '- a\n    - b\n\n      c\n\n```\nd\n```'],
    ['1. a\n   - b\n\n     c\n\n   d', '1. a\n    - b\n\n      c\n\n   d'],
    ['- a\n  - b\n\n    c\n\nd', '- a\n    - b\n\n      c\n\nd'],
    ['- a\n  - b\n\n    c\n\n***', '- a\n    - b\n\n      c\n\n***'],
    // A fence right after the text, or after a line that goes on in the paragraph
    [
      '1. a\n   - b:\n     ```sh\n     c\n     ```\n   - d\n2. e',
      '1. a\n    - b:\n\n      ```sh\n      c\n      ```\n\n    - d\n\n2. e',
    ],
    [
      '- a\n  - b\nlazy\n\n    ```\n    x\n    ```\n  - c',
      '- a\n    - b\nlazy\n\n      ```\n      x\n      ```\n\n    - c',
    ],
    ['* a\n\n  * b\n    c\n\n    d\n\n* e', '* a\n    * b\n    c\n\n      d\n\n* e'],
    ['- a\n  - b\n    > c\n\n    d', '- a\n    - b\n      > c\n\n      d'],
    ['-\n  - b\n\n    c', '- \n    - b\n\n      c'],
    [
      '- a\n  - b\n    - c\n      ***\n\n      d',
      '- a\n    - b\n        - c\n          ***\n\n          d',
    ],
    ['- a\n  - - -\n\n  b', '- a\n    - - -\n\n  b'],
    ['   - a\n     - b\n\n       c', '- a\n    - b\n\n       c'],
    ['-\n\n  - b\n\n    c', '- \n- b\n\n    c'],
    ['- a\n  -      b\n\n         c', '- a\n    -      b\n\n           c'],
    ['- a\n  - ```js\n    b\n    ```\n\n    c', '- a\n    - ```js\n      b\n      ```\n\n      c'],
    [
      '- a\n  - ```js\n    *b*\n      _c_\n    ```\n  - d',
      '- a\n    - ```js\n      *b*\n        _c_\n      ```\n    - d',
    ],
    // The code can have tabs
    [
      '- a\n  - b\n\n    ```\n    \tc\n\n    d\n    ```',
      '- a\n    - b\n\n      ```\n      \tc\n\n      d\n      ```',
    ],
    // The numbers take more space once they’re in order
    [
      `${'1. a\n'.repeat(10)}\n   b\n\n   \`\`\`\n   c\n   \`\`\``,
      `${Array.from({ length: 10 }, (_, index) => `${index + 1}. a\n`).join('')}\n    b\n\n    \`\`\`\n    c\n    \`\`\``,
    ],
  ])('keep what’s in a nested item: %j', async (markdown, result) => {
    await expect(convert(markdown)).resolves.toBe(result);
    await expect(convert(result)).resolves.toBe(result);
  });

  it.each([{}, { format: /** @type {const} */ ('mdx') }])(
    'don’t start with a number that was within a paragraph: %j',
    async (config) => {
      await expect(convert('a in\n1945. b', undefined, config)).resolves.toBe('a in\n1945. b');
      await expect(
        convert(
          'a in\n1945. b',
          () => {
            const [text, lineBreak] = /** @type {ElementNode} */ (
              getRoot().getFirstChildOrThrow()
            ).getChildren();

            text.remove();
            lineBreak.remove();
          },
          config,
        ),
      ).resolves.toBe('1945\\. b');
    },
  );

  it('reads a rule before a list', async () => {
    await expect(convert('a\n* * *\n- - -\nb')).resolves.toBe('a\n\n* * *\n\n- - -\n\nb');
    await expect(
      convert('- a\n* * *', () => {
        expect(getRoot().getChildren().filter(isListNode)).toHaveLength(1);
      }),
    ).resolves.toBe('- a\n\n* * *');
  });

  it('indents a tag over lines in a nested list item in MDX', async () => {
    await expect(
      convert('- a\n  - <B>\n    c\n    </B>', undefined, { format: 'mdx' }),
    ).resolves.toBe('- a\n    - <B>\n      c\n      </B>');
  });

  it('joins a line to an item after a blank line', async () => {
    await expect(convert('* a\n  b\n\n* c\n  d')).resolves.toBe('* a\n  b\n* c\n  d');
    await expect(convert('- a\n\n- b\nc')).resolves.toBe('- a\n- b\nc');
    await expect(convert('- [ ] a\n\n- [x] b\n      c')).resolves.toBe('- [ ] a\n- [x] b\n      c');
  });

  it('moves the rest of a list out if the item above it is gone', async () => {
    const markdown = '- a\n  - b\n\n    c\n\n  - d\n- e';

    await expect(
      convert(markdown, () => {
        getRoot().getFirstChildOrThrow().remove();
      }),
    ).resolves.toBe('c\n\n- d\n- e');
    await expect(
      convert(markdown, () => {
        getRoot()
          .getFirstChildOrThrow()
          .insertAfter(createParagraphNode().append(createTextNode('f')));
      }),
    ).resolves.toBe('- a\n    - b\n\nf\n\nc\n\n- d\n- e');
    await expect(
      convert('- a\n  - b\n\n    c\n\n  - d', () => {
        getRoot().getFirstChildOrThrow().remove();
      }),
    ).resolves.toBe('c\n\n- d');
  });

  it('puts an MDX element joined with a heading in the next block', async () => {
    await expect(
      convert(
        '# a\n\n<B c="d">\n  e\n</B>',
        () => {
          const [heading, paragraph] = /** @type {ElementNode[]} */ (getRoot().getChildren());

          heading.append(...paragraph.getChildren());
          paragraph.remove();
        },
        { format: 'mdx' },
      ),
    ).resolves.toBe('# a\n\n<B c="d">\n  e\n</B>');
  });

  it('reads Windows line breaks', async () => {
    await expect(convert('a\r\n\r\n- b\r\n- c\rd')).resolves.toBe('a\n\n- b\n- c\nd');
  });
});

describe('Indented code', () => {
  it.each([
    'a\n\n    def b(*args, **items):\n        return __init__ * 2\n\n    c_\n\nd',
    'a\n\n    ```js\n    b\n    ```\n\nc',
    '\ta *b* <c>\n\td',
    '    - a\n    - b',
    '    [a]: b\n    \\* &amp; `',
    '# a\n\n    *b*',
    '```\n\n    *a*\n```\n\n    b_',
    '~~~~\n~~~\n~~~~\n\n    b_',
    '- a\n\n      *b* c_d\n\n- e',
    '> a\n>\n>     *b* <c>\n>\n>\n>     _d_\n>\n> e',
    'a\n\n    *b*\n\n\n\n    _c_\n\nd',
    '<br>\n\n    *a*',
    '<!-- a -->\n\n    *b*',
    '<div>\n\n    *a*\n\n</p>\n\n    *b*\n\n</div>\n\n    *c*',
    '<p title="a">b</p>\n    *c*',
    '# a\n\n    *b*\n\n    _c_',
    '1. a\n\n    b\n\n        *c*',
    '1) a\n\n        *b*',
    '1. ```sh\n   a *b* c_ <d>\n   ```\n2. ~~~\n   *e*\n\n\n     _f_\n   ~~~\n\n   g\n\n3. h',
    '[a]: b\n\n    *c*',
    '{% highlight ruby %}\ndef hello(*args, **opts)\n  puts "#{a_b}_c"\nend\n{% endhighlight %}',
    '{% highlight ruby %}\n# a\n- b\n```\n{% endhighlight %}\n\nc',
    '> ```\n> *a* <b>\n>\n>   c_\n> ```',
    '> > q\n> >\n> >     *a* <b>',
    '- a\n\n  >     *b* <c>',
    'para\n\n    <script>alert(1)</script> [a](javascript:x)',
    '- {: .x} a\n\n      *b*',
    '{::nomarkdown}\nx\n{:/}\n\n    *a*',
    '<div\n  class="a">\n\ntext\n\n</div>\n\n    *a*',
    '    a\nb\n\n    *c*',
  ])('is kept as written: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each([
    ['a\n    *b*', 'a\n    _b_'],
    // Code can come right after a block
    ['# a\n    *b*', '# a\n\n    *b*'],
    ['```\na\n```\n    *b*', '```\na\n```\n\n    *b*'],
    ['- a\n\n    *b*', '- a\n\n    _b_'],
    ['[^1]: a\n\n    *b*', '[^1]: a\n\n    _b_'],
  ])('is told from a line of another block: %j', async (markdown, result) => {
    await expect(convert(markdown)).resolves.toBe(result);
  });

  it('can’t have a link that runs a script', async () => {
    await expect(convert('    [a](javascript:b)')).resolves.toBe('    [a](javascript:b)');
    // Not every renderer reads it as code
    await expect(convert('# a\n    [a](javascript:b)')).resolves.not.toMatch(LIVE_LINK_REGEX);
  });

  it('is escaped once it’s no longer code', async () => {
    await expect(
      convert('a\n\n    *b* <c>', () => {
        const node = $findText('*b*');

        node.setTextContent(node.getTextContent().trim());
      }),
    ).resolves.toBe('a\n\n\\*b\\* &#60;c>');

    await expect(
      convert('a\n\n    *b*', () => {
        const [first, second] = /** @type {ElementNode[]} */ (getRoot().getChildren());

        first.append(...second.getChildren());
        second.remove();
      }),
    ).resolves.toBe('a    \\*b\\*');
  });

  it('isn’t escaped where it’s edited', async () => {
    await expect(
      convert('a\n\n    *b*\n    _c_', () => {
        const node = $findText('*b*');

        node.setTextContent(`${node.getTextContent()} <d> _e`);
        node.getNextSibling()?.remove();
      }),
    ).resolves.toBe('a\n\n    *b* <d> _e    _c_');

    await expect(
      convert('a\n\n    *b*\n    _c_', () => {
        $findText('*b*').insertAfter(createTextNode(' <d>').setMode('token'));
      }),
    ).resolves.toBe('a\n\n    *b* <d>\n    _c_');
  });

  it('is read by the syntax of the editor', async () => {
    await expect(convert('    {a} *b*', undefined, { format: 'mdx' })).resolves.toContain('_b_');
  });
});

describe('Blocks after a list in a footnote or a definition', () => {
  it.each([
    '[^1]: a\n\n    - b\n\n    c',
    '[^1]: a\n\n    - b\n\n      c\n\n    d\n\ne',
    '[^1]: a\n\n    - b\n\n    > c\n\n    # d',
    ': a\n\n    - b\n    - c\n\n    <br>d',
  ])('stay in it: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });
});

describe('Fences in a code block', () => {
  const tag = '<img src=x onerror=a>';

  it.each([
    // Not a closing fence, as it’s indented too much
    `~~~\n    ~~~\n${tag}\n~~~`,
    `- a\n\n  ~~~\n      ~~~\n  ${tag}\n  ~~~`,
    // The code block isn’t in the item, which can’t start with a blank line
    `- \n\n~~~\n${tag}\n~~~`,
  ])('are kept: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('are kept with a longer fence of backticks', async () => {
    await expect(convert(`\`\`\`\n    \`\`\`\n${tag}\n\`\`\``)).resolves.toBe(
      `\`\`\`\`\n    \`\`\`\n${tag}\n\`\`\`\``,
    );
  });

  it('are kept if the block isn’t closed', async () => {
    await expect(convert(` ~~~\n    ~~~\n${tag}`)).resolves.toBe(`~~~~\n   ~~~\n${tag}\n~~~~`);
    await expect(convert(`- \n\n  ~~~\n${tag}`)).resolves.toBe(`- \n\n~~~\n${tag}\n~~~`);
  });
});

describe('A line with only a full-width space', () => {
  it.each(['\u3000\n\n***', '\u3000\n\n```\na\n```', 'a\n\n\u3000\n\n***'])(
    'can be next to any block: %j',
    async (markdown) => {
      await expect(convert(markdown)).resolves.toBe(markdown);
    },
  );

  it('is text in a list item', async () => {
    const markdown = '  1. a\n  \u3000\n\n\t<img src=x onerror=a>';

    await expect(convert(markdown)).resolves.toBe(markdown);
  });
});

describe('Code in a footnote', () => {
  const markdown = '[^1]: a\n\n    - b\n    1. c\n\n    ```\n    d\n    ```';

  it('stays in it, even after other blocks', async () => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it.each([
    '[^a\\]b]',
    '[^a\\[b]',
    '[^a\\\\]',
    '[^a\\_b]',
    // Only a footnote for some renderers
    '[^a b]',
  ])('stays in it with the label %s', async (label) => {
    const code = `${label}: a\n\n    \`\`\`\n    d\n    \`\`\``;
    const list = `${label}: a\n\n    - b\n    1. c\n\n    \`\`\`\n    d\n    \`\`\``;

    await expect(convert(code)).resolves.toBe(code);
    await expect(convert(list)).resolves.toBe(list);
  });

  it.each(['a[^b\\]c] d', 'a [^b\\[c]', '[^b\\]c]: d', 'a [^b\\] c', 'a [^b\\]'])(
    'has a reference that is kept: %s',
    async (source) => {
      await expect(convert(source)).resolves.toBe(source);
    },
  );

  it('is moved out if the footnote is gone', async () => {
    await expect(
      convert('[^1]: a\n\n    ```\n    d\n    ```', () => {
        getRoot().getFirstChildOrThrow().remove();
      }),
    ).resolves.toBe('```\nd\n```');
  });
});

describe('Code on the line of a nested item in MDX', () => {
  it('is moved along with the item', async () => {
    await expect(
      convert('- a\n  - ```js\n    b\n    ```\n  - c', undefined, { format: 'mdx' }),
    ).resolves.toBe('- a\n    - ```js\n      b\n      ```\n    - c');
  });
});

describe('Code on the line of an item in MDX', () => {
  it.each([
    [' - ```\n   a\n     b\n   ```\n - c', '- ```\n  a\n    b\n  ```\n- c'],
    ['   1. \n      ```\n      a\n      ```', '1. ```\n   a\n   ```'],
    ['*   ```\n    a\n    ```', '*   ```\n    a\n    ```'],
  ])('keeps its indentation: %j', async (markdown, result) => {
    await expect(convert(markdown, undefined, { format: 'mdx' })).resolves.toBe(result);
  });

  it.each([
    ['- a\n- ```\n  b\n    c\n  ```', '- a\n    - ```\n      b\n        c\n      ```'],
    ['1. a\n2. ```\n   b\n     c\n   ```', '1. a\n    1. ```\n       b\n         c\n       ```'],
    // Below text, with lines that look alike, and with text that has to be moved
    [
      '- a\n- b\n  ```\n  }\n    }\n  ```',
      '- a\n    - b\n      ```\n      }\n        }\n      ```',
    ],
    [
      '- a\n- ```\n  b\n  ```\n  c\n  > d',
      '- a\n    - ```\n      b\n      ```\n      c\n      > d',
    ],
    // Less indentation than the content of the item
    ['- a\n- <B\n c="d" />', '- a\n    - <B\n      c="d" />'],
  ])('moves along with the item: %j', async (markdown, result) => {
    /** Move the second item to the next level. */
    const indent = () => {
      getAllNodes(getRoot().getChildren()).filter(isListItemNode)[1].setIndent(1);
    };

    await expect(convert(markdown, indent, { format: 'mdx' })).resolves.toBe(result);
  });

  it('stays in the item with text typed before it', async () => {
    /** Move the second item to the next level, and type text in it. */
    const edit = () => {
      const item = getAllNodes(getRoot().getChildren()).filter(isListItemNode)[1];

      item.getFirstChild()?.insertBefore(createTextNode('b '));
      item.setIndent(1);
    };

    await expect(convert('- a\n- ```\n  c\n  ```', edit, { format: 'mdx' })).resolves.toBe(
      '- a\n    - b \n      ```\n      c\n      ```',
    );
  });
});

describe('Blocks that aren’t closed or are indented too little', () => {
  it.each([
    // Below text that looks like a definition
    ['- [x] ~~~\n  [a]: b\n  ~~~\n- c', '- [x] ~~~\n  [a]: b\n\n  ~~~\n  ~~~\n\n- c'],
    // The fence ends with the item it’s in
    ['- a\n  ```\n  b\n\nc', '- a\n\n  ```\n  b\n  ```\n\nc'],
    ['1. a\n\n    b\n    ```\n    c\n\nd *e*', '1. a\n\n    b\n\n    ```\n    c\n    ```\n\nd _e_'],
    ['  1. a\n    1. b\n\n    2. c', '  1. a\n1\\. b\n\n    2. c'],
  ])('aren’t joined with the rest: %j', async (markdown, result) => {
    await expect(convert(markdown)).resolves.toBe(result);
    await expect(convert(result)).resolves.toBe(result);
  });
});

describe('Tables', () => {
  it.each([
    '| a | {{ page.x | default: "none" }} |\n| --- | --- |\n| b | c |',
    '| `{{ a | b }}` | c |\n| --- | --- |\n| `x \\| y` | d |',
  ])('can have Liquid code with a pipe: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('can have Liquid code that is edited', async () => {
    await expect(
      convert('| {{ a | default: "b" }} |\n| --- |\n| c |', () => {
        const node = $findText('default');
        const offset = node.getTextContent().indexOf('b"');

        node.select(offset, offset).insertText('x');
      }),
    ).resolves.toBe('| {{ a | default: "xb" }} |\n| --- |\n| c |');
  });

  it('have the pipe in inline code escaped once it’s edited', async () => {
    await expect(
      convert('| `{{ a | b }}` |\n| --- |\n| c |', () => {
        $findText('{{').setTextContent('{{ a | d }}');
      }),
    ).resolves.toBe('| `{{ a \\| d }}` |\n| --- |\n| c |');
  });

  it('can have spaces at the end of a row', async () => {
    await expect(convert('| a |  \n| - | \t\n| b |   \n| c |')).resolves.toBe(
      '| a |\n| --- |\n| b |\n| c |',
    );
  });

  it('can have three backticks in a cell', async () => {
    const markdown = '| a |\n| --- |\n| ```b``` and ``` ` ``` |';

    await expect(convert(markdown)).resolves.toBe(markdown);
  });
});

describe('Liquid code in a table', () => {
  it.each([
    '| a | {{ b | default: "c" }} |\n| --- | --- |\n| d | e |',
    '| a | {{ b \\| c }} |\n| --- | --- |\n| {{ "a_b" | upcase }} \\| c | d |',
    '| {% if a | size > 1 %} |\n| --- |\n| b |',
  ])('can have a pipe: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('has the pipe escaped if it’s typed', async () => {
    await expect(
      convert('| a |\n| --- |\n| b |', () => {
        $findText('b').setTextContent('{{ b | c }}');
      }),
    ).resolves.toBe('| a |\n| --- |\n| {{ b \\| c }} |');
  });
});

describe('Syntax at the start of a line of an HTML block', () => {
  it('leaves the rest of the line as it is', async () => {
    const markdown = '<div>\n$a_b$ *c*\n</div>';

    await expect(convert(markdown, undefined, { math: true })).resolves.toBe(markdown);
  });
});

describe('Formatting that only kramdown reads', () => {
  it.each([
    '**注意：**設定を変更した場合。これは**重要**です。',
    '**Q：**これは何？\n**A：**ペンです。**重要**です。',
    '~~古い。~~新しい~~削除~~です。',
  ])('is kept as written: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });
});

describe('A paragraph with only a full-width space', () => {
  it.each(['\u3000', '\u00A0', '\u3000\u3000\u3000\u3000'])(
    'is kept apart from the blocks around it: %j',
    async (text) => {
      await expect(
        convert('a\n\nb', () => {
          getRoot()
            .getFirstChildOrThrow()
            .insertAfter(createParagraphNode().append(createTextNode(text)));
        }),
      ).resolves.toBe(`a\n\n${text}\n\nb`);
      await expect(convert(`a\n\n${text}\n\nb`)).resolves.toBe(`a\n\n${text}\n\nb`);
    },
  );
});

describe('Other text', () => {
  it.each([
    'a ~b~ H~2~O',
    '**「大事」**です',
    'これは**「大事」**',
    '*[a*b]: c',
    '&#123;&#123; a &#125;&#125; {&#37; b &#x25;} {&#35;',
    '$$\na \\\\ \\{b\\}\n_c_ d_\n$$',
    'a $$\\{b\\} c_$$ d',
    '*「大事」*です',
    '- ~5 min\n- ~6 min',
    '| a |\n| --- |\n| ~5 |',
    '{% include a.html b="*c*" d_ %} e',
    '{{ a | split: "_" }}: `b`',
    '~~「a」~~だ ***「b」***だ\n\nだ~~「a」~~',
    'a https://b.c/d_e_f*g h',
    '{::comment}\n*a* [b](c)\n\n_d_ *e*\n{:/comment}\n\nf',
    '{::nomarkdown}\n<b>*a*</b>\n{:/}',
  ])('is kept as written: %j', async (markdown) => {
    await expect(convert(markdown)).resolves.toBe(markdown);
  });

  it('is escaped if it’s typed', async () => {
    await expect(
      convert('', () => {
        getRoot()
          .clear()
          .append(createParagraphNode().append(createTextNode('~a~ **「b」**c $$d_$$')));
      }),
    ).resolves.toBe('\\~a\\~ \\*\\*「b」\\*\\*c $$d\\_$$');
  });

  it('has a `~` escaped only if it can be paired', async () => {
    /**
     * Export paragraphs.
     * @param {string[]} texts Text of each.
     * @returns {Promise<string>} Markdown.
     */
    const type = (...texts) =>
      convert('', () => {
        getRoot()
          .clear()
          .append(...texts.map((text) => createParagraphNode().append(createTextNode(text))));
      });

    await expect(type('~5 min', '~6 min')).resolves.toBe('~5 min\n\n~6 min');
    await expect(type('a~ b')).resolves.toBe('a~ b');
    await expect(type('~a b~')).resolves.toBe('\\~a b\\~');
    await expect(type('~~~')).resolves.toBe('\\~\\~\\~');
  });

  it('isn’t taken for an equation with a link that runs a script or a blank line', async () => {
    await expect(convert('$$ [a](javascript:b)\n$$')).resolves.not.toMatch(LIVE_LINK_REGEX);
    await expect(convert('$$[a](javascript:b)$$')).resolves.not.toMatch(LIVE_LINK_REGEX);
    await expect(convert('$$ *a*\n\nb $$')).resolves.toBe('$$ _a_\n\nb $$');
  });

  it('keeps the escape of an address right before code', async () => {
    await expect(convert('www.a.b_`c`')).resolves.toBe('www.a.b\\_`c`');
  });
});

describe('Lines like a definition', () => {
  /**
   * Remove the first text that is the given one.
   * @param {string} text Text.
   * @returns {() => void} Edit.
   */
  const $remove = (text) => () =>
    getRoot()
      .getAllTextNodes()
      .find((node) => node.getTextContent().trim() === text)
      ?.remove();

  it.each([
    // The marker above is gone, or all the text
    ['> > a\n> > [b]: c', '>', '>  a\n> > \\[b]: c'],
    ['* a\n  > b\n  > [c]: d', '>', '* a\n b\n  > \\[c]: d'],
    ['> > a\n> > [b]: c', 'a', '> >\n> > \\[b]: c'],
    ['a\n[b]: c', 'a', '\n\\[b]: c'],
    // Only other text
    ['d\n\n> > a\n> > [b]: c', 'd', '\n> > a\n> > [b]: c'],
  ])('stay text in %j without %j', async (markdown, text, expected) => {
    await expect(convert(markdown, $remove(text))).resolves.toBe(expected);
  });

  it('stay text in a blockquote in a nested list item', async () => {
    await expect(convert('- a\n  * > b\n    > [c]: d')).resolves.toBe(
      '- a\n    * > b\n    > \\[c]: d',
    );
  });

  it('stay text in a heading', async () => {
    await expect(
      convert('a\n[b]: c', () => {
        const paragraph = getRoot().getFirstChildOrThrow();
        const heading = createHeadingNode('h2');

        heading.append(.../** @type {any} */ (paragraph).getChildren());
        paragraph.replace(heading);
      }),
    ).resolves.toBe('## a\n\\[b]: c');
  });
});

describe('A byte order mark', () => {
  it.each(['\uFEFF# a', '\uFEFF[a]: b\n\n[a]', '\uFEFF\uFEFF\n[a]: b', '\uFEFFa'])(
    'is kept at the start: %j',
    async (markdown) => {
      await expect(convert(markdown)).resolves.toBe(markdown);
    },
  );

  it('is gone with the next value', async () => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, '\uFEFFa', enabledTransformers);
    await expect(convertMarkdownToLexical(editor, 'b', enabledTransformers)).resolves.toBe('b');
  });
});

describe('Code under an empty item with a parenthesis', () => {
  it.each([
    ['- p\n  - q\n1) \n   ```\n   c\n   ```', '- p\n    - q\n1) \n\n   ```\n   c\n   ```'],
    ['- a\n\n    1)\n       ```\n       *b*\n       ```', '- a\n\n    1\\)\n\n  ```\n  *b*\n  ```'],
  ])('stays as it is: %j', async (markdown, expected) => {
    await expect(convert(markdown)).resolves.toBe(expected);
  });
});

describe('Time', () => {
  /**
   * Create a function that exports a paragraph.
   * @param {Partial<TextEditorConfig>} config Configuration.
   * @param {(count: number) => string[]} getTexts Function to get the text of each node.
   * @returns {(count: number) => (() => string)} Function to create the content, which returns a
   * function to export it.
   */
  const createExport = (config, getTexts) => (count) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', ...config });

    editor.update(
      () => {
        const nodes = getTexts(count).map((text, index) =>
          createTextNode(text).setFormat(index % 2 ? 'bold' : 0),
        );

        getRoot()
          .clear()
          .append(createParagraphNode().append(...nodes));
      },
      { discrete: true },
    );

    return () => editor.read(() => exportMarkdown(enabledTransformers));
  };

  it.each([
    ['a long number', {}, (/** @type {number} */ count) => [`${'1'.repeat(count)}. a * b`], 10000],
    [
      'prices with math',
      { math: true },
      (/** @type {number} */ count) => ['$5 '.repeat(count)],
      4000,
    ],
    [
      'prices in many nodes with math',
      { math: true },
      (/** @type {number} */ count) => Array.from({ length: count }, () => '$5 '),
      100,
    ],
  ])('stays linear for %s', (_label, config, getTexts, count) => {
    expectLinearTime(createExport(config, getTexts), (run) => run(), count);
  });

  it.each([
    ['rules', '* * *\n\n', 200],
    ['addresses that aren’t closed', '(www.', 1000],
    ['indented code', '    *a*\n\n', 200],
    ['code in nested lists', '- a\n  - b\n\n    ```\n    c\n    ```\n\n', 100],
    ['attribute lists', 'a\n{: .b}\n\n', 200],
    ['single tildes', 'a ~b c\n\n', 200],
  ])('stays linear for the import and export of %s', { timeout: 20000 }, (_label, text, count) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    expectLinearTime(
      (size) => text.repeat(size),
      (markdown) => {
        const prepared = prepareMarkdown(markdown, enabledTransformers);

        editor.update(() => $importMarkdown(prepared, enabledTransformers), { discrete: true });
        editor.read(() => exportMarkdown(enabledTransformers));
      },
      count,
    );
  });

  it('stays linear for many expressions over lines on a line', () => {
    expectLinearTime(
      (count) => {
        // Each size needs an editor of its own, as they’re measured in turns
        const { editor } = createEditor({ format: 'mdx' });

        editor.update(
          () => {
            const nodes = Array.from({ length: count }, () => createSyntaxNode('{\na}'));

            getRoot()
              .clear()
              .append(createParagraphNode().append(...nodes));
          },
          { discrete: true },
        );

        return () =>
          editor.read(() =>
            withExportCache(() =>
              getRoot()
                .getAllTextNodes()
                .map((node) => fitInlineSource(node, node.getTextContent())),
            ),
          );
      },
      (run) => run(),
      400,
    );
  });

  it('stays linear for a link that isn’t closed', () => {
    ['](a', '](', '](a "', '](<a'].forEach((text) => {
      expectLinearTime((count) => `\`${text.repeat(count)}`, hideTagsInLinks, 2000);
    });
  });
});
