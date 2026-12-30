/**
 * Helpers that work on the `<textarea>` of the text editor’s plain text mode: read its value and
 * selection, apply edits to it, and register listeners on it. The Markdown transforms behind the
 * edits are in the `raw-markdown` folder.
 */

import { isMac, matchesShortcuts } from '@sveltia/utils/events';
import { getComponentMarkdown } from '../conversion/editor-components.js';
import { getBlockType } from './raw-markdown/block-type.js';
import { insertMarkdown } from './raw-markdown/insertion.js';
import { joinLines, LINE_BREAK_REGEX } from './raw-markdown/line-breaks.js';

/**
 * @import { TextEditorBlockType, TextEditorComponent } from '#lib/typedefs.js';
 * @import { RawTextEdit, RawTextState } from './raw-markdown/state.js';
 */

/**
 * Get the current value and selection of the given `<textarea>`.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @returns {RawTextState} State.
 */
export const getRawTextState = ({ value, selectionStart, selectionEnd }) => ({
  value,
  start: selectionStart,
  end: selectionEnd,
});

/**
 * Move the focus to the given `<textarea>`. A toolbar menu is a modal, which leaves the rest of the
 * page inert until it’s closed, so the focus may not move right away when an item is selected;
 * retry until it does, or give up after a second.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @returns {Promise<boolean>} Whether the `<textarea>` has the focus.
 */
export const focusTextArea = async (textArea) => {
  const deadline = Date.now() + 1000;

  for (;;) {
    textArea.focus();

    if (document.activeElement === textArea || Date.now() > deadline) {
      return document.activeElement === textArea;
    }

    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      window.setTimeout(resolve, 20);
    });
  }
};

/**
 * Whether the given `<textarea>` can be edited by the user, and therefore by the toolbar.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @returns {boolean} Result.
 */
export const isRawTextEditable = ({ readOnly, disabled }) => !readOnly && !disabled;

/**
 * Apply the given edit to the `<textarea>`, and focus it. Nothing happens if it’s read-only or
 * disabled, because the fallback below would edit it anyway.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @param {RawTextEdit} edit Edit.
 * @returns {Promise<void>} Nothing.
 */
