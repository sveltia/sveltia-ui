// @vitest-environment happy-dom

import { $createHeadingNode as createHeadingNode } from '@lexical/rich-text';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTabNode as createTabNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { escapeBlockSyntax } from './transformers/line-start.js';
import { INDENTED_RAW_SYNTAX_REGEX, RAW_SYNTAX_REGEX } from './transformers/raw-syntax-nodes.js';
import { exportMarkdown } from './update.js';

/**
 * @import { ElementNode, LexicalNode } from 'lexical';
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

/** @type {[label: string, config: Partial<TextEditorConfig>][]} */
const MDX_FORMATS = [
  ['MDX', { format: 'mdx' }],
  ['MDX with math', { format: 'mdx', math: true }],
];

/** @type {[label: string, config: Partial<TextEditorConfig>][]} */
const FORMATS = [['Markdown', { format: 'markdown' }], ...MDX_FORMATS];

/**
 * Text that looks like block syntax, and how it’s escaped.
 */
const BLOCK_SYNTAX = [
  ['# x', '\\# x'],
  ['- x', '\\- x'],
  ['+ x', '\\+ x'],
  ['1. x', '1\\. x'],
  ['1) x', '1\\) x'],
  ['> x', '\\> x'],
  ['---', '\\---'],
  ['--  -', '\\--  -'],
];

/**
 * Create a space in bold, like that left after typing bold text and removing it.
 * @returns {LexicalNode} Node.
 */
const createBoldSpace = () => createTextNode(' ').toggleFormat('bold');

/**
 * Export a block with the given content.
 * @param {() => LexicalNode[]} createNodes Function to create the content.
 * @param {Partial<TextEditorConfig>} config Configuration.
 * @param {() => ElementNode} [createBlock] Function to create the block.
 * @returns {string} Markdown.
 */
const exportBlock = (createNodes, config, createBlock = createParagraphNode) => {
  const { editor, enabledTransformers } = createEditor(config);

  editor.update(
    () => {
      getRoot()
        .clear()
        .append(createBlock().append(...createNodes()));
    },
    { discrete: true },
  );

  return editor.read(() => exportMarkdown(enabledTransformers));
};

/**
 * Import the given Markdown, add a paragraph, and export the content without it.
 * @param {string} markdown Markdown.
 * @param {Partial<TextEditorConfig>} config Configuration.
 * @returns {Promise<string>} Markdown.
 */
const roundTrip = async (markdown, config) => {
  const { editor, enabledTransformers } = createEditor(config);

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  editor.update(
    () => {
      getRoot().append(createParagraphNode().append(createTextNode('Added')));
    },
    { discrete: true },
  );

  return editor.read(() => exportMarkdown(enabledTransformers).replace(/\n\nAdded$/, ''));
};

afterEach(() => {
  disposeEditors();
});

describe('escapeBlockSyntax()', () => {
  it('escapes an ATX heading', () => {
    expect(escapeBlockSyntax('## Hours')).toBe('\\## Hours');
    expect(escapeBlockSyntax('#')).toBe('\\#');
    expect(escapeBlockSyntax('  ### Hours')).toBe('  \\### Hours');
  });

  it('leaves a hash that doesn’t start a heading', () => {
    expect(escapeBlockSyntax('#hashtag')).toBe('#hashtag');
    expect(escapeBlockSyntax('####### Seven')).toBe('####### Seven');
    expect(escapeBlockSyntax('    # Indented')).toBe('    # Indented');
  });

  it('escapes a bullet list item', () => {
    expect(escapeBlockSyntax('- Item')).toBe('\\- Item');
    expect(escapeBlockSyntax('+ Item')).toBe('\\+ Item');
    expect(escapeBlockSyntax('-')).toBe('\\-');
  });

  it('leaves a minus or plus sign before a number', () => {
    expect(escapeBlockSyntax('-5 degrees')).toBe('-5 degrees');
    expect(escapeBlockSyntax('+1')).toBe('+1');
  });

  it('escapes an ordered list item', () => {
    expect(escapeBlockSyntax('1. Item')).toBe('1\\. Item');
    expect(escapeBlockSyntax('2025) Item')).toBe('2025\\) Item');
  });

  it('leaves a number that doesn’t start a list item', () => {
    expect(escapeBlockSyntax('3.14 is pi')).toBe('3.14 is pi');
    expect(escapeBlockSyntax('1234567890. Too long')).toBe('1234567890. Too long');
  });

  it('escapes a blockquote', () => {
    expect(escapeBlockSyntax('> Quote')).toBe('\\> Quote');
    expect(escapeBlockSyntax('>Quote')).toBe('\\>Quote');
  });

  it('escapes a setext heading underline and a thematic break', () => {
    expect(escapeBlockSyntax('===')).toBe('\\===');
    expect(escapeBlockSyntax('--')).toBe('\\--');
    expect(escapeBlockSyntax('--- ')).toBe('\\--- ');
  });

  it('leaves dashes and equal signs followed by text', () => {
    expect(escapeBlockSyntax('--verbose')).toBe('--verbose');
    expect(escapeBlockSyntax('==> Next')).toBe('==> Next');
  });

  it('leaves plain text', () => {
    expect(escapeBlockSyntax('The dome opens.')).toBe('The dome opens.');
    expect(escapeBlockSyntax('')).toBe('');
  });
});

