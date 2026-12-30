import { isMac } from '@sveltia/utils/events';
import { describe, expect, it, vi } from 'vitest';
import { toggleInlineFormat } from './raw-markdown/inline-format.js';
import {
  applyRawTextEdit,
  editRawText,
  focusTextArea,
  getRawTextState,
  registerRawTextSelection,
  registerRawTextShortcut,
  registerRawTextSingleLine,
} from './raw-text-area.js';

describe('textarea helpers', () => {
  it('gets the value and selection', () => {
    const textArea = document.createElement('textarea');

    textArea.value = 'Hello';
    textArea.setSelectionRange(1, 3);
    expect(getRawTextState(textArea)).toEqual({ value: 'Hello', start: 1, end: 3 });
  });

  it('applies an edit, firing an `input` event, and selects the given range', async () => {
    const textArea = document.createElement('textarea');
    const onInput = vi.fn();

    document.body.append(textArea);
    textArea.value = 'Hello world';
    textArea.addEventListener('input', onInput);

    await applyRawTextEdit(textArea, {
      start: 6,
      end: 11,
      text: '**world**',
      selectionStart: 8,
      selectionEnd: 13,
    });

    expect(textArea.value).toBe('Hello **world**');
    expect(onInput).toHaveBeenCalled();
    expect([textArea.selectionStart, textArea.selectionEnd]).toEqual([8, 13]);
    expect(document.activeElement).toBe(textArea);

    // An edit that changes nothing only moves the selection
    onInput.mockClear();
    await applyRawTextEdit(textArea, {
      start: 0,
      end: 5,
      text: 'Hello',
      selectionStart: 0,
      selectionEnd: 0,
    });
    expect(onInput).not.toHaveBeenCalled();
    expect(textArea.selectionStart).toBe(0);

    textArea.remove();
  });

  it('deletes text with the native command to keep it in the undo history', async () => {
    const textArea = document.createElement('textarea');
    const original = document.execCommand;

    const execCommand = vi.fn((/** @type {string} */ command) => {
      if (command === 'delete') {
        textArea.setRangeText('', textArea.selectionStart, textArea.selectionEnd);
      }

      return true;
    });

    document.body.append(textArea);
    textArea.value = 'Hello world';
    document.execCommand = execCommand;

    try {
      await applyRawTextEdit(textArea, {
        start: 5,
        end: 11,
        text: '',
        selectionStart: 5,
        selectionEnd: 5,
      });
    } finally {
      document.execCommand = original;
      textArea.remove();
    }

    expect(execCommand).toHaveBeenCalledWith('delete', false);
    expect(textArea.value).toBe('Hello');
    expect(textArea.selectionStart).toBe(5);
  });

  it('leaves a read-only or disabled `<textarea>` alone', async () => {
    const textArea = document.createElement('textarea');
    const edit = { start: 0, end: 0, text: 'x', selectionStart: 1, selectionEnd: 1 };

    document.body.append(textArea);
    textArea.readOnly = true;
    await applyRawTextEdit(textArea, edit);
    expect(textArea.value).toBe('');
    textArea.readOnly = false;
    textArea.disabled = true;
    await applyRawTextEdit(textArea, edit);
    expect(textArea.value).toBe('');
    textArea.remove();
  });

  it('edits the `<textarea>` from its current state, if any', async () => {
    const textArea = document.createElement('textarea');
    const getEdit = vi.fn((current) => toggleInlineFormat(current, 'bold'));

    document.body.append(textArea);
    textArea.value = 'Hello world';
    textArea.setSelectionRange(6, 11);
    await editRawText(textArea, getEdit);
    expect(getEdit).toHaveBeenCalledWith({ value: 'Hello world', start: 6, end: 11 });
    expect(textArea.value).toBe('Hello **world**');

    getEdit.mockClear();
    await editRawText(undefined, getEdit);
    expect(getEdit).not.toHaveBeenCalled();
    textArea.remove();
  });

  it('handles a keyboard shortcut while the `<textarea>` is editable', () => {
    const textArea = document.createElement('textarea');
    const handler = vi.fn();
    const unregister = registerRawTextShortcut(textArea, 'B', handler);

    /**
     * Press Accel+B.
     * @returns {KeyboardEvent} Event.
     */
    const press = () => {
      const event = new KeyboardEvent('keydown', {
        key: 'b',
        ctrlKey: !isMac(),
        metaKey: isMac(),
        cancelable: true,
      });

      textArea.dispatchEvent(event);

      return event;
    };

    expect(press().defaultPrevented).toBe(true);
    expect(handler).toHaveBeenCalledOnce();

    textArea.readOnly = true;
    press();
    expect(handler).toHaveBeenCalledOnce();
    textArea.readOnly = false;

    unregister();
    press();
    expect(handler).toHaveBeenCalledOnce();
  });

  it('gives up on moving the focus to an element that cannot take it', async () => {
    vi.useFakeTimers();

    const textArea = document.createElement('textarea');
    const promise = focusTextArea(textArea);

    await vi.advanceTimersByTimeAsync(1100);
    await expect(promise).resolves.toBe(false);
    vi.useRealTimers();
  });
});

