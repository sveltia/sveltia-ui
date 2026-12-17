// @vitest-environment happy-dom

import {
  $createListItemNode as createListItemNode,
  $createListNode as createListNode,
  $insertList as insertList,
} from '@lexical/list';
import {
  $createHeadingNode as createHeadingNode,
  $createQuoteNode as createQuoteNode,
} from '@lexical/rich-text';
import {
  $getRoot as getRoot,
  $isParagraphNode as isParagraphNode,
  $isTextNode as isTextNode,
} from 'lexical';
import { $toggleLink as toggleLink } from '@lexical/link';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { createDocuments, createRandom, getCode, isValidMdx, pick } from '#lib/test-utils/mdx.js';
import { convertMarkdownToLexical } from './import.js';
import { findMdxIssue } from './markdown/mdx/issues.js';
import { findMdxTokens } from './markdown/mdx/tokens.js';
import { exportMarkdown } from './update.js';

/**
 * @import { ParagraphNode, RangeSelection, TextNode } from 'lexical';
 * @import { Random } from '#lib/test-utils/mdx.js';
 */

/**
 * The bugs in the conversion are mostly in combinations nobody thinks of, like a blockquote right
 * before a closing tag, so these tests put together random documents and edits. They’re the same on
 * every run. To look for more bugs after changing the conversion, try other seeds and a higher
 * count, e.g. `MDX_TEST_SEED=11 MDX_TEST_COUNT=5000 pnpm vitest run --project unit mdx-random`. A
 * failure lists the shortest documents first; add the cause to `mdx.test.js` once it’s found.
 * An edit can still break the syntax within a nested block the editor has as text, like a list in a
 * blockquote, so the markers of such a block are left alone; see {@link $getTextNodes}. With other
 * seeds, some edits are still expected to fail, mostly in the lines of such a block.
 */
// With this seed, the tests fail if any of the main fixes is removed, which not every seed does
const SEED = Number(process.env.MDX_TEST_SEED ?? 10);
const COUNT = Number(process.env.MDX_TEST_COUNT ?? 200);

/**
 * A document or an edit that failed.
 * @typedef {{ input: string, output: string, edit?: string }} Failure
 */

/**
 * Expect no failure, or show the shortest ones.
 * @param {Failure[]} failures Failures.
 */
const expectNoFailures = (failures) => {
  const examples = failures.sort((a, b) => a.input.length - b.input.length).slice(0, 5);

  expect({ count: failures.length, examples }).toEqual({ count: 0, examples: [] });
};

/**
 * Get the MDX syntax in the given document, regardless of whitespace and blockquote markers.
 * @param {string} markdown MDX.
 * @returns {string[]} Source of each piece.
 */
const getSyntax = (markdown) =>
  findMdxTokens(markdown).tokens.map(({ start, end }) =>
    markdown.slice(start, end).replace(/[\s>]/g, ''),
  );

/**
 * Open the given document in a new editor, change it, and export the content.
 * @param {string} input MDX.
 * @param {() => void} [edit] Function to change the content.
 * @returns {Promise<string>} MDX.
 */
const convert = async (input, edit) => {
  const { editor, enabledTransformers } = createEditor({ format: 'mdx' });

  await convertMarkdownToLexical(editor, input, enabledTransformers);

  if (edit) {
    editor.update(edit, { discrete: true });
  }

  const output = editor.read(() => exportMarkdown(enabledTransformers));

  disposeEditors();

  return output;
};

/**
 * Get the text nodes that can be changed: all but the markers of nested blocks.
 * @returns {TextNode[]} Nodes.
 */
const $getTextNodes = () =>
  getRoot()
    .getAllTextNodes()
    .filter((node) => !/^\s*(?:[->|+*]\s*|\d+\.\s*)+$/.test(node.getTextContent()));

/**
 * Text to be typed, all of which would be MDX or Markdown syntax if it wasn’t escaped.
 */
const TYPED_TEXTS = [
  'a',
  ' {x',
  '{',
  '}',
  '<',
  '<3',
  '<b>',
  '\\',
  '`',
  '# ',
  '- ',
  '> ',
  'export it ',
];

/**
 * Type text at the start or the end of a random piece of text.
 * @param {Random} random Random number generator.
 * @returns {string} Description of the edit.
 */
