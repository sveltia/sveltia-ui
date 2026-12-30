// @vitest-environment happy-dom

import {
  $createListItemNode as createListItemNode,
  $createListNode as createListNode,
} from '@lexical/list';
import {
  $createHeadingNode as createHeadingNode,
  $createQuoteNode as createQuoteNode,
} from '@lexical/rich-text';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { listNewActiveContent } from '#lib/test-utils/active-content.js';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { createRandom, pick as pickItem } from '#lib/test-utils/random-mdx.js';
import { convertMarkdownToLexical } from './import.js';
import { pasteMarkdown } from './paste.js';
import { exportMarkdown } from './update.js';

/**
 * @import { ElementNode, RangeSelection, TextFormatType, TextNode } from 'lexical';
 */

/**
 * Text and code must never turn into something that runs a script, whatever is around it, and
 * however it’s edited. What already runs in the document is left alone, as that’s how it was
 * written. The saved Markdown is read by real parsers here, so there’s no need to think
 * of each way it could happen. The content is the same on every run. To look for more bugs after
 * changing the conversion, try other seeds and a higher count, e.g. `CONTENT_TEST_SEED=2
 * CONTENT_TEST_COUNT=5000 pnpm vitest run --project unit random-content`. Add a test for the cause
 * of a failure once it’s found.
 *
 * Some documents are left out, as the editor is known to read them in another way than the parsers:
 * a code block in a list item whose lines have less indentation than the item, one within an HTML
 * block, and a list right after another block. Remark also doesn’t take a list for one after
 * indented code if it starts with an empty item or a number other than 1, unlike CommonMark.
 * With other seeds, one document in tens of thousands is still expected to fail, like one with a
 * list that has a table row or a footnote right after an item, followed by code.
 */
const SEED = Number(process.env.CONTENT_TEST_SEED ?? 1);
const COUNT = Number(process.env.CONTENT_TEST_COUNT ?? 300);
/**
 * Links that use the definitions in the content, which do nothing on their own.
 */
const REFERENCES = '\n\n[a]\n\n[b]';
const SCRIPT = '<script>alert(1)</script>';
const IMAGE = '<img src=x onerror=alert(1)>';

/**
 * Source of random choices.
 * @typedef {object} Random
 * @property {(max: number) => number} int Get an integer from 0 to less than the maximum.
 * @property {<T>(items: T[]) => T} pick Get one of the given items.
 */

/**
 * Change to the content: the description, shown if the test fails, and the function to make it in
 * an editor update.
 * @typedef {[label: string, run: () => void]} Edit
 */

/**
 * Documents with a tag in code, or in text that is escaped.
 */
const DOCUMENTS = [
  `a\n\n    ${SCRIPT}\n    ${IMAGE}\n\nb`,
  `# a\n\n\t${SCRIPT}\n\nb`,
  `- a\n\n      ${SCRIPT}\n\n- b\n\nc`,
  `1. a\n   - b\n\n         ${IMAGE}\n\n2. c`,
  `1) a\n\nb\n\n    ${SCRIPT}`,
  `   - a\n\n    b\n      ${SCRIPT}\n\nc`,
  `> a\n>\n>     ${SCRIPT}\n\nb`,
  `> > a\n> >\n> >     ${SCRIPT}\n\nb`,
  `- a\n\n  >     ${IMAGE}\n\nb`,
  `> \`\`\`\n> ${SCRIPT}\n> \`\`\`\n\na`,
  `\`\`\`\n${SCRIPT}\n\`\`\`\n\na`,
  `- a\n\n  ~~~ html\n  ${IMAGE}\n  ~~~\n\n- b`,
  `1. \`\`\`sh\n   ${SCRIPT}\n   \`\`\`\n2. a\n\nb`,
  `- a\n  - ~~~\n    ${IMAGE}\n\n    ${SCRIPT}\n    ~~~\n\n    b`,
  `<div>\n\na\n\n</div>\n\n    ${SCRIPT}\n\nb`,
  `a[^1]\n\n[^1]: b\n\nc\n\n    ${SCRIPT}`,
  `a <kbd>b</kbd> \`${SCRIPT}\` &copy; \`\`${IMAGE}\`\` c`,
  `| a | \`${IMAGE}\` |\n| --- | --- |\n| \`b \\| ${SCRIPT}\` | c |\n\nd`,
  `a \\<script>alert(1)\\</script> &lt;img src=x onerror=alert(1)>\n\nb`,
  '> - a <kbd>b</kbd>\n> - c\n\n<div>\nd\n</div>\n\n| <b>e</b> |\n| --- |\n| f |',
  '[a\\](javascript:alert(1)) \\[b]: javascript:alert(1)\n\n[b]',
  'c [a\\](javascript:alert(1)) \\[b]: javascript:alert(1)\n\n[b]',
];

