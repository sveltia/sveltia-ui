/**
 * Guards that keep the formats, blocks and styles a field can’t hold out of the editor, as they
 * could come in anyway with a keyboard shortcut Lexical handles on its own, pasted HTML or Lexical
 * data, or a stored value.
 */

import {
  $isCodeHighlightNode as isCodeHighlightNode,
  $isCodeNode as isCodeNode,
} from '@lexical/code-core';
import { ListNode } from '@lexical/list';
import { $isTableCellNode as isTableCellNode } from '@lexical/table';
import {
  COMMAND_PRIORITY_CRITICAL,
  ElementNode,
  FORMAT_TEXT_COMMAND,
  $getSelection as getSelection,
  $isRangeSelection as isRangeSelection,
  $isTextNode as isTextNode,
  TextNode,
} from 'lexical';
import { HTML_ONLY_FORMAT_TYPES, isHtmlOnlyButton, LIST_TYPES } from '../constants.js';
import { sanitizeHighlightStyle } from '../shiki/style.js';
import { mergeUnregisters } from '../utils.js';

/**
 * @import { LexicalEditor, TextFormatType } from 'lexical';
 * @import { TextEditorConfig, TextEditorValueFormat } from '#lib/typedefs.js';
 */

/**
 * Remove the given format from all the text in the selection, including the text partly selected,
 * or from the text to be typed at the caret. Unlike Lexical’s own toggle, which follows the text at
 * the start of the selection, it never applies the format.
 * @param {TextFormatType} type Format type.
 */
const $removeFormat = (type) => {
  const selection = getSelection();

  if (
    !isRangeSelection(selection) ||
    !(
      selection.hasFormat(type) ||
      selection.getNodes().some((node) => isTextNode(node) && node.hasFormat(type))
    )
  ) {
    return;
  }

  // Align every node with a format that doesn’t have it
  selection.formatText(type, 0);
};

/**
 * Keep the HTML-only text formats, like underline, out of the editor unless their buttons are
 * enabled for HTML. Lexical applies underline with the Ctrl/Cmd+U shortcut on its own, and pasted
 * HTML can bring it in as well. For Markdown, which has no syntax for them and would drop them when
 * saved, the formats are removed from any text that gets them, and the shortcut does nothing. For
 * HTML without the button, the shortcut can only remove an existing format, like one in the stored
 * value or in pasted text, which would otherwise have no button to undo it.
 * @param {LexicalEditor} editor Editor instance.
 * @param {object} args Arguments.
 * @param {TextEditorValueFormat} args.format Value format.
 * @param {TextEditorConfig['enabledButtons']} args.enabledButtons Enabled buttons.
 * @returns {() => void} Cleanup handler.
 */
const registerFormatGuard = (editor, { format, enabledButtons = [] }) => {
  if (format !== 'html') {
    return mergeUnregisters(
      editor.registerNodeTransform(TextNode, (node) => {
        // Subscript and the like are dropped on save as well, and would split the text
        [...HTML_ONLY_FORMAT_TYPES, 'subscript', 'superscript', 'highlight'].forEach((type) => {
          if (node.hasFormat(/** @type {any} */ (type))) {
            node.toggleFormat(/** @type {any} */ (type));
          }
        });
      }),
      editor.registerCommand(FORMAT_TEXT_COMMAND, isHtmlOnlyButton, COMMAND_PRIORITY_CRITICAL),
    );
  }

  return editor.registerCommand(
    FORMAT_TEXT_COMMAND,
    (type) => {
      if (!isHtmlOnlyButton(type) || enabledButtons.includes(type)) {
        return false;
      }

      $removeFormat(type);

      return true;
    },
    COMMAND_PRIORITY_CRITICAL,
  );
};

/**
 * Turn a task list into a bulleted list without the task list button, as its items couldn’t be
 * toggled. One can come in with pasted HTML, for example. `ListNode` is only registered with a list
 * button, so nothing is registered without any.
 * @param {LexicalEditor} editor Editor instance.
 * @param {TextEditorConfig['enabledButtons']} enabledButtons Enabled buttons.
 * @returns {(() => void) | undefined} Cleanup handler, if anything is registered.
 */
const registerTaskListGuard = (editor, enabledButtons = []) => {
  if (
    enabledButtons.includes('task-list') ||
    !LIST_TYPES.some(({ type }) => enabledButtons.includes(type))
  ) {
    return undefined;
  }

  return editor.registerNodeTransform(ListNode, (list) => {
    if (list.getListType() === 'check') {
      list.setListType('bullet');
    }
  });
};

/**
 * Remove the inline style of a text node. A highlighted token keeps the styles the highlighter
 * gives it; see {@link sanitizeHighlightStyle}.
 * @param {TextNode} node Text node.
 */
const $removeTextStyle = (node) => {
  const style = node.getStyle();

  if (!style) {
    return;
  }

  const allowedStyle = isCodeHighlightNode(node) ? sanitizeHighlightStyle(style) : '';

  // Only write a change, so the transform doesn’t run over and over
  if (allowedStyle !== style) {
    node.setStyle(allowedStyle);
  }
};

/**
 * Remove the inline styles of an element node: its own style, the style of the text to be typed in
 * it, and the background color of a table cell.
 * @param {ElementNode} node Element node.
 */
const $removeElementStyle = (node) => {
  if (node.getStyle()) {
    node.setStyle('');
  }

  const textStyle = node.getTextStyle();

  if (textStyle) {
    // Lexical copies the style of a code block’s first token to the block, so keep the same styles,
    // rather than clearing them only for Lexical to set them again
    const allowedStyle = isCodeNode(node) ? sanitizeHighlightStyle(textStyle) : '';

    if (allowedStyle !== textStyle) {
      node.setTextStyle(allowedStyle);
    }
  }

  if (isTableCellNode(node) && node.getBackgroundColor() !== null) {
    node.setBackgroundColor(null);
  }
};

/**
 * Keep any style that doesn’t come from the editor’s own features out of the editor. Lexical
 * applies the `style` of a node in pasted Lexical data to the DOM as it is, so a web page could
 * otherwise put an overlay over the whole app, or load a remote image, through the clipboard. The
 * transforms cover any way a node gets into the editor, and every registered text and element node,
 * including the ones of editor components.
 * @param {LexicalEditor} editor Editor instance.
 * @returns {() => void} Cleanup handler.
 */
export const registerStyleGuard = (editor) =>
  mergeUnregisters(
    ...[...editor._nodes.values()].map(({ klass }) => {
      // A transform only applies to the exact class, not to its subclasses
      if (klass === TextNode || klass.prototype instanceof TextNode) {
        return editor.registerNodeTransform(/** @type {any} */ (klass), $removeTextStyle);
      }

      if (klass.prototype instanceof ElementNode) {
        return editor.registerNodeTransform(/** @type {any} */ (klass), $removeElementStyle);
      }

      return undefined;
    }),
  );

/**
 * Register all the guards but {@link registerStyleGuard}, which every editor needs.
 * @param {LexicalEditor} editor Editor instance.
 * @param {object} args Arguments.
 * @param {TextEditorValueFormat} args.format Value format.
 * @param {TextEditorConfig['enabledButtons']} args.enabledButtons Enabled buttons.
 * @returns {() => void} Cleanup handler.
 */
export const registerGuards = (editor, { format, enabledButtons = [] }) =>
  mergeUnregisters(
    registerFormatGuard(editor, { format, enabledButtons }),
    registerTaskListGuard(editor, enabledButtons),
  );