const $typeText = (random) => {
  const nodes = $getTextNodes().filter((node) => node.isSimpleText() && !node.hasFormat('code'));
  const text = pick(random, TYPED_TEXTS);

  if (!nodes.length) {
    return 'nothing';
  }

  const node = pick(random, nodes);
  const content = node.getTextContent();
  const offset = random() < 0.5 ? 0 : content.length;

  node.select(offset, offset).insertText(text);

  return `type ${JSON.stringify(text)} at ${offset} of ${JSON.stringify(content)}`;
};

/**
 * Changes to a paragraph.
 * @type {Record<string, (paragraph: ParagraphNode) => void>}
 */
const PARAGRAPH_EDITS = {
  /**
   * Turn the paragraph into a heading.
   * @param {ParagraphNode} paragraph Paragraph.
   */
  heading: (paragraph) => {
    paragraph.replace(createHeadingNode('h2'), true);
  },
  /**
   * Turn the paragraph into a blockquote.
   * @param {ParagraphNode} paragraph Paragraph.
   */
  blockquote: (paragraph) => {
    paragraph.replace(createQuoteNode(), true);
  },
  /**
   * Turn the paragraph into a list.
   * @param {ParagraphNode} paragraph Paragraph.
   */
  list: (paragraph) => {
    const list = createListNode('number');

    paragraph.replace(list);
    list.append(createListItemNode().append(...paragraph.getChildren()));
  },
  /**
   * Make the paragraph bold.
   * @param {ParagraphNode} paragraph Paragraph.
   */
  bold: (paragraph) => {
    paragraph.select(0, paragraph.getChildrenSize()).formatText('bold');
  },
  /**
   * Merge the paragraph with the next one.
   * @param {ParagraphNode} paragraph Paragraph.
   */
  merge: (paragraph) => {
    const next = paragraph.getNextSibling();

    if (isParagraphNode(next)) {
      paragraph.append(...next.getChildren());
      next.remove();
    }
  },
  /**
   * Split the paragraph in the middle of a piece of text.
   * @param {ParagraphNode} paragraph Paragraph.
   */
  split: (paragraph) => {
    const node = /** @type {TextNode | undefined} */ (
      paragraph
        .getAllTextNodes()
        .find((textNode) => isTextNode(textNode) && textNode.isSimpleText())
    );

    if (node) {
      const offset = Math.floor(node.getTextContentSize() / 2);

      node.select(offset, offset).insertParagraph();
    }
  },
};

/**
 * Changes to the selected content.
 * @type {Record<string, (selection: RangeSelection) => void>}
 */
const SELECTION_EDITS = {
  /**
   * Make the selection bold.
   * @param {RangeSelection} selection Selection.
   */
  bold: (selection) => {
    selection.formatText('bold');
  },
  /**
   * Turn the selection into code.
   * @param {RangeSelection} selection Selection.
   */
  code: (selection) => {
    selection.formatText('code');
  },
  /**
   * Add a link to the selection.
   */
  link: () => {
    toggleLink('https://example.com');
  },
  /**
   * Remove the selection.
   * @param {RangeSelection} selection Selection.
   */
  remove: (selection) => {
    selection.removeText();
  },
  /**
   * Replace the selection with a line break, like the Shift+Enter keys.
   * @param {RangeSelection} selection Selection.
   */
  lineBreak: (selection) => {
    selection.insertLineBreak();
  },
  /**
   * Replace the selection with a new block, like the Enter key.
   * @param {RangeSelection} selection Selection.
   */
  paragraph: (selection) => {
    selection.insertParagraph();
  },
  /**
   * Turn the selected blocks into a list.
   */
  list: () => {
    insertList('bullet');
  },
};

/**
 * Change up to three neighboring pieces of text.
 * @param {Random} random Random number generator.
 * @returns {string} Description of the edit.
 */
const $changeSelection = (random) => {
  const nodes = $getTextNodes();
  const edit = pick(random, Object.keys(SELECTION_EDITS));

  if (!nodes.length) {
    return 'nothing';
  }

  const start = Math.floor(random() * nodes.length);
  const first = nodes[start];
  const last = nodes[Math.min(start + Math.floor(random() * 3), nodes.length - 1)];
  const selection = first.select(0, 0);

  selection.focus.set(last.getKey(), last.getTextContentSize(), 'text');

  const description = `${edit} from ${JSON.stringify(first.getTextContent())} to ${JSON.stringify(
    last.getTextContent(),
  )}`;

  SELECTION_EDITS[edit](selection);

  return description;
};

