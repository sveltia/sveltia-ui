import { isMac } from '@sveltia/utils/events';
import { describe, expect, it, vi } from 'vitest';
import {
  applyRawTextEdit,
  editRawText,
  focusTextArea,
  getBlockType,
  getRawTextState,
  insertLink,
  insertMarkdown,
  joinLines,
  registerRawTextSelection,
  registerRawTextShortcut,
  registerRawTextSingleLine,
  setBlockType,
  toggleInlineFormat,
} from './raw-markdown.js';
import { expectLinearTime } from '#lib/test-utils/complexity.js';

/**
 * @import { RawTextEdit, RawTextState } from './raw-markdown.js';
 */

/**
 * Create a state from a string where `|` marks the selection start and end, or the caret.
 * @param {string} marked Value with markers.
 * @returns {RawTextState} State.
 */
const state = (marked) => {
  const start = marked.indexOf('|');
  const end = marked.indexOf('|', start + 1);

  return end === -1
    ? { value: marked.replace('|', ''), start, end: start }
    : { value: marked.replaceAll('|', ''), start, end: end - 1 };
};

/**
 * Apply an edit to a state, and mark the new selection like {@link state}.
 * @param {RawTextState} current Current state.
 * @param {RawTextEdit} edit Edit.
 * @returns {string} New value with markers.
 */
const apply = ({ value }, { start, end, text, selectionStart, selectionEnd }) => {
  const newValue = `${value.slice(0, start)}${text}${value.slice(end)}`;
  const before = newValue.slice(0, selectionStart);
  const after = newValue.slice(selectionEnd);

  return selectionStart === selectionEnd
    ? `${before}|${after}`
    : `${before}|${newValue.slice(selectionStart, selectionEnd)}|${after}`;
};

describe('toggleInlineFormat', () => {
  /**
   * Toggle the format on the marked value.
   * @param {string} marked Value with markers.
   * @param {any} type Format type.
   * @returns {string} Result with markers.
   */
  const toggle = (marked, type) => apply(state(marked), toggleInlineFormat(state(marked), type));

  it('wraps the selection with the markers', () => {
    expect(toggle('Hello |world|', 'bold')).toBe('Hello **|world|**');
    expect(toggle('Hello |world|', 'italic')).toBe('Hello _|world|_');
    expect(toggle('Hello |world|', 'strikethrough')).toBe('Hello ~~|world|~~');
    expect(toggle('Hello |world|', 'code')).toBe('Hello `|world|`');
  });

  it('keeps the surrounding whitespace out of the markers', () => {
    expect(toggle('Hello| world |!', 'bold')).toBe('Hello **|world|** !');
  });

  it('formats each line separately', () => {
    expect(toggle('|One\n\nTwo|', 'italic')).toBe('_|One_\n\n_Two|_');
  });

  it('inserts the markers with the caret in between without a selection', () => {
    expect(toggle('Hello |', 'bold')).toBe('Hello **|**');
    expect(toggle('|   |', 'code')).toBe('   `|`');
  });

  it('unwraps the selection when the markers are selected or surround it', () => {
    expect(toggle('Hello |**world**|', 'bold')).toBe('Hello |world|');
    expect(toggle('Hello **|world|**', 'bold')).toBe('Hello |world|');
    expect(toggle('Hello **||**', 'bold')).toBe('Hello |');
  });
});