export const applyRawTextEdit = async (
  textArea,
  { start, end, text, selectionStart, selectionEnd },
) => {
  if (!isRawTextEditable(textArea)) {
    return;
  }

  // The edit only goes into the undo history while the `<textarea>` has the focus
  const focused = await focusTextArea(textArea);

  if (textArea.value.slice(start, end) !== text) {
    textArea.setSelectionRange(start, end);

    // `execCommand()` is deprecated, but it’s still the only way to keep the edit in the native
    // undo history. It fires an `input` event, so a bound value is updated as well
    const done =
      focused &&
      typeof document.execCommand === 'function' &&
      (text
        ? document.execCommand('insertText', false, text)
        : document.execCommand('delete', false));

    if (!done || textArea.value.slice(start, start + text.length) !== text) {
      textArea.setRangeText(text, start, end);
      textArea.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  textArea.setSelectionRange(selectionStart, selectionEnd);
};

/**
 * Apply the edit made by the given function from the current state of the `<textarea>`, and focus
 * it. Nothing happens if there’s no `<textarea>`.
 * @param {HTMLTextAreaElement | undefined} textArea `<textarea>` element.
 * @param {(state: RawTextState) => RawTextEdit} getEdit Function to make the edit from the current
 * state.
 * @returns {Promise<void>} Nothing.
 */
export const editRawText = async (textArea, getEdit) => {
  if (!textArea) {
    return;
  }

  await applyRawTextEdit(textArea, getEdit(getRawTextState(textArea)));
};

/**
 * Handle the given keyboard shortcut, Accel+{key}, on the `<textarea>` while it’s editable. The
 * rich text editor handles its shortcuts on its own.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @param {string} key Key to combine with the Accel key, like `B`.
 * @param {() => void} handler Function to call when the shortcut is pressed.
 * @returns {() => void} Function to stop handling the shortcut.
 */
export const registerRawTextShortcut = (textArea, key, handler) => {
  /**
   * Handle the `keydown` event.
   * @param {KeyboardEvent} event `keydown` event.
   */
  const onKeyDown = (event) => {
    if (
      isRawTextEditable(textArea) &&
      matchesShortcuts(event, isMac() ? `Meta+${key}` : `Ctrl+${key}`)
    ) {
      event.preventDefault();
      handler();
    }
  };

  textArea.addEventListener('keydown', onKeyDown);

  return () => {
    textArea.removeEventListener('keydown', onKeyDown);
  };
};

/**
 * Insert the Markdown of new instances of the given editor component into the `<textarea>`. A
 * component matched by a single-line pattern is inserted inline at the caret by default; anything
 * else is inserted as a separate block. If the component has no Markdown to insert, the focus just
 * moves back to the `<textarea>`.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @param {TextEditorComponent} component Editor component.
 * @param {(Record<string, any> | undefined)[]} [propsList] Properties of the instances to insert,
 * one instance per item. By default, a single empty instance is inserted.
 * @param {object} [options] Options.
 * @param {boolean} [options.block] Whether to insert each instance as a separate block, overriding
 * the default for the component.
 * @returns {Promise<void>} Nothing.
 */
export const insertComponent = async (
  textArea,
  component,
  propsList = [undefined],
  { block = component.transformer?.type !== 'text-match' } = {},
) => {
  const markdown = propsList
    .map((props) => getComponentMarkdown(component, props))
    .filter(Boolean)
    // Separate blocks with a blank line, and inline components with a space
    .join(block ? '\n\n' : ' ');

  if (!markdown) {
    textArea.focus();

    return;
  }

  await applyRawTextEdit(textArea, insertMarkdown(getRawTextState(textArea), markdown, { block }));
};

/**
 * Keep the `<textarea>` on a single line: the Enter key doesn’t insert a line break, and the lines
 * of pasted or dropped text are joined with spaces before the value is read.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @returns {() => void} Function to stop handling the events.
 */
export const registerRawTextSingleLine = (textArea) => {
  /**
   * Handle the `beforeinput` event. The emoji autocomplete, which selects an emoji with the Enter
   * key, cancels the `keydown` event first, so there’s no `beforeinput` event then. Pasted text is
   * inserted with its lines joined instead, which keeps the edit in the native undo history.
   * @param {InputEvent} event `beforeinput` event.
   */
  const onBeforeInput = (event) => {
    const { inputType } = event;

    if (inputType === 'insertLineBreak' || inputType === 'insertParagraph') {
      event.preventDefault();

      return;
    }

    const text = event.data || event.dataTransfer?.getData('text/plain') || '';

    if (
      (inputType === 'insertFromPaste' || inputType === 'insertReplacementText') &&
      text.includes('\n') &&
      // `execCommand()` is deprecated, but it’s still the only way to keep the edit in the native
      // undo history. If it’s unavailable, the `input` listener below joins the lines instead
      typeof document.execCommand === 'function'
    ) {
      event.preventDefault();
      document.execCommand('insertText', false, text.replace(LINE_BREAK_REGEX, ' '));
    }
  };

  /**
   * Handle the `input` event, in the capture phase, so the value is joined before the bound value
   * is updated. It catches the line breaks the `beforeinput` listener can’t, like those of dropped
   * text, but the edit then leaves the native undo history.
   */
  const onInput = () => {
    const { value, selectionStart } = textArea;

    if (!value.includes('\n')) {
      return;
    }

    const joined = joinLines({ value, caret: selectionStart });

    textArea.value = joined.value;
    textArea.setSelectionRange(joined.caret, joined.caret);
  };

  textArea.addEventListener('beforeinput', onBeforeInput);
  textArea.addEventListener('input', onInput, { capture: true });

  return () => {
    textArea.removeEventListener('beforeinput', onBeforeInput);
    textArea.removeEventListener('input', onInput, { capture: true });
  };
};

/**
 * Events after which the selection of the `<textarea>` may have changed.
 */
const SELECTION_EVENT_TYPES = ['selectionchange', 'select', 'input', 'keyup', 'mouseup', 'focus'];

/**
 * Keep track of the type of the block where the selection of the `<textarea>` starts, so the
 * toolbar can reflect it like in the rich text mode. Until the `<textarea>` gets the focus, its
 * caret is at the end of the value rather than where the user would expect, so the block type is
 * not detected yet, and is reported as a paragraph.
 * @param {HTMLTextAreaElement} textArea `<textarea>` element.
 * @param {(blockType: TextEditorBlockType) => void} onChange Function to call with the block type,
 * right away and whenever the selection may have changed.
 * @param {object} [options] Options.
 * @param {() => boolean} [options.hasTaskList] Function that tells whether the task list button is
 * enabled; see {@link getBlockType}. It’s called on every change, so it can follow the editor
 * configuration.
 * @returns {() => void} Function to stop tracking the selection.
 */
export const registerRawTextSelection = (
  textArea,
  onChange,
  { hasTaskList = () => false } = {},
) => {
  /**
   * Report the block type.
   */
  const update = () => {
    onChange(
      document.activeElement === textArea
        ? getBlockType(getRawTextState(textArea), { hasTaskList: hasTaskList() })
        : 'paragraph',
    );
  };

  update();
  SELECTION_EVENT_TYPES.forEach((type) => textArea.addEventListener(type, update));

  return () => {
    SELECTION_EVENT_TYPES.forEach((type) => textArea.removeEventListener(type, update));
  };
};