describe.each(FORMATS)('Text like block syntax in %s', (_label, config) => {
  it.each(BLOCK_SYNTAX)('is escaped after formatted whitespace: %j', async (text, escaped) => {
    const markdown = exportBlock(() => [createBoldSpace(), createTextNode(text)], config);

    expect(markdown).toBe(` ${escaped}`);
    expect(await roundTrip(markdown, config)).toBe(markdown);
    expect(
      exportBlock(
        () => [
          createTextNode('a'),
          createLineBreakNode(),
          createBoldSpace(),
          createTextNode(' '),
          createTextNode(text),
        ],
        config,
      ),
    ).toBe(`a\n  ${escaped}`);
  });

  it.each(BLOCK_SYNTAX)('is escaped after a line break in a heading: %j', (text, escaped) => {
    expect(
      exportBlock(
        () => [createTextNode(text), createLineBreakNode(), createTextNode(text)],
        config,
        () => createHeadingNode('h2'),
      ),
    ).toBe(`## ${text}\n${escaped}`);
  });

  it('is left after other text or inline code', () => {
    expect(
      exportBlock(() => [createTextNode('a').toggleFormat('bold'), createTextNode(' - x')], config),
    ).toBe('**a** - x');
    expect(
      exportBlock(() => [createTextNode(' ').toggleFormat('code'), createTextNode('- x')], config),
    ).toBe('` `- x');
  });
});

describe('A long line of whitespace nodes', () => {
  it('is taken to be at the start of the line', () => {
    /**
     * Create whitespace nodes followed by text like a list item.
     * @param {number} count Number of whitespace nodes.
     * @returns {LexicalNode[]} Nodes.
     */
    const createNodes = (count) => [
      ...Array.from({ length: count }, createTabNode),
      createTextNode('- x'),
    ];

    const [, config] = MDX_FORMATS[0];

    expect(exportBlock(() => createNodes(100), config)).toBe(`${'\t'.repeat(100)}\\- x`);
    expect(exportBlock(() => createNodes(101), config)).toBe(`${'\t'.repeat(101)}\\- x`);
  });
});

describe('Indented text like block syntax', () => {
  it.each(BLOCK_SYNTAX)('is left in Markdown, where it’s a code block: %j', async (text) => {
    const config = FORMATS[0][1];

    expect(exportBlock(() => [createTextNode(`    ${text}`)], config)).toBe(`    ${text}`);
    expect(exportBlock(() => [createTabNode(), createTextNode(text)], config)).toBe(`\t${text}`);
    expect(exportBlock(() => [createBoldSpace(), createTextNode(`   ${text}`)], config)).toBe(
      `    ${text}`,
    );
  });

  it.each(['    # x', '\t# x', '    x\n    # y', '    > x', '    1) x', '    ---'])(
    'is kept as written in a code block in Markdown: %j',
    async (markdown) => {
      expect(await roundTrip(markdown, FORMATS[0][1])).toBe(markdown);
    },
  );

  describe.each(MDX_FORMATS)('in %s', (_label, config) => {
    it.each(BLOCK_SYNTAX)('is escaped: %j', async (text, escaped) => {
      const markdown = exportBlock(() => [createTextNode(`    ${text}`)], config);

      expect(markdown).toBe(`    ${escaped}`);
      expect(await roundTrip(markdown, config)).toBe(markdown);
      expect(exportBlock(() => [createTabNode(), createTextNode(text)], config)).toBe(
        `\t${escaped}`,
      );
      expect(
        exportBlock(
          () => [createTextNode('a'), createLineBreakNode(), createTextNode(`    ${text}`)],
          config,
        ),
      ).toBe(`a\n    ${escaped}`);
    });

    it.each([
      '    # x',
      '\t# x',
      '\t\t# x _y_',
      '    > x',
      '\t> # x',
      '    1) x',
      '\t---',
      '    ---\t',
      '\t=== \t',
      '    # ```a``` b',
      '    > ```a``` b',
      '    [a]: b',
      '    ***',
      '- [ ] \t~~~ **b**\tc',
      '#     ~~~ **b**\tc',
      '- [ ]   \t  ``` + [l](/u) \t',
      'x\n    ===',
      '<div>\n    # x\n</div>',
      '<Box>\n\n\t# x\n\n</Box>',
      '- a\n\n    # x',
      '1. a\n    # x',
      '> a\n>     # x',
    ])('is kept as written where it’s real syntax: %j', async (markdown) => {
      expect(await roundTrip(markdown, config)).toBe(markdown);
    });
  });
});

