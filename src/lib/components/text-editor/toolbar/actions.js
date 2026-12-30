/**
 * Toolbar actions that work in both the rich text and plain text modes.
 */

import { $createParagraphNode as createParagraphNode, $insertNodes as insertNodes } from 'lexical';
import { $exportSelectedMarkdown } from '../conversion/selection.js';
import { focusEditor } from '../editing/caret.js';
import { insertComponent } from '../editing/raw-text-area.js';
import { $restoreLastSelection } from '../editing/selection.js';
import { $getSelectedTableCellKey } from '../editing/table.js';

/**
 * @import { LexicalEditor } from 'lexical';
 * @import { TextEditorComponent, TextEditorStore } from '#lib/typedefs.js';
 */

/**
 * @typedef {object} EditorAction
 * @property {(textArea: HTMLTextAreaElement) => void | Promise<void>} [raw] Edit the `<textarea>`
 * in the plain text mode, which also moves the focus there. Without it, nothing happens in the
 * plain text mode.
 * @property {(editor: LexicalEditor) => void | Promise<void>} rich Edit the Lexical editor in the
 * rich text mode.
 * @property {'after' | 'before' | false} [focus] When to move the focus back to the Lexical
 * editor: `after` the edit (default), `before` it, for an edit that applies to the selection the
 * focus restores, or not at all, for an edit that moves the focus on its own.
 */

/**
 * Run a toolbar action in the mode the editor is in.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {EditorAction} action Action.
 * @returns {Promise<void>} Nothing.
 */
export const runEditorAction = async (editorStore, { raw, rich, focus = 'after' }) => {
  const { editor, textArea, useRichText } = editorStore;

  if (!useRichText) {
    // `raw` is left out for an edit the plain text mode can’t make, like inserting a component
    // into HTML source. The toolbar is only enabled while the `<textarea>` is there, while
    // `TextEditor`’s `insertComponent()` can be called before it has been rendered, with nothing to
    // edit yet
    /* v8 ignore else */
    if (raw && textArea) {
      await raw(textArea);
    }

    return;
  }

  // The toolbar is only enabled while the editor is there. `TextEditor`’s `insertComponent()` can
  // be called before it has been created, in which case there is nothing to edit yet
  /* v8 ignore next 3 */
  if (!editor) {
    return;
  }

  if (focus === 'before') {
    await focusEditor(editor);
  }

  await rich(editor);

  if (focus === 'after') {
    await focusEditor(editor);
  }
};

/**
 * Move the focus back to the editor shown, the Lexical editor or the `<textarea>`, like after a
 * dialog that leaves the focus alone has been closed without changing anything. The caret goes
 * back to where it was when the editor lost the focus.
 * @param {TextEditorStore} editorStore Editor store.
 * @returns {Promise<void>} Nothing.
 */
export const refocusEditor = async (editorStore) => {
  const { editor, textArea, useRichText } = editorStore;

  if (!useRichText) {
    textArea?.focus();
  } else if (editor) {
    editor.update(() => {
      $restoreLastSelection(editorStore, editor);
    });
    await focusEditor(editor);
  }
};

/**
 * @typedef {object} ComponentInsertionOptions
 * @property {boolean} [block] Whether to insert each instance as a separate block: followed by a
 * new paragraph in the rich text mode, or surrounded by blank lines in the plain text mode. By
 * default, only a block component is, while an inline one stays within the text.
 * @property {boolean} [focus] Whether to move the focus back to the editor after the edit, for
 * example from a dialog the values were asked for in. By default, the focus is left to the new
 * nodes in the rich text mode. The plain text mode always focuses the `<textarea>`.
 */

/**
 * Insert new instances of the given editor component into the editor, in the mode it’s in: their
 * Markdown in the plain text mode, or their nodes in the rich text mode. While the editor doesn’t
 * have the focus, they’re inserted where the caret was when it lost the focus. Nothing is inserted
 * in the plain text mode with the `html` format, whose source is HTML rather than Markdown, as the
 * toolbar doesn’t offer components there either.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {TextEditorComponent} component Editor component.
 * @param {(Record<string, any> | undefined)[]} propsList Properties of the instances, one item per
 * instance. `undefined` creates an empty instance.
 * @param {ComponentInsertionOptions} [options] Options.
 * @returns {Promise<void>} Nothing.
 */
export const insertComponentInstances = (
  editorStore,
  component,
  propsList,
  { block, focus = false } = {},
) =>
  runEditorAction(editorStore, {
    /**
     * Insert the component’s Markdown.
     * @param {HTMLTextAreaElement} textArea `<textarea>` element.
     * @returns {void | Promise<void>} Nothing.
     */
    raw:
      editorStore.config.format === 'html'
        ? undefined
        : (textArea) => insertComponent(textArea, component, propsList, { block }),
    /**
     * Insert the component’s nodes.
     * @param {LexicalEditor} editor Editor instance.
     */
    rich: (editor) => {
      editor.update(() => {
        $restoreLastSelection(editorStore, editor);

        // A paragraph can’t be added in a table cell, which an inline node may be inserted into
        const inTableCell = !!$getSelectedTableCellKey();

        insertNodes(
          propsList.flatMap((props) => {
            const node = component.createNode(props, {
              /**
               * Get the Markdown of the selected content the nodes are about to replace.
               * @returns {string} Markdown.
               */
              getSelectedMarkdown: () =>
                $exportSelectedMarkdown(editor, editorStore.enabledTransformers),
            });

            // Add an additional paragraph after a block for easier editing. An inline node stays
            // within the text
            return (block ?? !node.isInline()) && !inTableCell
              ? [node, createParagraphNode()]
              : [node];
          }),
        );
      });
    },
    focus: focus ? 'after' : false,
  });

/**
 * Insert a new instance of the given editor component chosen from the toolbar. The focus is left
 * to the component. If the component has an `onInsert` function, it’s called instead, to get the
 * values first and insert the instances with `TextEditor`’s `insertComponent()`.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {TextEditorComponent} component Editor component.
 * @returns {Promise<void>} Nothing.
 */
export const insertEditorComponent = async (editorStore, component) => {
  if (component.onInsert) {
    component.onInsert();

    return;
  }

  await insertComponentInstances(editorStore, component, [undefined]);
};
