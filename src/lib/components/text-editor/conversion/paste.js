/**
 * Pasting Markdown, either with the Paste as Markdown shortcut or as plain text that is clearly
 * Markdown.
 */

import { $insertDataTransferForRichText as insertDataTransferForRichText } from '@lexical/clipboard';
import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $isHeadingNode as isHeadingNode, $isQuoteNode as isQuoteNode } from '@lexical/rich-text';
import { $isTableCellNode as isTableCellNode } from '@lexical/table';
import { $findMatchingParent as findMatchingParent, objectKlassEquals } from '@lexical/utils';
import { isURL } from '@sveltia/utils/string';
import { isMac, matchesShortcuts } from '@sveltia/utils/events';
import {
  COMMAND_PRIORITY_NORMAL,
  $createParagraphNode as createParagraphNode,
  $getSelection as getSelection,
  HISTORIC_TAG,
  $isEventFromEmbeddedInput as isEventFromEmbeddedInput,
  $isRangeSelection as isRangeSelection,
  $setSelection as setSelection,
  KEY_DOWN_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
} from 'lexical';
import { loadCodeHighlighter } from '../shiki/preload.js';
import { $importMarkdown, prepareMarkdown } from './import.js';
import { $hasLiveCode } from './live-code.js';
import { isClearlyInlineMarkdown, isClearlyMarkdown } from './markdown/detect.js';
import { mergeUnregisters } from '../utils.js';

/**
 * @import { BaseSelection, LexicalEditor, LexicalNode, ParagraphNode } from 'lexical';
 * @import { Transformer } from '@lexical/markdown';
 * @import { TextEditorValueFormat } from '#lib/typedefs.js';
 * @import { PreparedMarkdown } from './import.js';
 */

/**
 * Prepare the given Markdown for {@link $insertMarkdown}, and preload the highlighter for the code
 * blocks in it.
 * @param {string} value Markdown.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @returns {Promise<PreparedMarkdown | undefined>} Prepared Markdown, or `undefined` if it has
 * syntax that can’t be read.
 */
const preparePaste = async (value, enabledTransformers) => {
  /** @type {PreparedMarkdown | undefined} */
  let prepared;

  try {
    // The import only takes `\n` as a line break, while text copied on Windows has `\r\n`
    prepared = prepareMarkdown(value.replace(/\r\n?/g, '\n'), enabledTransformers);
  } catch {
    // The Markdown is pasted as text
  }

  // Preload the highlighter like the import does, but carry on without it if it fails to load: the
  // code is highlighted once it’s available, if ever
  await Promise.allSettled((prepared?.languages ?? []).map((lang) => loadCodeHighlighter(lang)));

  return prepared;
};

/**
 * Insert the given nodes at the selection. Lexical joins the first and the last block with the text
 * around the caret, which is right for a paragraph, but would turn a heading, a quote or a code
 * block into plain text, or the text into a part of it. An empty paragraph is put next to such a
 * block to be joined in its place. Called within an editor update.
 * @param {BaseSelection} selection Selection.
 * @param {LexicalNode[]} nodes Nodes.
 */
const $insertBlocks = (selection, nodes) => {
  // A table cell and a code block can’t have blocks
  const canHaveBlocks = !selection
    .getNodes()
    .some((node) =>
      findMatchingParent(node, (parent) => isTableCellNode(parent) || isCodeNode(parent)),
    );

  /**
   * Create an empty paragraph to be put next to the given node, if it needs one.
   * @param {LexicalNode | undefined} node Node.
   * @returns {ParagraphNode[]} Paragraph, if any.
   */
  const createSpacer = (node) =>
    canHaveBlocks && (isHeadingNode(node) || isQuoteNode(node) || isCodeNode(node))
      ? [createParagraphNode()]
      : [];

  const lastNode = nodes.at(-1);
  const before = createSpacer(nodes[0]);
  const after = createSpacer(lastNode);

  selection.insertNodes([...before, ...nodes, ...after]);
  before.forEach((node) => node.remove());

  // The text after the caret is now in the last paragraph, if there is any
  after
    .filter((node) => node.isEmpty())
    .forEach((node) => {
      lastNode?.selectEnd();
      node.remove();
    });
};