describe('A statement in MDX', () => {
  it.each(['\t# a', '\t---', '    # a', '\t\t> a'])(
    'is escaped after an indented block: %j',
    async (block) => {
      const [, config] = MDX_FORMATS[0];
      const { editor, enabledTransformers } = createEditor(config);

      await convertMarkdownToLexical(editor, block, enabledTransformers);

      editor.update(
        () => {
          getRoot()
            .getLastDescendant()
            ?.insertAfter(createLineBreakNode())
            .insertAfter(createTextNode('import x from "y"'));
        },
        { discrete: true },
      );

      expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe(
        `${block}\n&#105;mport x from "y"`,
      );
    },
  );
});

describe('A vertical tab or a form feed', () => {
  const [[, markdown], [, mdx]] = FORMATS;

  it('is replaced with a space after four or more columns of whitespace', () => {
    expect(exportBlock(() => [createTextNode('    \v\f a\vb')], markdown)).toBe('       a\vb');
    expect(exportBlock(() => [createTabNode(), createTextNode('\va')], markdown)).toBe('\t a');
    expect(
      exportBlock(
        () => [createTextNode('  '), createBoldSpace(), createTextNode(' \fb')],
        markdown,
      ),
    ).toBe('     b');
    // More nodes than looked back at
    expect(
      exportBlock(
        () => [...Array.from({ length: 101 }, createTabNode), createTextNode('\vb')],
        markdown,
      ),
    ).toBe(`${'\t'.repeat(101)} b`);
  });

  it('is replaced after a marker kept as written', async () => {
    const { editor, enabledTransformers } = createEditor(markdown);

    await convertMarkdownToLexical(editor, '> > q', enabledTransformers);

    editor.update(
      () => {
        getRoot().getLastDescendant()?.replace(createTextNode('     \va'));
      },
      { discrete: true },
    );

    expect(editor.read(() => exportMarkdown(enabledTransformers))).toBe('> >      a');
  });

  it('is left anywhere else', async () => {
    expect(exportBlock(() => [createTextNode('   \va')], markdown)).toBe('   \va');
    expect(exportBlock(() => [createTextNode('a'), createTabNode()], markdown)).toBe('a\t');
    expect(exportBlock(() => [createTabNode(), createTextNode('\va')], mdx)).toBe('\t\va');
    // A space would turn them into an HTML block and a footnote definition
    expect(await roundTrip('\f<script>\n\n`a`\n\n</script>', markdown)).toBe(
      '\f<script>\n\n`a`\n\n</script>',
    );
    expect(await roundTrip('\f[^a]: b', markdown)).toMatch(/^\f/);
  });
});

describe('Text like a delimiter row in a table cell', () => {
  it('doesn’t split the cell', async () => {
    const { editor, enabledTransformers } = createEditor(FORMATS[0][1]);

    await convertMarkdownToLexical(
      editor,
      '| a | b |\n| --- | --- |\n| c | d |',
      enabledTransformers,
    );

    editor.update(
      () => {
        getRoot()
          .getAllTextNodes()
          .find((node) => node.getTextContent() === 'c')
          ?.replace(createTextNode('|-|-|'));
      },
      { discrete: true },
    );

    const markdown = editor.read(() => exportMarkdown(enabledTransformers));

    expect(markdown).toContain('| \\|-\\|-\\| | d |');
    expect(await roundTrip(markdown, FORMATS[0][1])).toBe(markdown);
  });
});

describe('A long run of spaces', () => {
  it.each([RAW_SYNTAX_REGEX, INDENTED_RAW_SYNTAX_REGEX])('is matched in linear time', (regex) => {
    ['---', '===', '- - -', ''].forEach((marker) => {
      expectLinearTime(
        (size) => `${marker}${' '.repeat(size)}x`,
        (text) => regex.test(text),
        2000,
      );
    });
  });
});