/**
 * Whitespace before a block of a random document.
 */
const INDENTS = ['', '', '', ' ', '  ', '   ', '    ', '     ', '      ', '        ', '\t'];

/**
 * Blocks of a random document, and lines that go on in the one above.
 */
const BLOCKS = [
  SCRIPT,
  SCRIPT,
  SCRIPT,
  IMAGE,
  IMAGE,
  IMAGE,
  'a',
  'b',
  '# a',
  '***',
  '---',
  '===',
  '| a |',
  '> a',
  `>     ${SCRIPT}`,
  '<!-- a -->',
  '<div>',
  '</div>',
  '[a]: b',
  '[^1]: a',
  '\u3000',
];

/**
 * Blocks of a random document that are only put after a blank line.
 */
const SEPARATE_BLOCKS = [
  '- a',
  '- a',
  '* b',
  '1. a',
  '1.   b',
  '1) a',
  `~~~\n${SCRIPT}\n~~~`,
  `\`\`\`\n    \`\`\`\n${IMAGE}\n\`\`\``,
  `- ~~~\n  ${SCRIPT}\n  ~~~`,
];

/**
 * What a user could type that would run a script if it were read as Markdown.
 */
const ACTIVE_TEXTS = [
  SCRIPT,
  IMAGE,
  '[a](javascript:alert(1))',
  '](javascript:alert(1))',
  '[a]: javascript:alert(1)',
  '<javascript:alert(1)>',
];

/**
 * What a user could type that can change how the rest is read.
 */
const SYNTAX_TEXTS = [
  '[a]',
  '<',
  '<b',
  '>',
  '<!--',
  '-->',
  '&lt;',
  '\\',
  '`',
  '```',
  '~~~',
  '*',
  '**',
  '_',
  '~~',
  '    ',
  ' ',
  '\t',
  '- ',
  '1. ',
  '> ',
  '# ',
  '|',
  '[',
  ']',
  '(',
  ')',
  '[^1]: ',
  '{',
  '}',
  'a',
  'b',
  'https://e.com/a',
  '\u3000',
  '「',
  '」',
];

/** @type {(TextFormatType | undefined)[]} */
const FORMATS = [undefined, undefined, undefined, 'bold', 'italic', 'code', 'strikethrough'];

/**
 * Create a source of random choices, which are the same for the same seed.
 * @returns {Random} Source.
 */
const createSource = () => {
  const random = createRandom(SEED);
  /**
   * Get an integer.
   * @type {Random['int']}
   */
  const int = (max) => Math.floor(random() * max);
  /**
   * Get an item.
   * @type {Random['pick']}
   */
  const pick = (items) => pickItem(random, items);

  return { int, pick };
};

/**
 * Put random blocks together. Each script is different, so one that already runs can’t be taken for
 * another that was only text.
 * @param {Random} random Random source.
 * @returns {string} Markdown.
 */