/**
 * Insert the given Markdown at the selection, converted to Lexical nodes, or as text if it can’t be
 * converted. Called within an editor update.
 * @param {string} value Markdown.
 * @param {PreparedMarkdown | undefined} prepared Prepared Markdown, if it can be read.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @param {object} options Options.
 * @param {boolean} options.trustLinks Whether to trust the links; see `removePlaceholders()`.
 */
const $insertMarkdown = (value, prepared, enabledTransformers, { trustLinks }) => {
  // The Markdown import moves the selection to the nodes it creates, so keep a copy to insert the
  // nodes where the caret was
  const selection = getSelection()?.clone();

  if (!selection) {
    return;
  }

  /** @type {LexicalNode[] | undefined} */
  let nodes;

  try {
    nodes = prepared ? $importMarkdown(prepared, enabledTransformers, { trustLinks }) : undefined;
  } catch (ex) {
    // The browser paste has been canceled, so paste the text as is rather than nothing
    // eslint-disable-next-line no-console
    console.error(ex);
  }

  setSelection(selection);

  if (nodes) {
    $insertBlocks(selection, nodes);
  } else {
    selection.insertRawText(value);
  }
};

/**
 * Insert the given Markdown at the selection, converted to Lexical nodes, as if it were pasted. The
 * content stays as it is if the editor is read-only or has no selection.
 * @param {LexicalEditor} editor Editor instance.
 * @param {string} value Markdown.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @returns {Promise<void>} Nothing.
 */
export const pasteMarkdown = async (editor, value, enabledTransformers) => {
  const prepared = await preparePaste(value, enabledTransformers);

  if (!editor.isEditable()) {
    return;
  }

  editor.update(() => $insertMarkdown(value, prepared, enabledTransformers, { trustLinks: true }), {
    tag: PASTE_TAG,
  });
};

/**
 * Paste the given plain text, then replace it with the content converted from Markdown, as two
 * steps in the history: the user hasn’t asked for the conversion, so the first undo brings the
 * literal text back, and the second one removes it. The text stays literal if it has code
 * that would be live once converted; see {@link $hasLiveCode}.
 * @param {LexicalEditor} editor Editor instance.
 * @param {string} value Markdown.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @param {TextEditorValueFormat | undefined} format Value format.
 * @returns {Promise<void>} Nothing.
 */
const pasteTextAsMarkdown = async (editor, value, enabledTransformers, format) => {
  const prepared = await preparePaste(value, enabledTransformers);

  if (!editor.isEditable()) {
    return;
  }

  // Reading commits any pending update first, so it’s not lost when the state is restored below
  const originalState = editor.read(() => editor.getEditorState());
  let canConvert = false;

  editor.update(
    () => {
      canConvert =
        !!prepared &&
        !!getSelection() &&
        !$hasLiveCode(value, prepared, enabledTransformers, format);

      const selection = getSelection();

      if (selection) {
        // The data of the event is gone by now
        const dataTransfer = new DataTransfer();

        dataTransfer.setData('text/plain', value);
        insertDataTransferForRichText(dataTransfer, selection, editor);
      }
    },
    { tag: PASTE_TAG, discrete: true },
  );

  if (!canConvert) {
    return;
  }

  // The history ignores the restored state, so the literal text is what the conversion is undone to
  editor.setEditorState(originalState, { tag: HISTORIC_TAG });
  // The user hasn’t vouched for the links, unlike with the shortcut
  editor.update(
    () => $insertMarkdown(value, prepared, enabledTransformers, { trustLinks: false }),
    { tag: PASTE_TAG, discrete: true },
  );
};

/**
 * Get the text of a regular paste to be converted from Markdown: one that comes with nothing but
 * plain text that is clearly Markdown, to a place that can have formatted content. Called within an
 * editor update.
 * @param {ClipboardEvent} event `paste` event.
 * @returns {string | undefined} Text, or `undefined` to leave the paste alone.
 */
const $getMarkdownToConvert = (event) => {
  const { clipboardData } = event;
  const selection = getSelection();

  if (
    !clipboardData ||
    // HTML, an image or the data of a code editor tells more about the content than the text
    [...clipboardData.types].some((type) => type !== 'text/plain') ||
    // A text field in an editor component
    isEventFromEmbeddedInput(event) ||
    !isRangeSelection(selection) ||
    // Inline code
    selection.hasFormat('code') ||
    // A link can’t have another link
    [selection.anchor, selection.focus].some((point) =>
      findMatchingParent(point.getNode(), (node) => isCodeNode(node) || isLinkNode(node)),
    )
  ) {
    return undefined;
  }

  const text = clipboardData.getData('text/plain');

  // A table cell can’t have blocks
  const isMarkdown = findMatchingParent(selection.anchor.getNode(), isTableCellNode)
    ? isClearlyInlineMarkdown
    : isClearlyMarkdown;

  // Leave a URL to the link paste handler
  return !isURL(text.trim()) && isMarkdown(text) ? text : undefined;
};

