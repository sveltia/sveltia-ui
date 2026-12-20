// @vitest-environment happy-dom

import { $createLinkNode as createLinkNode } from '@lexical/link';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { createComponent } from '#lib/test-utils/editor-component.js';
import { convertMarkdownToLexical } from './import.js';
import { pasteMarkdown } from './paste.js';
import * as placeholders from './placeholder-chars.js';
import { exportMarkdown } from './update.js';

const { neutralizePlaceholderReferences, neutralizePlaceholders, PLACEHOLDER_REFERENCE, ...chars } =
  placeholders;

const {
  ESCAPED_BACKSLASH_PLACEHOLDER: BACKSLASH,
  SYNTAX_END_PLACEHOLDER: END,
  SYNTAX_START_PLACEHOLDER: START,
} = chars;

const TAG = '<details open ontoggle="alert(1)">';

/**
 * The tag encoded the way `maskSyntax()` does, as someone who knows the format could write it.
 */
const FORGED_TAG = `\u27E6${START}${[...TAG]
  .flatMap((char) => [...char.charCodeAt(0).toString(16).padStart(4, '0')])
  .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
  .join('')}${END}\u27E7`;

const components = [
  createComponent('my-note', /^::(.*?)$/m, {
    inline: false,
    around: ['::', ''],
  }),
];

/**
 * Import the given Markdown, edit the content, and export it.
 * @param {'markdown' | 'mdx'} format Format.
 * @param {string} markdown Markdown.
 * @param {boolean} isPaste Whether to paste the Markdown.
 * @returns {Promise<string>} Markdown.
 */
const convert = async (format, markdown, isPaste) => {
  const { editor, enabledTransformers } = createEditor({ format, components });

  if (isPaste) {
    editor.update(
      () => {
        getRoot().append(createParagraphNode());
        getRoot().selectEnd();
      },
      { discrete: true },
    );
    await pasteMarkdown(editor, markdown, enabledTransformers);
  } else {
    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
  }

  editor.update(
    () => {
      getRoot().append(createParagraphNode().append(createTextNode('edited')));
    },
    { discrete: true },
  );

  return editor.read(() => exportMarkdown(enabledTransformers));
};

afterEach(() => {
  disposeEditors();
});

describe('Placeholder characters', () => {
  it('are different, and reserved for internal use', () => {
    const values = Object.values(chars);

    expect(values.every((char) => /^[\uFDD0-\uFDEF]$/.test(char))).toBe(true);
    expect(new Set(values).size).toBe(values.length);
  });

  it.each(
    /** @type {['markdown' | 'mdx', string, string][]} */ ([
      ['mdx', 'encoded MDX syntax', `a ${FORGED_TAG} b`],
      ['mdx', 'encoded MDX syntax in a table', `| a ${FORGED_TAG} |\n| --- |`],
      ['markdown', 'a definition', `a & b\n\n[<${BACKSLASH}${TAG.slice(1)}]: c`],
      ['markdown', 'a component', `::<${BACKSLASH}${TAG.slice(1)}`],
      ['mdx', 'a component', `::\\<${BACKSLASH}${TAG.slice(1)}`],
    ]).flatMap(([format, label, markdown]) => [
      { format, label, markdown, action: 'imported', isPaste: false },
      { format, label, markdown, action: 'pasted', isPaste: true },
    ]),
  )(
    'don’t turn $label into a tag when $format is $action',
    async ({ format, markdown, isPaste }) => {
      const output = await convert(format, markdown, isPaste);

      expect(output).toContain('edited');
      expect(output).toContain('\uFFFD');
      expect(output).not.toContain(TAG.slice(0, 8));
      expect(output).not.toMatch(/[\uFDD0-\uFDEF]/);
    },
  );

  it.each([
    ['text', () => createTextNode(FORGED_TAG)],
    ['a link', () => createLinkNode(FORGED_TAG).append(createTextNode('a'))],
  ])('don’t turn %s added to a table cell into a tag', async (_label, createNode) => {
    const { editor, enabledTransformers } = createEditor({ format: 'mdx' });

    await convertMarkdownToLexical(editor, '| a |\n| --- |\n| b {c} |', enabledTransformers);
    editor.update(
      () => {
        getRoot().getAllTextNodes()[1].replace(createNode());
      },
      { discrete: true },
    );

    const output = editor.read(() => exportMarkdown(enabledTransformers));

    expect(output).toContain('{c} |');
    expect(output).not.toContain('<details');
  });

  it.each(/** @type {const} */ (['markdown', 'mdx']))(
    'leave the glyphs of an icon font alone in %s',
    async (format) => {
      const { editor, enabledTransformers } = createEditor({ format });
      const markdown = 'a \uE000\uE002\uE008 `\uE005` \uF8FF\n\n| \uE009 |\n| --- |';

      await expect(convertMarkdownToLexical(editor, markdown, enabledTransformers)).resolves.toBe(
        markdown,
      );
    },
  );
});

describe('neutralizePlaceholders()', () => {
  it('replaces the characters rather than deleting them', () => {
    expect(neutralizePlaceholders(`<${BACKSLASH}img>\uFDEF \uE002`)).toBe(
      '<\uFFFDimg>\uFFFD \uE002',
    );
  });
});

describe('PLACEHOLDER_REFERENCE', () => {
  it('matches the references to every reserved character, and no other', () => {
    const regex = new RegExp(`^${PLACEHOLDER_REFERENCE}$`);

    /**
     * Get the character codes whose references match.
     * @param {(code: number) => string} getReference Function to write a reference.
     * @returns {number[]} First code, last code and the number of codes.
     */
    const getRange = (getReference) => {
      const codes = Array.from({ length: 0x10000 }, (_, code) => code).filter((code) =>
        regex.test(getReference(code)),
      );

      return [codes[0], /** @type {number} */ (codes.at(-1)), codes.length];
    };

    const range = [0xfdd0, 0xfdef, 32];

    expect(getRange((code) => `&#${code};`)).toEqual(range);
    expect(getRange((code) => `&#x${code.toString(16)};`)).toEqual(range);
    expect(getRange((code) => `&#X000${code.toString(16).toUpperCase()};`)).toEqual(range);
  });

  it('is replaced by neutralizePlaceholderReferences()', () => {
    expect(neutralizePlaceholderReferences('a&#xFDD2;b&#064978;c&#65;')).toBe(
      'a\uFFFDb\uFFFDc&#65;',
    );
  });
});
