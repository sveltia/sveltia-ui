/**
 * Writing and changing math with a dialog of the app, given with the `editMath` option.
 */

import {
  $getNodeByKey as getNodeByKey,
  $getNearestNodeFromDOMNode as getNearestNodeFromDOMNode,
  $createTextNode as createTextNode,
  $getSelection as getSelection,
  $insertNodes as insertNodes,
  $isRangeSelection as isRangeSelection,
} from 'lexical';

import { getEditorSetup } from '../../config.js';
import { findSyntaxTokens } from '../../conversion/markdown/custom-syntax/tokens.js';
import {
  $createSyntaxNode as createSyntaxNode,
  $isSyntaxNode as isSyntaxNode,
} from '../../conversion/transformers/syntax-node.js';
import { focusEditor } from '../../editing/caret.js';
import { insertMarkdown } from '../../editing/raw-markdown/insertion.js';
import { editRawText, getRawTextState } from '../../editing/raw-text-area.js';
import { $restoreLastSelection } from '../../editing/selection.js';
import { refocusEditor } from '../../toolbar/actions.js';
import { $giveOwnLines as giveOwnLines } from './editing.js';
import {
  addLineBreaks,
  getRawContext,
  isUnsafeMath,
  joinLines,
  keepIndent,
  separateLessThan,
  unwrapSource,
  wrapSource,
} from './source.js';
import { isMathSource } from './token.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 * @import { TextEditorStore } from '#lib/typedefs.js';
 * @import { NormalizedEditorConfig } from '../../config.js';
 */

/**
 * Check if the given node is an equation.
 * @param {LexicalNode | null | undefined} node Node.
 * @returns {boolean} Result.
 */
const $isMathNode = (node) => isSyntaxNode(node) && isMathSource(node.getTextContent());

/**
 * Get the equation the selection is on: the one the caret is inside, or that is selected as a
 * whole.
 * A caret right before or after an equation isn’t on it, so another one can be inserted there.
 * @returns {LexicalNode | undefined} Node.
 */
const $getSelectedMathNode = () => {
  const selection = getSelection();

  if (!isRangeSelection(selection) || selection.anchor.key !== selection.focus.key) {
    return undefined;
  }

  const node = selection.anchor.getNode();
  const { offset } = selection.anchor;
  const isEdge = offset === 0 || offset === node.getTextContentSize();

  return $isMathNode(node) && !(selection.isCollapsed() && isEdge) ? node : undefined;
};

/**
 * Check if the given node is in a heading or a table cell.
 * @param {LexicalNode} node Node.
 * @returns {boolean} Result.
 */
const $isInSingleLineBlock = (node) =>
  node.getParents().some((parent) => ['heading', 'tablecell'].includes(parent.getType()));

/**
 * Create a node for an equation. One that isn’t safe to save as is becomes text, which is escaped.
 * @param {string} source Source.
 * @returns {TextNode} Node.
 */
const $createMathNode = (source) =>
  isUnsafeMath(source) ? createTextNode(source) : createSyntaxNode(source);

/**
 * Insert a new equation at the selection.
 * @param {string} source Source.
 * @param {boolean} isSingleLineEditor Whether the editor can only have one line.
 */
const $insertMath = (source, isSingleLineEditor) => {
  const node = $createMathNode(source);

  insertNodes([node]);

  if (isSingleLineEditor || $isInSingleLineBlock(node)) {
    const joined = $createMathNode(joinLines(source));

    node.replace(joined);
    joined.select(joined.getTextContentSize(), joined.getTextContentSize());
  } else if (source.startsWith('$$\n')) {
    // A block equation is written on lines of its own
    giveOwnLines(node);
  }
};

/**
 * Change or remove an equation.
 * @param {string} key Key of the equation node.
 * @param {string} source New source, or an empty string to remove the equation.
 * @param {boolean} isSingleLineEditor Whether the editor can only have one line.
 */
const $replaceMath = (key, source, isSingleLineEditor) => {
  const node = getNodeByKey(key);

  // The content may have been replaced while the dialog was open
  if (!node || !$isMathNode(node)) {
    return;
  }

  if (!source) {
    node.selectPrevious();
    node.remove();

    return;
  }

  const oldSource = node.getTextContent();

  const newNode = $createMathNode(
    isSingleLineEditor || $isInSingleLineBlock(node)
      ? joinLines(source)
      : keepIndent(source, oldSource),
  );

  const isNewBlock = !oldSource.startsWith('$$\n') && newNode.getTextContent().startsWith('$$\n');

  // A block can’t be within bold or other formatting
  if (!isNewBlock) {
    newNode.setFormat(/** @type {any} */ (node).getFormat());
  }

  node.replace(newNode);
  newNode.select(newNode.getTextContentSize(), newNode.getTextContentSize());

  // One that has just been made a block gets lines of its own, like a new one
  if (isNewBlock) {
    giveOwnLines(newNode);
  }
};

/**
 * Ask for the equation in the rich text mode, then insert or replace it.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {string} [nodeKey] Key of the equation to change. By default, the one the selection is on,
 * if any.
 * @returns {Promise<void>} Nothing.
 */