describe('getBlockType', () => {
  it('detects the type of the line where the selection starts', () => {
    expect(getBlockType(state('|Text'))).toBe('paragraph');
    expect(getBlockType(state('# |Title'))).toBe('heading-1');
    expect(getBlockType(state('Text\n###### |Title'))).toBe('heading-6');
    expect(getBlockType(state('####### |Not a heading'))).toBe('paragraph');
    expect(getBlockType(state('- |Item'))).toBe('bulleted-list');
    expect(getBlockType(state('* |Item'))).toBe('bulleted-list');
    expect(getBlockType(state('- [ ] |Item'), { hasTaskList: true })).toBe('task-list');
    expect(getBlockType(state('* [X] |Item'), { hasTaskList: true })).toBe('task-list');
    // Not a task list item without the space after the check box, or without the task list button
    expect(getBlockType(state('- [x]|Item'), { hasTaskList: true })).toBe('bulleted-list');
    // Nor with more than two spaces after the marker, which Lexical imports as a bulleted list item
    expect(getBlockType(state('-   [ ] |Item'), { hasTaskList: true })).toBe('bulleted-list');
    // Nor with indentation, like any other block
    expect(getBlockType(state('  - [ ] |Item'), { hasTaskList: true })).toBe('paragraph');
    expect(getBlockType(state('- [ ] |Item'))).toBe('bulleted-list');
    expect(getBlockType(state('12. |Item'))).toBe('numbered-list');
    // A list item number can only have up to nine digits, like in CommonMark
    expect(getBlockType(state('1234567890. |Item'))).toBe('paragraph');
    expect(getBlockType(state('> |Quote'))).toBe('blockquote');
  });

  it('detects a fenced code block, closed or not', () => {
    expect(getBlockType(state('```js\n|code\n```'))).toBe('code-block');
    expect(getBlockType(state('|```js\ncode\n```'))).toBe('code-block');
    expect(getBlockType(state('```js\ncode\n```|'))).toBe('code-block');
    expect(getBlockType(state('```js\ncode\n```\n|Text'))).toBe('paragraph');
    expect(getBlockType(state('~~~\ncode\n|'))).toBe('code-block');
    expect(getBlockType(state('|Text\n```\ncode\n```'))).toBe('paragraph');
  });

  it('only closes a code block with a fence of the same character, at least as long', () => {
    // A tilde fence doesn’t close a backtick one, so the block runs on
    expect(getBlockType(state('```\ncode\n~~~\n|Text'))).toBe('code-block');
    // A shorter fence is part of the code
    expect(getBlockType(state('````\n```\n|Text\n````'))).toBe('code-block');
    expect(getBlockType(state('````\ncode\n````\n|Text'))).toBe('paragraph');
  });

  it('treats the lines of a code block in a list item like any other', () => {
    expect(getBlockType(state('- ~~~\n  |code\n  ~~~'))).toBe('paragraph');
  });
});

describe('setBlockType', () => {
  /**
   * Change the block type on the marked value.
   * @param {string} marked Value with markers.
   * @param {any} type Block type.
   * @returns {string} Result with markers.
   */
  const change = (marked, type) => apply(state(marked), setBlockType(state(marked), type));

  it('turns lines into headings, keeping the caret in place', () => {
    expect(change('Ti|tle\nText', 'heading-2')).toBe('## Ti|tle\nText');
    expect(change('# Ti|tle', 'heading-3')).toBe('### Ti|tle');
    expect(change('- |Title', 'heading-1')).toBe('# |Title');
  });

  it('moves the caret after the new prefix when it was in the old one', () => {
    expect(change('#|## Title', 'paragraph')).toBe('|Title');
  });

  it('turns every selected line into a list item or a quote, skipping blank lines', () => {
    expect(change('|One\nTwo\n\nThree|', 'bulleted-list')).toBe('- |One\n- Two\n\n- Three|');
    expect(change('|One\nTwo|', 'numbered-list')).toBe('1. |One\n2. Two|');
    expect(change('|One\n\nTwo|', 'blockquote')).toBe('> |One\n>\n> Two|');
    expect(change('|One\n\nTwo|', 'numbered-list')).toBe('1. |One\n\n2. Two|');
    expect(change('|One\n\nTwo|', 'heading-2')).toBe('## |One\n\n## Two|');
  });

  it('turns lines into task list items and back, replacing the whole prefix', () => {
    expect(change('|One\n\nTwo|', 'task-list')).toBe('- [ ] |One\n\n- [ ] Two|');
    expect(change('|- One\n1. Two|', 'task-list')).toBe('- [ ] |One\n- [ ] Two|');
    expect(change('|- [x] One\n- [ ] Two|', 'bulleted-list')).toBe('- |One\n- Two|');
    expect(change('- [x] |One', 'paragraph')).toBe('|One');
    // `[ ]` is text after more than two spaces, so it’s kept
    expect(change('-   [ ] |One', 'paragraph')).toBe('[ ] |One');
  });

  it('ignores a line only selected at its very start', () => {
    expect(change('|One\n|Two', 'bulleted-list')).toBe('- |One\n|Two');
  });

  it('turns lines back into paragraphs', () => {
    expect(change('|> One\n> Two|', 'paragraph')).toBe('|One\nTwo|');
  });

  it('wraps lines in a code block, and unwraps it again', () => {
    expect(change('Text\nco|de\nText', 'code-block')).toBe('Text\n```\nco|de\n```\nText');
    expect(change('Text\n```js\nco|de\n```\nText', 'paragraph')).toBe('Text\nco|de\nText');
    expect(change('```\none\ntw|o\n```', 'heading-1')).toBe('one\n# tw|o');
    // The caret on a fence line moves into the content
    expect(change('|```\ncode\n```', 'paragraph')).toBe('|code');
  });

  it('unwraps an unclosed code block, keeping its last line', () => {
    expect(change('```\none\ntw|o', 'paragraph')).toBe('one\ntw|o');
    // The tilde fence inside a backtick block is code, not a closing fence
    expect(change('```\nco|de\n~~~', 'paragraph')).toBe('co|de\n~~~');
  });

  it('keeps the list marker of a code block in a list item', () => {
    expect(change('- ~~~\n  co|de\n  ~~~\n- Next', 'paragraph')).toBe(
      '- ~~~\n  co|de\n  ~~~\n- Next',
    );
  });
});