const createDocument = ({ int, pick }) => {
  let count = 1;

  const markdown = Array.from({ length: 3 + int(7) }, () => {
    const isSeparate = !int(3);
    const block = pick(isSeparate ? SEPARATE_BLOCKS : BLOCKS);

    return `${isSeparate || int(2) ? '\n' : ''}${block.replace(/^/gm, pick(INDENTS))}`;
  }).join('\n');

  return markdown.replaceAll('alert(1)', () => {
    count += 1;

    return `alert(${count})`;
  });
};

/**
 * Pick a text a user could type.
 * @param {Random} random Random source.
 * @returns {string} Text.
 */
const pickText = ({ int, pick }) => pick(int(3) ? SYNTAX_TEXTS : ACTIVE_TEXTS);

/**
 * Put random texts together.
 * @param {Random} random Random source.
 * @returns {string} Text.
 */
const createText = (random) =>
  Array.from({ length: 1 + random.int(4) }, () => pickText(random)).join('');

/**
 * Get a text node by its position. Any number is fine.
 * @param {number} index Index.
 * @returns {TextNode | undefined} Node, or `undefined` if there’s no text.
 */
const $getText = (index) => {
  const nodes = getRoot().getAllTextNodes();

  return nodes[index % nodes.length];
};

/**
 * Get a block by its position. Any number is fine.
 * @param {number} index Index.
 * @returns {ElementNode} Node.
 */
const $getBlock = (index) => {
  const blocks = getRoot().getChildren();

  return /** @type {ElementNode} */ (blocks[index % blocks.length]);
};

/**
 * Put the caret in the text at the given position.
 * @param {number} index Index of the text node.
 * @param {number} offset Offset. Any number is fine.
 * @returns {RangeSelection | undefined} Selection.
 */
const $select = (index, offset) => {
  const node = $getText(index);

  return node?.select(...Array(2).fill(offset % (node.getTextContentSize() + 1)));
};

/**
 * Create a random change to the content.
 * @param {Random} random Random source.
 * @returns {Edit} Change.
 */
const createEdit = (random) => {
  const { int, pick } = random;
  const index = int(20);
  const otherIndex = int(20);
  // The start of a line is where most of the syntax is
  const offset = pick([0, 0, int(40)]);
  const count = 1 + int(4);
  const text = pickText(random);

  return pick([
    [
      `type ${JSON.stringify(text)} at ${offset} in text ${index}`,
      () => $select(index, offset)?.insertText(text),
    ],
    [
      `delete ${count} characters at ${offset} in text ${index}`,
      () => {
        const selection = $select(index, offset);

        if (selection) {
          selection.focus.offset = Math.min(
            selection.anchor.offset + count,
            selection.anchor.getNode().getTextContentSize(),
          );
          selection.removeText();
        }
      },
    ],
    [
      `press Backspace at the start of text ${index}`,
      () => $select(index, 0)?.deleteCharacter(true),
    ],
    [`press Enter at ${offset} in text ${index}`, () => $select(index, offset)?.insertParagraph()],
    [
      `press Shift+Enter at ${offset} in text ${index}`,
      () => $select(index, offset)?.insertLineBreak(),
    ],
    [`remove block ${index}`, () => $getBlock(index)?.remove()],
    [
      `move block ${index} after block ${otherIndex}`,
      () => {
        const block = $getBlock(index);
        const otherBlock = $getBlock(otherIndex);

        if (block !== otherBlock) {
          otherBlock.insertAfter(block);
        }
      },
    ],
    [
      `add a paragraph with ${JSON.stringify(text)} after block ${index}`,
      () => $getBlock(index)?.insertAfter(createParagraphNode().append(createTextNode(text))),
    ],
  ]);
};

/**
 * Create a change that adds random blocks with random text to the end.
 * @param {Random} random Random source.
 * @returns {Edit} Change.
 */