const editRichMath = async (editorStore, nodeKey) => {
  const { editor, config } = editorStore;

  /* v8 ignore next 3 -- the button and the editor to click on are only there with both */
  if (!editor || !config.editMath) {
    return;
  }

  let key = nodeKey;
  let source = '';
  let selectedText = '';

  // An update, rather than a read, as the selection lost with the focus may have to be restored
  editor.update(
    () => {
      $restoreLastSelection(editorStore, editor);

      const node = key ? getNodeByKey(key) : $getSelectedMathNode();

      if (node) {
        key = node.getKey();
        source = node.getTextContent();
      } else {
        selectedText = getSelection()?.getTextContent() ?? '';
      }
    },
    { discrete: true },
  );

  const result = await config.editMath({ source, selectedText });

  // Canceled, or nothing to insert
  if (result === undefined || (!key && !result)) {
    await refocusEditor(editorStore);

    return;
  }

  const isSingleLineEditor = config.multiline === false;

  editor.update(
    () => {
      if (key) {
        $replaceMath(key, separateLessThan(result), isSingleLineEditor);
      } else {
        $restoreLastSelection(editorStore, editor);
        $insertMath(separateLessThan(result), isSingleLineEditor);
      }
    },
    { discrete: true },
  );

  await focusEditor(editor);
};

/**
 * Ask for the equation in the plain text mode, then insert or replace its source.
 * @param {TextEditorStore} editorStore Editor store.
 * @returns {Promise<void>} Nothing.
 */
const editRawMath = async (editorStore) => {
  const { textArea, config } = editorStore;

  /* v8 ignore next 3 -- the button is only there with both */
  if (!textArea || !config.editMath) {
    return;
  }

  const { syntax } = getEditorSetup(/** @type {NormalizedEditorConfig} */ (config));
  const { value, start, end } = getRawTextState(textArea);

  const token = findSyntaxTokens(value, /** @type {any} */ (syntax)).tokens.find(
    (item) =>
      isMathSource(value.slice(item.start, item.end)) &&
      ((item.start < start && end < item.end) || (item.start === start && item.end === end)),
  );

  const rawContext = getRawContext(value, token ? token.start : start);

  const context = {
    ...rawContext,
    isSingleLine: rawContext.isSingleLine || config.multiline === false,
  };

  const result = await config.editMath({
    source: token ? unwrapSource(value.slice(token.start, token.end), context) : '',
    selectedText: token ? '' : value.slice(start, end),
  });

  // Canceled, nothing to insert, or the content has been replaced while the dialog was open
  if (result === undefined || (!token && !result) || textArea.value !== value) {
    textArea.focus();

    return;
  }

  await editRawText(textArea, (state) => {
    // A dialog leaves the selection of the `<textarea>` alone
    const range = token ? { ...state, start: token.start, end: token.end } : state;
    const wasBlock = !!token && state.value.slice(token.start, token.end).startsWith('$$\n');
    const isNewBlock = !wasBlock && !context.isSingleLine && result.startsWith('$$\n');
    const source = wrapSource(result, context);

    // A block with blank lines around it would leave a blockquote or list item
    return context.prefix && isNewBlock
      ? insertMarkdown(range, addLineBreaks(source, { ...range, prefix: context.prefix }))
      : insertMarkdown(range, source, { block: isNewBlock });
  });
};

/**
 * Editors with a dialog open.
 * @type {WeakSet<TextEditorStore>}
 */
const busyEditors = new WeakSet();

/**
 * Run the given editing unless the editor already has a dialog open, which a double click on an
 * equation would otherwise ask for.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {() => Promise<void>} edit Editing.
 * @returns {Promise<void>} Nothing.
 */
const runOnce = async (editorStore, edit) => {
  if (busyEditors.has(editorStore)) {
    return;
  }

  busyEditors.add(editorStore);

  try {
    await edit();
  } finally {
    busyEditors.delete(editorStore);
  }
};

/**
 * Open the app’s dialog to write a new equation, or change the one the selection is on.
 * @param {TextEditorStore} editorStore Editor store.
 * @returns {Promise<void>} Nothing.
 */
export const editMathAtSelection = (editorStore) =>
  runOnce(editorStore, () =>
    editorStore.useRichText ? editRichMath(editorStore) : editRawMath(editorStore),
  );

/**
 * Open the app’s dialog to change the equation that was clicked, if it was one.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {MouseEvent} event `click` event on the rich text editor.
 * @returns {Promise<void>} Nothing.
 */
export const editClickedMath = async (editorStore, event) => {
  const { editor, config } = editorStore;
  const element = /** @type {HTMLElement} */ (event.target).closest?.('.syntax-node');

  if (
    !editor ||
    !config.editMath ||
    !element ||
    // An equation of an editor nested in a component is for that editor
    element.closest('.lexical-root') !== event.currentTarget ||
    // The end of a selection made by dragging
    !window.getSelection()?.isCollapsed
  ) {
    return;
  }

  const key = editor.read(() => {
    const node = getNearestNodeFromDOMNode(element);

    return node && $isMathNode(node) ? node.getKey() : undefined;
  });

  if (key) {
    await runOnce(editorStore, () => editRichMath(editorStore, key));
  }
};