describe('registerRawTextSelection', () => {
  it('reports the block type at the caret while the `<textarea>` is focused', () => {
    const textArea = document.createElement('textarea');
    const onChange = vi.fn();

    textArea.value = 'Intro\n\n- [ ] Task';
    document.body.append(textArea);

    const unregister = registerRawTextSelection(textArea, onChange, {
      /**
       * Enable the task list button.
       * @returns {boolean} Result.
       */
      hasTaskList: () => true,
    });

    // Reported right away, as a paragraph until the `<textarea>` is focused
    expect(onChange).toHaveBeenLastCalledWith('paragraph');

    textArea.focus();
    textArea.setSelectionRange(textArea.value.length, textArea.value.length);
    textArea.dispatchEvent(new Event('keyup'));
    expect(onChange).toHaveBeenLastCalledWith('task-list');

    textArea.setSelectionRange(0, 0);
    textArea.dispatchEvent(new Event('mouseup'));
    expect(onChange).toHaveBeenLastCalledWith('paragraph');

    const count = onChange.mock.calls.length;

    unregister();
    textArea.dispatchEvent(new Event('select'));
    expect(onChange).toHaveBeenCalledTimes(count);
    textArea.remove();
  });

  it('reports a task list item as a bulleted list item without the task list button', () => {
    const textArea = document.createElement('textarea');
    const onChange = vi.fn();

    textArea.value = '- [ ] Task';
    document.body.append(textArea);
    textArea.focus();
    textArea.setSelectionRange(3, 3);

    const unregister = registerRawTextSelection(textArea, onChange);

    expect(onChange).toHaveBeenLastCalledWith('bulleted-list');
    unregister();
    textArea.remove();
  });

  it('follows a change to whether the task list button is enabled', () => {
    const textArea = document.createElement('textarea');
    const onChange = vi.fn();
    let hasTaskList = false;

    textArea.value = '- [ ] Task';
    document.body.append(textArea);
    textArea.focus();
    textArea.setSelectionRange(3, 3);

    const unregister = registerRawTextSelection(textArea, onChange, {
      /**
       * Tell whether the task list button is enabled.
       * @returns {boolean} Result.
       */
      hasTaskList: () => hasTaskList,
    });

    expect(onChange).toHaveBeenLastCalledWith('bulleted-list');

    hasTaskList = true;
    textArea.dispatchEvent(new Event('keyup'));
    expect(onChange).toHaveBeenLastCalledWith('task-list');
    unregister();
    textArea.remove();
  });
});

describe('registerRawTextSingleLine', () => {
  it('keeps the `<textarea>` on a single line', () => {
    const textArea = document.createElement('textarea');
    const onInput = vi.fn(() => textArea.value);

    document.body.append(textArea);
    textArea.addEventListener('input', onInput);

    const unregister = registerRawTextSingleLine(textArea);

    /**
     * Fire a `beforeinput` event of the given type.
     * @param {string} inputType Input type.
     * @returns {InputEvent} Event.
     */
    const beforeInput = (inputType) => {
      const event = new InputEvent('beforeinput', { inputType, cancelable: true });

      textArea.dispatchEvent(event);

      return event;
    };

    expect(beforeInput('insertLineBreak').defaultPrevented).toBe(true);
    expect(beforeInput('insertParagraph').defaultPrevented).toBe(true);
    expect(beforeInput('insertText').defaultPrevented).toBe(false);

    // The lines are joined before any other `input` listener reads the value
    textArea.value = 'One\nTwo';
    textArea.setSelectionRange(5, 5);
    textArea.dispatchEvent(new InputEvent('input'));
    expect(onInput).toHaveLastReturnedWith('One Two');
    expect(textArea.selectionStart).toBe(5);

    textArea.value = 'One';
    textArea.dispatchEvent(new InputEvent('input'));
    expect(onInput).toHaveLastReturnedWith('One');

    unregister();
    expect(beforeInput('insertLineBreak').defaultPrevented).toBe(false);
    textArea.value = 'One\nTwo';
    textArea.dispatchEvent(new InputEvent('input'));
    expect(onInput).toHaveLastReturnedWith('One\nTwo');
    textArea.remove();
  });

  it('inserts pasted text with its lines joined, keeping the undo history', () => {
    const textArea = document.createElement('textarea');
    const original = document.execCommand;
    const execCommand = vi.fn(() => true);

    document.execCommand = execCommand;

    const unregister = registerRawTextSingleLine(textArea);

    /**
     * Fire a `beforeinput` event.
     * @param {InputEventInit} init Event properties.
     * @returns {InputEvent} Event.
     */
    const beforeInput = ({ dataTransfer, ...init }) => {
      const event = new InputEvent('beforeinput', { cancelable: true, ...init });

      // Happy DOM ignores the `dataTransfer` option
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer ?? null });
      textArea.dispatchEvent(event);

      return event;
    };

    try {
      expect(
        beforeInput({ inputType: 'insertFromPaste', data: 'One\n\nTwo' }).defaultPrevented,
      ).toBe(true);
      expect(execCommand).toHaveBeenLastCalledWith('insertText', false, 'One Two');

      const dataTransfer = new DataTransfer();

      dataTransfer.setData('text/plain', 'Three\nFour');
      expect(
        beforeInput({ inputType: 'insertReplacementText', dataTransfer }).defaultPrevented,
      ).toBe(true);
      expect(execCommand).toHaveBeenLastCalledWith('insertText', false, 'Three Four');

      // A single line, or a drop, is left to the browser, and the `input` listener
      expect(beforeInput({ inputType: 'insertFromPaste', data: 'Five' }).defaultPrevented).toBe(
        false,
      );
      expect(
        beforeInput({ inputType: 'insertFromDrop', data: 'Six\nSeven' }).defaultPrevented,
      ).toBe(false);
      expect(beforeInput({ inputType: 'insertFromPaste' }).defaultPrevented).toBe(false);

      // Without `execCommand()`, the `input` listener joins the lines
      // @ts-ignore
      document.execCommand = undefined;
      expect(
        beforeInput({ inputType: 'insertFromPaste', data: 'Six\nSeven' }).defaultPrevented,
      ).toBe(false);
      expect(execCommand).toHaveBeenCalledTimes(2);
    } finally {
      document.execCommand = original;
      unregister();
    }
  });
});
