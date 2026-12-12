import { CodeNode } from '@lexical/code-core';
import { LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import {
  $convertFromMarkdownString as convertFromMarkdownString,
  $convertToMarkdownString as convertToMarkdownString,
  LINK as LEXICAL_LINK,
  TRANSFORMERS,
} from '@lexical/markdown';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { TableCellNode, TableNode, TableRowNode } from '@lexical/table';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  createEditor,
} from 'lexical';
import { describe, expect, it } from 'vitest';

import {
  BLOCK_SYNTAX_ESCAPE,
  escapeBlockSyntax,
  escapeNamedCharacterReferences,
  escapeFootnoteBrackets,
  unescapeCharacterReferences,
  unescapeText,
} from './block-escape.js';
import { MARKDOWN_IMPORT_OPTIONS } from '../import-options.js';
import { LINK } from './link.js';
import { RAW_HTML, RAW_SYNTAX } from './raw-syntax.js';
import { createTableTransformer } from './table.js';

// Like the editor, use the link transformer that keeps the formats of the whole link text outside
// the link, and mark the syntax the editor doesn’t support
const transformers = [
  createTableTransformer(),
  ...TRANSFORMERS.map((transformer) => (transformer === LEXICAL_LINK ? LINK : transformer)),
  RAW_HTML,
  RAW_SYNTAX,
  BLOCK_SYNTAX_ESCAPE,
];

/**
 * Create a headless editor with the nodes the Markdown transformers need.
 * @returns {import('lexical').LexicalEditor} Editor.
 */
const createTestEditor = () =>
  createEditor({
    nodes: [
      HeadingNode,
      QuoteNode,
      ListNode,
      ListItemNode,
      CodeNode,
      LinkNode,
      TableNode,
      TableRowNode,
      TableCellNode,
    ],
    /**
     * Fail the test on an editor error.
     * @param {Error} error Error.
     * @throws {Error} The same error.
     */
    onError: (error) => {
      throw error;
    },
  });

/**
 * Fill an editor with paragraphs of plain text, the lines of each separated by line breaks, and
 * export it to Markdown.
 * @param {string[][]} paragraphs Lines of each paragraph.
 * @returns {string} Markdown.
 */
const exportParagraphs = (paragraphs) => {
  const editor = createTestEditor();

  editor.update(
    () => {
      getRoot().append(
        ...paragraphs.map((lines) =>
          createParagraphNode().append(
            ...lines.flatMap((line, index) =>
              index ? [createLineBreakNode(), createTextNode(line)] : [createTextNode(line)],
            ),
          ),
        ),
      );
    },
    { discrete: true },
  );

  return editor.read(() => convertToMarkdownString(transformers));
};

/**
 * Transformers to export Markdown with. Like the editor, use `_` for italic text and `**` for bold
 * text.
 */
const exportTransformers = transformers.filter(
  (transformer) => !('tag' in transformer) || !['*', '__', '***', '___'].includes(transformer.tag),
);

/**
 * Fill an editor with a paragraph of text nodes and export it to Markdown.
 * @param {[text: string, ...formats: import('lexical').TextFormatType[]][]} nodes Text and formats
 * of each node.
 * @returns {string} Markdown.
 */
const exportTextNodes = (nodes) => {
  const editor = createTestEditor();

  editor.update(
    () => {
      getRoot().append(
        createParagraphNode().append(
          ...nodes.map(([text, ...formats]) => {
            const node = createTextNode(text);

            formats.forEach((format) => node.toggleFormat(format));

            return node;
          }),
        ),
      );
    },
    { discrete: true },
  );

  return editor.read(() => convertToMarkdownString(exportTransformers));
};

/**
 * Import Markdown into an editor and export it again.
 * @param {string} markdown Markdown.
 * @param {object} [options] Options.
 * @param {boolean} [options.asEditor] Whether to export the formats like the editor; see
 * `exportTransformers`.
 * @returns {string} Exported Markdown.
 */