describe('MDX with random documents', () => {
  beforeEach(() => {
    // Lexical logs an error in an update instead of throwing it
    vi.spyOn(console, 'error').mockImplementation((error) => {
      throw error;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    disposeEditors();
  });

  it('keeps documents valid, with all their syntax and code', { timeout: 600000 }, async () => {
    /** @type {Failure[]} */
    const failures = [];

    await createDocuments(createRandom(SEED), COUNT).reduce(async (previous, input) => {
      await previous;

      const output = await convert(input);

      if (
        !isValidMdx(output) ||
        getSyntax(output).join() !== getSyntax(input).join() ||
        getCode(output).join('\n\n') !== getCode(input).join('\n\n')
      ) {
        failures.push({ input, output });
      }
    }, Promise.resolve());

    expectNoFailures(failures);
  });

  // An edit can split an element, which the editor can’t prevent, so these have no closing tags
  it('keeps documents valid when text is typed', { timeout: 600000 }, async () => {
    const random = createRandom(SEED);
    /** @type {Failure[]} */
    const failures = [];

    await createDocuments(random, COUNT, { hasElements: false }).reduce(async (previous, input) => {
      await previous;

      let edit = '';

      const output = await convert(input, () => {
        edit = $typeText(random);
      });

      if (!isValidMdx(output)) {
        failures.push({ input, output, edit });
      }
    }, Promise.resolve());

    expectNoFailures(failures);
  });

  it('keeps documents valid when a paragraph is changed', { timeout: 600000 }, async () => {
    const random = createRandom(SEED);
    /** @type {Failure[]} */
    const failures = [];

    await createDocuments(random, COUNT, { hasElements: false }).reduce(async (previous, input) => {
      await previous;

      const edit = pick(random, Object.keys(PARAGRAPH_EDITS));

      const output = await convert(input, () => {
        const paragraphs = getRoot()
          .getChildren()
          .filter((node) => isParagraphNode(node));

        if (paragraphs.length) {
          PARAGRAPH_EDITS[edit](pick(random, paragraphs));
        }
      });

      if (!isValidMdx(output)) {
        failures.push({ input, output, edit });
      }
    }, Promise.resolve());

    expectNoFailures(failures);
  });

  /**
   * Make several edits in random documents, and find the documents with an unexpected result.
   * @param {object} args Arguments.
   * @param {boolean} args.hasElements Whether the documents have elements with two tags.
   * @param {(output: string) => boolean} args.isExpected Function to check the content after each
   * edit. The document isn’t edited further once it’s invalid.
   * @returns {Promise<Failure[]>} Failures.
   */
  const editDocuments = async ({ hasElements, isExpected }) => {
    const random = createRandom(SEED);
    /** @type {Failure[]} */
    const failures = [];

    await createDocuments(random, COUNT, { hasElements }).reduce(async (previous, input) => {
      await previous;

      const { editor, enabledTransformers } = createEditor({ format: 'mdx' });
      /** @type {string[]} */
      const edits = [];
      let isValid = true;

      await convertMarkdownToLexical(editor, input, enabledTransformers);

      while (isValid && edits.length < 4) {
        editor.update(
          () => {
            edits.push($changeSelection(random));
          },
          { discrete: true },
        );

        const output = editor.read(() => exportMarkdown(enabledTransformers));

        isValid = isValidMdx(output);

        if (!isExpected(output)) {
          failures.push({ input, output, edit: edits.join(', ') });

          break;
        }
      }

      disposeEditors();
    }, Promise.resolve());

    return failures;
  };

  it('keeps documents valid through several edits', { timeout: 600000 }, async () => {
    expectNoFailures(await editDocuments({ hasElements: false, isExpected: isValidMdx }));
  });

  // An edit can split an element, which the editor can’t prevent
  it('finds the issue if an element is split by an edit', { timeout: 600000 }, async () => {
    expectNoFailures(
      await editDocuments({
        hasElements: true,
        /**
         * Check if the content is valid, or the issue is found.
         * @param {string} output MDX.
         * @returns {boolean} Result.
         */
        isExpected: (output) => isValidMdx(output) || !!findMdxIssue(output),
      }),
    );
  });

  it('finds no issue in valid documents', () => {
    expect(
      createDocuments(createRandom(SEED), COUNT).filter((value) => findMdxIssue(value)),
    ).toEqual([]);
  });
});
