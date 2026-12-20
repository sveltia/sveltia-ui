// @vitest-environment happy-dom

import { $createLinkNode as createLinkNode } from '@lexical/link';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $isTextNode as isTextNode,
  PASTE_TAG,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { liquidSyntax } from '#lib/test-utils/liquid-syntax.js';
import { convertMarkdownToLexical } from '../../conversion/import.js';
import { findSyntaxTokens } from '../../conversion/markdown/custom-syntax/tokens.js';
import { $createSyntaxNode as createSyntaxNode } from '../../conversion/transformers/syntax-node.js';
import { exportMarkdown } from '../../conversion/update.js';
import { withMath } from './index.js';

/**
 * @import { ElementNode, LexicalNode } from 'lexical';
 */

afterEach(() => {
  disposeEditors();
});

/**
 * Import and export the given Markdown with math.
 * @param {string} markdown Markdown.
 * @param {object} [config] Editor configuration.
 * @returns {Promise<string | undefined>} Markdown.
 */
const roundTrip = async (markdown, config = {}) => {
  const { editor, enabledTransformers } = createEditor({
    format: 'markdown',
    math: true,
    ...config,
  });

  return convertMarkdownToLexical(editor, markdown, enabledTransformers);
};

/**
 * Get the source of each piece of math in the given Markdown.
 * @param {string} markdown Markdown.
 * @returns {string[]} Sources.
 */
const getMath = (markdown) =>
  findSyntaxTokens(markdown, withMath(undefined)).tokens.map(({ start, end }) =>
    markdown.slice(start, end),
  );

const R = String.raw;

describe('the math tokens', () => {
  it.each([
    [R`Let $x$ be.`, [R`$x$`]],
    [R`$a_1$ and $f^*$`, [R`$a_1$`, R`$f^*$`]],
    [R`$$E = mc^2$$`, [R`$$E = mc^2$$`]],
    ['a $x +\ny$ b', ['$x +\ny$']],
    [R`It costs $5 and then $10 more.`, []],
    [R`$HOME and $PATH`, []],
    [R`$ x $ and $x $`, []],
    ['`$x$` and\n\n```\n$y$\n```', []],
    [R`\$x\$`, [R`\$`, R`\$`]],
    ['a $x\n\ny$', []],
    ['a $x\n- y$', []],
    ['# a $x\ny$', []],
    ['| $5 | 5$ |', []],
    ['$$\na\n\nb\n$$', ['$$\na\n\nb\n$$']],
    ['$$a\n\nb$$', []],
    ['$$ is the PID\n```sh\necho $$\n```', []],
    ['text $$', []],
    ['[$5 off](https://a.example/?$top=1)', []],
    ['[$5 off](https://a.example "US$")', []],
    ['pay $5 at <https://a.example/?$top=1>', []],
    ['pay $5 <a href="/?$ref=1">now</a>', []],
    ['<a href="/?$ref=x">now</a> then y$', []],
    ['costs $5\\\n- US$', []],
    ['costs $5\n<div>\nUS$\n</div>', []],
    ['costs $5\n<!-- c -->\nUS$', []],
    [R`$a<b>c$ and $f[n](x)$`, [R`$a<b>c$`, R`$f[n](x)$`]],
    [R`\$$x$`, [R`\$`, R`$x$`]],
  ])('reads %j', (markdown, expected) => {
    expect(getMath(markdown)).toEqual(expected);
  });
});