const roundTrip = (markdown, { asEditor = false } = {}) => {
  const editor = createTestEditor();

  editor.update(() => convertFromMarkdownString(markdown, transformers), { discrete: true });

  return editor.read(() => convertToMarkdownString(asEditor ? exportTransformers : transformers));
};

describe('unescapeCharacterReferences()', () => {
  const inText = { isInLink: false, isAtLineEnd: false };

  it('restores the characters that can’t start any syntax', () => {
    expect(unescapeCharacterReferences('a &#60;= b, &#60;3 &#91;1&#93; x', inText)).toBe(
      'a <= b, <3 [1] x',
    );
    expect(unescapeCharacterReferences('&#91; &#93; task', inText)).toBe('[ ] task');
  });

  it('escapes the characters that could start HTML, a reference or a link', () => {
    expect(unescapeCharacterReferences('&#60;span>x&#60;/span> &#60;!-- &#60;? x', inText)).toBe(
      '\\<span>x\\</span> \\<!-- \\<? x',
    );
    expect(unescapeCharacterReferences('&#38;#169; &#38;#xA9; x', inText)).toBe(
      '\\&#169; \\&#xA9; x',
    );
    expect(
      unescapeCharacterReferences('&#91;a&#93;(u) &#91;b&#93;[c] &#91;d&#93;: e', inText),
    ).toBe('[a\\](u) [b\\][c] [d\\]: e');
    expect(unescapeCharacterReferences('x&#91;^1&#93; y', inText)).toBe('x\\[^1] y');
    expect(unescapeCharacterReferences('&#60;1@e.co> &#60;_a@b> &#60;= &#60;3 x', inText)).toBe(
      '\\<1@e.co> \\<_a@b> <= <3 x',
    );
  });

  it('keeps a character at the end of the node escaped unless a line ends there', () => {
    expect(unescapeCharacterReferences('a&#93;', inText)).toBe('a\\]');
    expect(unescapeCharacterReferences('a &#60;', inText)).toBe('a \\<');
    expect(unescapeCharacterReferences('a&#93;', { ...inText, isAtLineEnd: true })).toBe('a]');
    expect(unescapeCharacterReferences('**a&#93;**', inText)).toBe('**a]**');
  });

  it('keeps a bracket in a link text escaped', () => {
    expect(unescapeCharacterReferences('a &#91;b c', { ...inText, isInLink: true })).toBe(
      'a \\[b c',
    );
  });
});

describe('escapeNamedCharacterReferences()', () => {
  it('escapes the `&` that would start a named character reference', () => {
    expect(escapeNamedCharacterReferences('&copy; &nbsp;x &amp; &Auml; &frac12;')).toBe(
      '\\&copy; \\&nbsp;x \\&amp; \\&Auml; \\&frac12;',
    );
    expect(escapeNamedCharacterReferences('C:\\\\&copy;')).toBe('C:\\\\\\&copy;');
  });

  it('leaves a `&` that can’t start a named character reference', () => {
    expect(escapeNamedCharacterReferences('a & b &c d; &1; &; \\&#169;')).toBe(
      'a & b &c d; &1; &; \\&#169;',
    );
  });
});