/**
 * Get the text of a paste started with the Paste as Markdown shortcut.
 * @param {ClipboardEvent | InputEvent | KeyboardEvent} event Event. Safari pastes with an
 * `insertFromPaste` input event instead of a `paste` event.
 * @returns {string | undefined} Text, or `undefined` to leave the paste alone.
 */
const getShortcutText = (event) => {
  if (objectKlassEquals(event, ClipboardEvent)) {
    const text = event.clipboardData?.getData('text/plain');

    // Leave a URL to the link paste handler, which links the selected text. It only handles a
    // `paste` event, so Safari still pastes a URL as Markdown
    return text && !isURL(text.trim()) ? text : undefined;
  }

  return objectKlassEquals(event, InputEvent)
    ? event.dataTransfer?.getData('text/plain') || undefined
    : undefined;
};

/**
 * How long to wait for the `paste` event after a Paste as Markdown shortcut, in milliseconds.
 */
const PASTE_AS_MARKDOWN_TIMEOUT = 1000;

/**
 * Keyboard shortcuts to paste the text on the clipboard as Markdown: the browser’s own shortcuts to
 * paste plain text, Accel+Shift+V, plus Command+Option+Shift+V, the macOS Paste and Match Style.
 * @returns {string} Shortcuts.
 */
const getPasteAsMarkdownShortcuts = () =>
  isMac() ? 'Meta+Shift+V Meta+Alt+Shift+V' : 'Ctrl+Shift+V';

/**
 * Register the paste handler for Markdown, and the keyboard shortcuts to paste the text on the
 * clipboard as Markdown. A regular paste prefers the HTML on the clipboard, so text copied from a
 * code editor or a terminal ends up in a code block, while plain text is only converted if it’s
 * clearly Markdown without live code; see {@link isClearlyMarkdown} and {@link $hasLiveCode}. The
 * shortcuts make the browser paste plain text, which is then always converted from Markdown. The
 * browser does the paste, because a script can’t read the clipboard after a key combination in
 * every browser: Firefox doesn’t allow it after a key pressed with Ctrl, Alt or Command.
 * @param {LexicalEditor} editor Editor instance.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @param {TextEditorValueFormat} [format] Value format.
 * @returns {() => void} Cleanup handler.
 */
export const registerMarkdownPaste = (editor, enabledTransformers, format) => {
  const shortcuts = getPasteAsMarkdownShortcuts();
  /** Whether the paste that follows was started with one of the shortcuts. */
  let pasteAsMarkdown = false;
  let timer = 0;

  return mergeUnregisters(
    () => {
      clearTimeout(timer);
    },
    editor.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        // Any other key cancels the shortcut. Chrome on macOS fires the `paste` event in a later
        // task, so wait a moment for it, but not too long, in case the browser doesn’t paste with
        // the shortcut, like Safari with Command+Shift+V
        pasteAsMarkdown = matchesShortcuts(event, shortcuts);
        clearTimeout(timer);

        if (pasteAsMarkdown) {
          timer = window.setTimeout(() => {
            pasteAsMarkdown = false;
          }, PASTE_AS_MARKDOWN_TIMEOUT);
        }

        // Let the browser paste
        return false;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        if (pasteAsMarkdown) {
          const text = getShortcutText(event);

          pasteAsMarkdown = false;

          if (text === undefined) {
            return false;
          }

          event.preventDefault();
          pasteMarkdown(editor, text, enabledTransformers);

          return true;
        }

        const text = objectKlassEquals(event, ClipboardEvent)
          ? $getMarkdownToConvert(event)
          : undefined;

        if (text === undefined) {
          return false;
        }

        event.preventDefault();
        pasteTextAsMarkdown(editor, text, enabledTransformers, format);

        return true;
      },
      // Before the link paste handler and Lexical’s own one
      COMMAND_PRIORITY_NORMAL,
    ),
  );
};