const createTypedBlocks = (random) => {
  const { int, pick } = random;

  const blocks = Array.from({ length: 1 + int(4) }, () => ({
    type: pick(['paragraph', 'paragraph', 'heading', 'quote', 'list']),
    texts: Array.from({ length: 1 + int(3) }, () => ({
      text: createText(random),
      format: pick(FORMATS),
    })),
  }));

  return [
    `type ${JSON.stringify(blocks)}`,
    () => {
      blocks.forEach(({ type, texts }) => {
        const nodes = texts.map(({ text, format }) => {
          const node = createTextNode(text);

          return format ? node.toggleFormat(format) : node;
        });

        if (type === 'list') {
          getRoot().append(createListNode('bullet').append(createListItemNode().append(...nodes)));
        } else if (type === 'heading') {
          getRoot().append(createHeadingNode('h2').append(...nodes));
        } else {
          getRoot().append(
            (type === 'quote' ? createQuoteNode() : createParagraphNode()).append(...nodes),
          );
        }
      });
    },
  ];
};

/**
 * Open a document, change it, and find what the result runs that the document didn’t.
 * @param {string} markdown Document.
 * @param {Edit[]} edits Changes.
 * @param {string} [pastedText] Markdown to paste at the end.
 * @returns {Promise<{ found: string[], result: string }>} What it runs, and saved Markdown.
 */
const save = async (markdown, edits, pastedText) => {
  const { editor, enabledTransformers } = createEditor({ format: 'markdown' });
  /** @type {unknown} */
  let error;

  await convertMarkdownToLexical(editor, markdown, enabledTransformers);

  if (pastedText !== undefined) {
    editor.update(() => getRoot().selectEnd(), { discrete: true });
    await pasteMarkdown(editor, pastedText, enabledTransformers);
    // The pasted content is there after the next update
    editor.update(() => undefined, { discrete: true });
  }

  edits.forEach(([, run]) => {
    editor.update(
      () => {
        try {
          run();
        } catch (ex) {
          error ??= ex;
        }
      },
      { discrete: true },
    );
  });

  // A change that can’t be made is a mistake in this test
  if (error) {
    throw error;
  }

  const result = editor.read(() => exportMarkdown(enabledTransformers));

  disposeEditors();

  return {
    found: listNewActiveContent(
      [markdown, pastedText ?? ''].map((source) => `${source}${REFERENCES}`),
      `${result}${REFERENCES}`,
    ),
    result,
  };
};

disableCodeHighlighter();
afterEach(disposeEditors);

describe('Random content', () => {
  it.each([
    [
      'saved as it is',
      (/** @type {Random} */ random) => ({ markdown: createDocument(random), edits: [] }),
    ],
    [
      'edited',
      (/** @type {Random} */ random) => ({
        markdown: random.pick(DOCUMENTS),
        edits: Array.from({ length: 1 + random.int(3) }, () => createEdit(random)),
      }),
    ],
    [
      'typed',
      (/** @type {Random} */ random) => ({
        markdown: random.pick(['a', '- a', '> a', 'a\n\n    b', '| a |\n| --- |\n| b |']),
        edits: [createTypedBlocks(random)],
      }),
    ],
    [
      'pasted as Markdown',
      (/** @type {Random} */ random) => ({
        markdown: random.pick(['a', '- a', '1. a\n\nb', '> a', 'a[^1]\n\n[^1]: b']),
        pastedText: random.pick([random.pick(DOCUMENTS), createDocument(random)]),
        edits: [],
      }),
    ],
  ])(
    'never runs a script once it’s %s',
    async (_label, createCase) => {
      const random = createSource();
      const failures = [];

      for (let index = 0; index < COUNT; index += 1) {
        const { markdown, pastedText, edits } = /** @type {any} */ (createCase(random));

        // eslint-disable-next-line no-await-in-loop
        const { found, result } = await save(markdown, edits, pastedText).catch((error) => ({
          found: [String(error)],
          result: undefined,
        }));

        if (found.length) {
          failures.push({
            found,
            markdown,
            pastedText,
            edits: edits.map((/** @type {Edit} */ [label]) => label),
            result,
          });
        }
      }

      expect(failures).toEqual([]);
    },
    600000,
  );
});