describe('escapeFootnoteBrackets()', () => {
  it('escapes a bracket that would start a footnote reference', () => {
    expect(escapeFootnoteBrackets('x[^1] and [^a]', undefined)).toBe('x\\[^1] and \\[^a]');
  });

  it('reads on into the next node at the end of the node', () => {
    expect(escapeFootnoteBrackets('x[', '^')).toBe('x\\[');
    expect(escapeFootnoteBrackets('x[', 'a')).toBe('x[');
    expect(escapeFootnoteBrackets('x[', undefined)).toBe('x[');
  });

  it('leaves other and escaped brackets alone', () => {
    expect(escapeFootnoteBrackets('see [1], array[0], [a](u) and [b][r]', undefined)).toBe(
      'see [1], array[0], [a](u) and [b][r]',
    );
    expect(escapeFootnoteBrackets('\\[^1] and \\\\\\[^2]', undefined)).toBe(
      '\\[^1] and \\\\\\[^2]',
    );
    expect(escapeFootnoteBrackets('\\\\[^1]', undefined)).toBe('\\\\\\[^1]');
  });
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

describe('unescapeText()', () => {
  it('removes the escapes before underscores within a word', () => {
    expect(unescapeText('snake\\_case\\_name and a\\_\\_b and ü\\_1')).toBe(
      'snake_case_name and a__b and ü_1',
    );
  });

  it('keeps the escapes before underscores that could start or end emphasis', () => {
    expect(unescapeText('\\_not em\\_ and a\\_ and \\_b and .\\_a')).toBe(
      '\\_not em\\_ and a\\_ and \\_b and .\\_a',
    );
  });

  it('removes the escapes before literal backslashes', () => {
    expect(unescapeText('C:\\\\Users\\\\me and \\\\alpha and a \\\\ b')).toBe(
      'C:\\Users\\me and \\alpha and a \\ b',
    );
  });

  it('keeps the escapes before backslashes that would escape a character or break a line', () => {
    expect(unescapeText('\\\\\\* and \\\\\\_ and \\\\# and \\\\\n and end\\\\')).toBe(
      '\\\\\\* and \\\\\\_ and \\\\# and \\\\\n and end\\\\',
    );
  });

  it('keeps the other escapes', () => {
    expect(unescapeText('\\* \\` \\~ \\[')).toBe('\\* \\` \\~ \\[');
  });
});

describe('BLOCK_SYNTAX_ESCAPE', () => {
  it('is an export-only text match transformer', () => {
    expect(BLOCK_SYNTAX_ESCAPE.type).toBe('text-match');
    expect(BLOCK_SYNTAX_ESCAPE.regExp.test('## Hours')).toBe(false);
    expect(BLOCK_SYNTAX_ESCAPE.importRegExp).toBeUndefined();
  });

  it('escapes the block syntax at the start of a paragraph', () => {
    expect(exportParagraphs([['The dome opens.'], ['## Hours'], ['1. Item'], ['> Quote']])).toBe(
      'The dome opens.\n\n\\## Hours\n\n1\\. Item\n\n\\> Quote',
    );
  });

  it('escapes the block syntax at the start of a line after a line break', () => {
    expect(exportParagraphs([['Opening hours', '- Monday', '==='], ['A # B']])).toBe(
      'Opening hours\n\\- Monday\n\\===\n\nA # B',
    );
  });

  it('leaves text after the start of a line', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        getRoot().append(
          createParagraphNode().append(
            createTextNode('Bold').toggleFormat('bold'),
            createTextNode('## not a heading'),
          ),
        );
      },
      { discrete: true },
    );

    expect(editor.read(() => convertToMarkdownString(transformers))).toBe(
      '**Bold**## not a heading',
    );
  });

  it('leaves formatted text, which starts with its own syntax', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        getRoot().append(
          createParagraphNode().append(createTextNode('## Hours').toggleFormat('bold')),
        );
      },
      { discrete: true },
    );

    expect(editor.read(() => convertToMarkdownString(transformers))).toBe('**## Hours**');
  });

  it('keeps escaped block syntax across an import and an export', () => {
    expect(roundTrip('\\## Hours\n\n1\\. Item\n\n\\- Item\n\n\\> Quote')).toBe(
      '\\## Hours\n\n1\\. Item\n\n\\- Item\n\n\\> Quote',
    );
  });

  it('escapes block syntax at the start of a list item and a blockquote', () => {
    expect(roundTrip('- \\# Hash\n\n> \\# Hash')).toBe('- \\# Hash\n\n> \\# Hash');
  });

  it('leaves the text of a heading, which can’t start a block', () => {
    expect(roundTrip('## \\# Hash\n\n## 1. Intro')).toBe('## # Hash\n\n## 1. Intro');
  });

  it('leaves the text of a link and of a code block', () => {
    expect(roundTrip('[# Hash](https://example.com)\n\n```\n# Comment\n```')).toBe(
      '[# Hash](https://example.com)\n\n```\n# Comment\n```',
    );
  });

  it('leaves real block syntax', () => {
    expect(roundTrip('## Hours\n\n- Item\n\n1. Item\n\n> Quote')).toBe(
      '## Hours\n\n- Item\n\n1. Item\n\n> Quote',
    );
  });
  it('leaves inline code, which Lexical exports verbatim', () => {
    expect(roundTrip('Match `\\\\` and `\\_` in text')).toBe('Match `\\\\` and `\\_` in text');
  });

  it('removes the escapes that are not needed in text, including in a heading and a link', () => {
    expect(roundTrip('a\\_b \\_c\\_ C:\\\\d\n\n## e\\_f\n\n[g\\_h](https://example.com)')).toBe(
      'a_b \\_c\\_ C:\\d\n\n## e_f\n\n[g_h](https://example.com)',
    );
  });

  it('uses asterisks for italic text within a word', () => {
    expect(
      exportTextNodes([
        ['a'],
        ['b', 'italic'],
        ['c_d', 'italic', 'bold'],
        ['e'],
        [' '],
        ['f', 'italic'],
        [' g'],
      ]),
    ).toBe('a*b**c_d***e _f_ g');
  });

  it('uses asterisks for italic text at the start or the end of a word', () => {
    expect(exportTextNodes([['a', 'italic'], ['b'], [' '], ['c'], ['d', 'italic']])).toBe(
      '*a*b c*d*',
    );
  });

  it('uses underscores for italic text with whitespace inside its delimiters', () => {
    expect(exportTextNodes([['a'], [' b ', 'italic'], ['c']])).toBe('a _b_ c');
  });

  it('leaves the block syntax that can’t be nested in a blockquote or a list item', () => {
    const markdown =
      '> - a\n> - b\n\n> ```\n> code\n> ```\n\n> # Heading\n\n> > Quote\n\n> 1. a\n\n> * a\n\n' +
      '> ---\n\n> * * *\n\n- a\n  > Quote';

    expect(roundTrip(markdown)).toBe(markdown);
  });

  it('leaves an ordered list item with a parenthesis, which Lexical doesn’t support', () => {
    expect(roundTrip('1) a\n2) b')).toBe('1) a\n2) b');
  });

  it('closes the formats of formatted whitespace before the whitespace', () => {
    expect(exportTextNodes([['a', 'bold', 'italic'], [' ', 'bold'], ['b']])).toBe('**_a_** b');
    expect(
      exportTextNodes([
        ['a', 'bold'],
        ['  ', 'bold', 'italic'],
      ]),
    ).toBe('**a**  ');
  });

  it('escapes a bracket that would start a footnote reference with the next node', () => {
    expect(exportTextNodes([['x['], ['^1]']])).toBe('x\\[^1]');
    expect(
      exportTextNodes([
        ['x[', 'bold'],
        ['^1]', 'bold'],
      ]),
    ).toBe('**x\\[^1]**');
    // The syntax of a format comes between them
    expect(exportTextNodes([['x['], ['^1', 'bold'], [']']])).toBe('x[**^1**]');

    // A node with another style isn’t merged into the one before it
    const editor = createTestEditor();

    editor.update(
      () => {
        getRoot().append(
          createParagraphNode().append(
            createTextNode('x['),
            createTextNode('^1]').setStyle('color: red'),
          ),
        );
      },
      { discrete: true },
    );

    expect(editor.read(() => getRoot().getAllTextNodes().length)).toBe(2);
    expect(editor.read(() => convertToMarkdownString(transformers))).toBe('x\\[^1]');
  });

  it('keeps text that looks like a named character reference as text', () => {
    expect(exportParagraphs([['&copy; &nbsp; &amp;']])).toBe('\\&copy; \\&nbsp; \\&amp;');
    expect(roundTrip('\\&copy; \\&nbsp; **\\&amp;**')).toBe('\\&copy; \\&nbsp; **\\&amp;**');
  });

  it('keeps a named character reference as is across an import and an export', () => {
    const markdown = '&copy; 2026&nbsp;A **&amp;** [&copy;](u) \\&copy; \\\\&copy;';

    expect(roundTrip(markdown)).toBe(markdown);
    expect(roundTrip(markdown, { asEditor: true })).toBe(markdown);
  });

  it('keeps a named character reference as is in a table cell, unlike an escaped one', () => {
    const markdown = '| &copy; | \\&copy; |\n| --- | --- |\n| &nbsp;&amp; | `&copy;` \\&amp; |';

    expect(roundTrip(markdown)).toBe(markdown);
  });

  it('writes a reference beside a delimiter run that would not open or close otherwise', () => {
    // https://github.com/sveltia/sveltia-cms/issues/1244
    expect(exportTextNodes([['これは'], ['「大事なこと」', 'bold'], ['です。']])).toBe(
      'これ&#12399;**「大事なこと」**&#12391;す。',
    );
    expect(exportTextNodes([['a'], ['"quoted"', 'bold'], ['b']])).toBe('&#97;**"quoted"**&#98;');
    expect(exportTextNodes([['これは'], ['『本』', 'italic'], ['です。']])).toBe(
      'これ&#12399;_『本』_&#12391;す。',
    );
    // An emoji is a symbol, not a word character, though half of its surrogate pair would be
    expect(exportTextNodes([['a'], ['\u{1F600}b', 'italic'], [' ']])).toBe('&#97;_\u{1F600}b_ ');
  });

  it('reads the bold text back as the editor imports it, as CommonMark does', () => {
    const markdown = exportTextNodes([['これは'], ['「大事なこと」', 'bold'], ['です。']]);
    const editor = createTestEditor();

    editor.update(
      () => convertFromMarkdownString(markdown, transformers, undefined, MARKDOWN_IMPORT_OPTIONS),
      { discrete: true },
    );

    expect(
      editor.read(() =>
        getRoot()
          .getAllTextNodes()
          .map((node) => [node.getTextContent(), node.hasFormat('bold')]),
      ),
    ).toEqual([
      ['これは', false],
      ['「大事なこと」', true],
      ['です。', false],
    ]);
  });

  it('writes no reference beside a node it tidies up, which Lexical can’t see into', () => {
    // Current behavior, until Lexical applies the references to the output of `exportFormat()`:
    // the escape before `_` is removed, but the closing `**` is read as literal asterisks
    // https://github.com/meta/lexical/issues/10098
    expect(exportTextNodes([['「a」', 'bold'], ['snake_case']])).toBe('**「a」**snake_case');
    // A node without anything to tidy up next to it still gets its reference
    expect(exportTextNodes([['「a」', 'bold'], ['b'], ['snake_case', 'italic']])).toBe(
      '**「a」**&#98;*snake_case*',
    );
  });

  it('keeps the formats around whitespace before a link across an import and an export', () => {
    expect(roundTrip('**_a_ [b](u)**', { asEditor: true })).toBe('**_a_** **[b](u)**');
    expect(roundTrip('**a _b_ [c](u)**', { asEditor: true })).toBe('**a _b_** **[c](u)**');
    expect(roundTrip('**`a` [b](u)**', { asEditor: true })).toBe('**`a`** **[b](u)**');
    expect(roundTrip('_~~a~~ [b](u)_', { asEditor: true })).toBe('_~~a~~_ _[b](u)_');
    expect(roundTrip('**_a_ [b](u)** c', { asEditor: true })).toBe('**_a_** **[b](u)** c');
  });
});
