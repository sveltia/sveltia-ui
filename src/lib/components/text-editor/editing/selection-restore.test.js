import {
  createEditor,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  $getSelection as getSelection,
  $isRangeSelection as isRangeSelection,
  $setSelection as setSelection,
} from 'lexical';
import { describe, expect, it } from 'vitest';
import { $restoreSelection, saveSelection } from './selection.js';

/**
 * @import { LexicalEditor, RangeSelection, TextNode } from 'lexical';
 * @import { TextEditorStore } from '#lib/typedefs.js';
 */

/**
 * Create an editor holding “Hello World” in a paragraph, with the given part of the text selected.
 * @param {number} start Selection start.
 * @param {number} end Selection end.
 * @returns {{ editor: LexicalEditor, text: () => TextNode }} Editor, and a function returning the
 * text node within an update.
 */
const createTextEditor = (start, end) => {
  const editor = createEditor({
    namespace: 'test',
    /**
     * Throw the error.
     * @param {Error} error Error.
     * @throws {Error} Always.
     */
    onError: (error) => {
      throw error;
    },
  });

  /** @type {string} */
  let key = '';

  editor.update(
    () => {
      const text = createTextNode('Hello World');

      key = text.getKey();
      getRoot().append(createParagraphNode().append(text));
      text.select(start, end);
    },
    { discrete: true },
  );

  return {
    editor,
    /**
     * Get the text node.
     * @returns {TextNode} Node.
     */
    text: () =>
      /** @type {TextNode} */ (
        getRoot()
          .getAllTextNodes()
          .find((n) => n.getKey() === key)
      ),
  };
};

/**
 * Restore the given selection after clearing it, and get the selected text.
 * @param {LexicalEditor} editor Editor.
 * @param {RangeSelection | null} saved Saved selection.
 * @param {() => void} [change] Change to make before restoring.
 * @returns {string | null} Selected text, or `null` without a text selection.
 */
const restore = (editor, saved, change) => {
  /** @type {string | null} */
  let selected = null;

  editor.update(
    () => {
      setSelection(null);
      change?.();
      $restoreSelection(saved);

      const selection = getSelection();

      selected = isRangeSelection(selection) ? selection.getTextContent() : null;
    },
    { discrete: true },
  );

  return selected;
};

describe('saveSelection() and $restoreSelection()', () => {
  it('restores the saved text selection', () => {
    const { editor } = createTextEditor(6, 11);
    const saved = saveSelection(/** @type {TextEditorStore} */ ({ editor, useRichText: true }));

    expect(restore(editor, saved)).toBe('World');
  });

  it('saves nothing in the plain text mode or without the editor', () => {
    const { editor } = createTextEditor(6, 11);

    expect(
      saveSelection(/** @type {TextEditorStore} */ ({ editor, useRichText: false })),
    ).toBeNull();
    expect(saveSelection(/** @type {TextEditorStore} */ ({ useRichText: true }))).toBeNull();
    expect(restore(editor, null)).toBeNull();
  });

  it('keeps the current selection once the text is shorter than the saved offsets', () => {
    const { editor, text } = createTextEditor(6, 11);
    const saved = saveSelection(/** @type {TextEditorStore} */ ({ editor, useRichText: true }));

    expect(
      restore(editor, saved, () => {
        text().setTextContent('Hello');
      }),
    ).toBeNull();
  });

  it('keeps the current selection once the selected node has been removed', () => {
    const { editor, text } = createTextEditor(6, 11);
    const saved = saveSelection(/** @type {TextEditorStore} */ ({ editor, useRichText: true }));

    expect(
      restore(editor, saved, () => {
        const paragraph = text().getParentOrThrow();

        text().remove();
        paragraph.select();
      }),
    ).toBe('');
  });

  it('restores a selection on an element within its children', () => {
    const { editor } = createTextEditor(0, 0);
    /** @type {RangeSelection | null} */
    let saved = null;

    editor.update(
      () => {
        getRoot().select(0, 1);
        saved = /** @type {RangeSelection} */ (getSelection()).clone();
      },
      { discrete: true },
    );
    expect(restore(editor, saved)).toBe('Hello World');
    expect(
      restore(editor, saved, () => {
        getRoot().getFirstChildOrThrow().remove();
        getRoot().append(createParagraphNode()).selectEnd();
      }),
    ).toBe('');
  });
});