describe('the round trip of math', () => {
  it.each([
    R`Let $x$ be.`,
    R`Sum $a_1 + b_2$ and $c_i$ here.`,
    R`$x_{i}$ and $y_{j}$`,
    R`$a*b*c$ and $f^*$ then $g^*$`,
    R`$\alpha \{x\} \_ \\ y$`,
    R`$\frac{1}{2} \le \sum_{i=1}^n x_i$`,
    R`$[a](b)$ and $x < y$ and $\langle a, b \rangle$`,
    R`$a<b$ and $c>d$`,
    '$$\n\\begin{aligned}\na_1 &= b_1 \\\\\nc &= d \\\\[2pt]\n- e &= f\n\\end{aligned}\n$$',
    '$$\nx\n= y\n+ z\n- w\n# v\n$$',
    '$$\nx\n\ny\n$$',
    R`$$E = mc^2$$`,
    'Text before\n$$\na_1 = b_1\n$$\ntext after',
    '- item\n\n  $$\n  \\sum_{i} = {b}\n  $$\n\n- two',
    '> $$\n> \\sum_{i} * b * c\n> $$',
    '- $$\n  a_1\n  $$\n- b',
    R`It costs $5 and then $10 more.`,
    R`It costs \$5 and \$10.`,
    R`\$x\$ is not math`,
    '`$x$` and $y$',
    'a $x$ `b$c` $y$',
    '| a | b |\n| --- | --- |\n| $x_1$ | $\\|y\\|$ |',
    '| a | b |\n| --- | --- |\n| \\$5 | b |',
    '**Let $x_1$ be** and _the $y_2$_',
    'A $x_{i} +\n\\frac{b}{c}$ end',
    '[see $x_1$](https://a.example)',
    '## The $L_2$ norm',
    R`\$\$x\$\$`,
    R`a **\$5** b`,
    'costs $5, run `$HOME` now',
    R`\$$x_1$ and $y$\$`,
  ])('keeps %j', async (markdown) => {
    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it('keeps math in MDX', async () => {
    const markdown = 'A $\\frac{1}{2}$ <B c="d" /> {e} $x_1$\n\n$$\ny_{1}\n$$';

    expect(await roundTrip(markdown, { format: 'mdx' })).toBe(markdown);
  });

  it('keeps math within JSX elements', async () => {
    const markdown = '<Note>\n\n$\\frac{1}{2}$ <b>$y_{1} < z$</b>\n\n</Note>';

    expect(await roundTrip(markdown, { format: 'mdx' })).toBe(markdown);
  });

  it('keeps math with another syntax', async () => {
    const markdown = '{% if a %}\n\n$x_1$ {{ b }}\n\n{% endif %}';

    expect(await roundTrip(markdown, { syntax: liquidSyntax })).toBe(markdown);
  });

  it('keeps code as written in Markdown without math', async () => {
    const markdown = 'a `b` **c**\n\n- d\n\n```js\ne\n```';

    expect(await roundTrip(markdown)).toBe(markdown);
  });
});

describe('editing with math', () => {
  /**
   * Open an editor, and replace its text with the given one.
   * @param {string} text Text.
   * @returns {Promise<string>} Markdown.
   */
  const exportText = async (text) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', math: true });

    await convertMarkdownToLexical(editor, 'a', enabledTransformers);
    editor.update(
      () => {
        const node = getRoot().getAllTextNodes()[0];

        if (isTextNode(node)) {
          node.replace(createTextNode(text));
        }
      },
      { discrete: true },
    );

    return editor.read(() => exportMarkdown(enabledTransformers));
  };

  it('escapes text that would be read as math', async () => {
    expect(await exportText('$x$')).toBe(R`\$x\$`);
  });

  /**
   * Open an editor, replace its content, and export it.
   * @param {() => void} $build Function to build the content.
   * @param {string} [tag] Update tag.
   * @returns {Promise<string>} Markdown.
   */
  const exportContent = async ($build, tag) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', math: true });

    await convertMarkdownToLexical(editor, R`Costs \$5 now`, enabledTransformers);
    editor.update($build, { discrete: true, tag });

    return editor.read(() => exportMarkdown(enabledTransformers));
  };

  /**
   * Replace the content with a paragraph of the nodes the given function creates.
   * @param {() => LexicalNode[]} createNodes Function to create the nodes.
   * @returns {Promise<string>} Markdown.
   */
  const exportNodes = (createNodes) =>
    exportContent(() => {
      getRoot()
        .clear()
        .append(createParagraphNode().append(...createNodes()));
    }, PASTE_TAG);

  it.each([
    [
      'formatting',
      () => [createTextNode('costs $5 for '), createTextNode('US$').toggleFormat('bold')],
      R`costs \$5 for **US$**`,
    ],
    [
      'a line break',
      () => [createTextNode('pay $a'), createLineBreakNode(), createTextNode('b$ now')],
      '\\$a\nb$ now',
    ],
    [
      'a link',
      () => [
        createLinkNode('https://a.example').append(createTextNode('pay $a')),
        createTextNode(' b$'),
      ],
      R`pay \$a`,
    ],
  ])('escapes math split by %s', async (_name, createNodes, expected) => {
    expect(await exportNodes(createNodes)).toContain(expected);
  });

  it('keeps a pasted link with a `$` in its URL', async () => {
    const url = 'https://a.example/x?$top=1';

    expect(await exportNodes(() => [createLinkNode(url).append(createTextNode('a'))])).toBe(
      `[a](${url})`,
    );
  });

  it('drops the escape of a `$` formatted as code', async () => {
    expect(
      await exportContent(() => {
        getRoot()
          .getAllTextNodes()
          .forEach((node) => node.toggleFormat('code'));
      }),
    ).toBe('`Costs $5 now`');
  });

  it('escapes a title with math as any other', async () => {
    const title = '$`<img src=x>$';

    expect(
      await exportNodes(() => [
        createLinkNode('https://a.example', { title }).append(createTextNode('a')),
      ]),
    ).toBe('[a](https://a.example "$\\`\\<img src=x>$")');
  });

  it('doesn’t keep a URL with math as written with another syntax', async () => {
    const { editor, enabledTransformers } = createEditor({
      format: 'markdown',
      math: true,
      syntax: liquidSyntax,
    });

    await convertMarkdownToLexical(editor, 'a', enabledTransformers);
    editor.update(
      () => {
        getRoot()
          .clear()
          .append(
            createParagraphNode().append(createLinkNode('x$)<b>$').append(createTextNode('a'))),
          );
      },
      { discrete: true, tag: PASTE_TAG },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).not.toContain('](x$)<b>');
  });

  it('escapes a `$` right before math', async () => {
    expect(await exportNodes(() => [createTextNode('US$'), createSyntaxNode('$x_1$')])).toBe(
      R`US\$$x_1$`,
    );
  });

  /**
   * Import the given Markdown, type the given text at the end, and export it.
   * @param {string} markdown Markdown.
   * @param {string} text Text.
   * @returns {Promise<string>} Markdown.
   */
  const append = async (markdown, text) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown', math: true });

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    editor.update(
      () => {
        /** @type {ElementNode} */ (getRoot().getFirstChild()).append(createTextNode(text));
      },
      { discrete: true },
    );

    return editor.read(() => exportMarkdown(enabledTransformers));
  };

  it('keeps math locked when a digit follows it', async () => {
    expect(await append(R`$\{a_1\}$`, '2')).toBe(R`$\{a_1\}$2`);
  });

  it('gives a block of math its own lines when text is typed next to it', async () => {
    expect(await append('$$\na\n\nb_1\n$$', ' text')).toBe('$$\na\n\nb_1\n$$\n text');
  });

  it('keeps text typed next to math that can be within a line', async () => {
    expect(await append('$$x_1$$', ' text')).toBe('$$x_1$$ text');
  });

  it('escapes a `$` before formatted math', async () => {
    expect(
      await exportNodes(() => [createTextNode('$a'), createSyntaxNode('$x$').toggleFormat('bold')]),
    ).toBe(R`\$a**$x$**`);
  });

  it('saves text when the reader of another syntax throws', async () => {
    const { editor, enabledTransformers } = createEditor({
      format: 'markdown',
      math: true,
      syntax: {
        name: 'throwing',
        startCharacters: '{',
        /**
         * Throw at a `$`.
         * @param {string} text Text.
         * @param {number} start Index.
         * @returns {null} No token.
         * @throws {Error} At a `$`.
         */
        readToken: (text, start) => {
          if (text[start] === '$') {
            throw new Error('Unsupported');
          }

          return null;
        },
      },
    });

    await convertMarkdownToLexical(editor, 'a', enabledTransformers);
    editor.update(
      () => {
        getRoot()
          .clear()
          .append(createParagraphNode().append(createTextNode('a $x$')));
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(R`a \$x\$`);
  });

  it('lets another syntax read its own `$` tags', () => {
    const syntax = withMath({
      name: 'dollar',
      startCharacters: '$',
      /**
       * Read a `${…}` tag.
       * @param {string} text Text.
       * @param {number} start Index.
       * @returns {{ type: 'expression', start: number, end: number } | null} Token.
       */
      readToken: (text, start) => {
        const match = /^\$\{\w+\}/.exec(text.slice(start));

        return match ? { type: 'expression', start, end: start + match[0].length } : null;
      },
    });

    // eslint-disable-next-line no-template-curly-in-string -- the tags of the syntax
    const { tokens } = findSyntaxTokens('${a}-${b}', syntax);

    expect(tokens.map((token) => token.end)).toEqual([4, 9]);
  });

  it('leaves amounts of money alone', async () => {
    expect(await exportText('$5 and $10')).toBe('$5 and $10');
  });
});