describe('insertLink', () => {
  it('links the selected text', () => {
    const current = state('See |the docs|.');

    expect(apply(current, insertLink(current, { url: 'https://example.com' }))).toBe(
      'See [the docs](https://example.com)|.',
    );
  });

  it('keeps the whitespace around the selected text out of the link', () => {
    const current = state('See |docs |here');

    expect(apply(current, insertLink(current, { url: '/a' }))).toBe('See [docs](/a)| here');
  });

  it('uses the given text, or the URL without text', () => {
    const current = state('See |');

    expect(apply(current, insertLink(current, { url: '/a', text: ' Docs ' }))).toBe(
      'See [Docs](/a)|',
    );
    expect(apply(current, insertLink(current, { url: '/a', text: '' }))).toBe('See [/a](/a)|');
  });

  it('escapes the text and encloses a URL with special characters', () => {
    const current = state('|');

    expect(apply(current, insertLink(current, { url: '/a b(c)', text: '[x]' }))).toBe(
      '[\\[x\\]](</a b(c)>)|',
    );
    expect(apply(current, insertLink(current, { url: '/<a>', text: 'x' }))).toBe(
      '[x](</%3Ca%3E>)|',
    );
  });
});

describe('insertMarkdown', () => {
  /**
   * Insert Markdown into the marked value.
   * @param {string} marked Value with markers.
   * @param {string} markdown Markdown.
   * @param {boolean} [block] Whether it’s a block.
   * @returns {string} Result with markers.
   */
  const insert = (marked, markdown, block) =>
    apply(state(marked), insertMarkdown(state(marked), markdown, { block }));

  it('inserts inline content as is', () => {
    expect(insert('A |B', '![x](y)')).toBe('A ![x](y)|B');
    expect(insert('A |old| B', '[x]')).toBe('A [x]| B');
  });

  it('separates a block from the surrounding text with blank lines', () => {
    expect(insert('|', 'BLOCK', true)).toBe('BLOCK\n\n|');
    expect(insert('Before |After', 'BLOCK', true)).toBe('Before\n\nBLOCK\n\n|After');
    expect(insert('Before\n|After', 'BLOCK', true)).toBe('Before\n\nBLOCK\n\n|After');
    expect(insert('Before\n\n|\n\nAfter', 'BLOCK', true)).toBe('Before\n\nBLOCK|\n\nAfter');
    expect(insert('Before|\nAfter', 'BLOCK', true)).toBe('Before\n\nBLOCK\n|\nAfter');
  });
});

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

describe('joinLines', () => {
  it('joins the lines with spaces, keeping the caret where it was in the text', () => {
    expect(joinLines({ value: 'One\n\nTwo  \r\n\tThree', caret: 5 })).toEqual({
      value: 'One Two Three',
      caret: 4,
    });
    expect(joinLines({ value: 'One\nTwo', caret: 2 })).toEqual({ value: 'One Two', caret: 2 });
    expect(joinLines({ value: 'One', caret: 3 })).toEqual({ value: 'One', caret: 3 });
  });

  it('leaves spaces without a line break as they are', () => {
    const value = '  One \t Two  ';

    expect(joinLines({ value, caret: value.length })).toEqual({ value, caret: value.length });
  });

  it('takes linear time on a long run of spaces', () => {
    expectLinearTime(
      (size) => `a${' '.repeat(size)}b`,
      (value) => joinLines({ value, caret: value.length }),
      2000,
    );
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
