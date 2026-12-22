/**
 * Markdown editing helpers for the plain text mode of the text editor, where the toolbar buttons
 * edit the Markdown source in the `<textarea>` instead of Lexical nodes. Apart from
 * {@link getRawTextState}, {@link applyRawTextEdit}, {@link editRawText},
 * {@link registerRawTextShortcut}, {@link insertComponent} and the other functions that register
 * listeners, everything here is pure: a function takes the current value and selection, and returns
 * the edit to apply.
 */

import { isMac, matchesShortcuts } from '@sveltia/utils/events';
import { getComponentMarkdown } from '../conversion/editor-components.js';
import { findCodeBlocks } from '../conversion/markdown/code-blocks.js';
import {
  ATX_HEADING_MARKER,
  BULLET_LIST_MARKER,
  LIST_MARKER,
  ORDERED_LIST_DELIMITER,
  ORDERED_LIST_NUMBER,
} from '../conversion/markdown/syntax.js';
import { TASK_LIST_ITEM_REGEX } from '../conversion/transformers/task-list.js';

/**
 * @import {
 * TextEditorBlockType,
 * TextEditorComponent,
 * TextEditorFormatType,
 * } from '#lib/typedefs.js';
 * @import { CodeBlock } from '../conversion/markdown/code-blocks.js';
 */

/**
 * Current value and selection of the `<textarea>`.
 * @typedef {object} RawTextState
 * @property {string} value Value.
 * @property {number} start Selection start.
 * @property {number} end Selection end.
 */

/**
 * Edit to apply to the `<textarea>`: replace the text between `start` and `end` with `text`, then
 * select the text between `selectionStart` and `selectionEnd`, which are offsets in the new value.
 * @typedef {object} RawTextEdit
 * @property {number} start Start of the range to replace.
 * @property {number} end End of the range to replace.
 * @property {string} text Replacement text.
 * @property {number} selectionStart New selection start.
 * @property {number} selectionEnd New selection end.
 */

/**
 * Markdown markers for the inline formats. Markdown has no syntax for underline.
 * @type {Record<Exclude<TextEditorFormatType, 'underline'>, string>}
 */
const INLINE_MARKERS = {
  bold: '**',
  italic: '_',
  strikethrough: '~~',
  code: '`',
};

/**
 * Prefix of a heading, list item or blockquote line, including the check box of a task list item,
 * which can only be one or two spaces after the marker; see `TASK_LIST_ITEM_REGEX`.
 */
const BLOCK_PREFIX_REGEX = new RegExp(
  `^(?:${ATX_HEADING_MARKER}[ \\t]+|>[ \\t]?|` +
    `${BULLET_LIST_MARKER}(?:[ \\t]{1,2}\\[[ xX]\\][ \\t]+|[ \\t]+)|` +
    `${ORDERED_LIST_NUMBER}${ORDERED_LIST_DELIMITER}[ \\t]+)`,
);

/**
 * Start of a heading line, capturing the marker.
 */
const HEADING_LINE_REGEX = new RegExp(`^(${ATX_HEADING_MARKER})[ \\t]`);
/**
 * Start of a bulleted list item line.
 */
const BULLET_LIST_LINE_REGEX = new RegExp(`^${BULLET_LIST_MARKER}[ \\t]`);

/**
 * Start of a numbered list item line.
 */
const ORDERED_LIST_LINE_REGEX = new RegExp(
  `^${ORDERED_LIST_NUMBER}${ORDERED_LIST_DELIMITER}[ \\t]`,
);

/**
 * Opening fence of a code block that starts right after the marker of a list item, like `- ~~~`.
 */
const LIST_ITEM_FENCE_REGEX = new RegExp(`^[ \\t]*${LIST_MARKER}[ \\t]`);

/**
 * Split the given text into its leading whitespace, content and trailing whitespace.
 * @param {string} text Text.
 * @returns {[leading: string, content: string, trailing: string]} Parts of the text.
 */
const splitSurroundingWhitespace = (text) => {
  const [, leading, content, trailing] = /** @type {RegExpMatchArray} */ (
    text.match(/^(\s*)([\s\S]*?)(\s*)$/)
  );

  return [leading, content, trailing];
};

/**
 * Get the range of the full lines covered by the selection.
 * @param {RawTextState} state Current state.
 * @returns {{ lineStart: number, lineEnd: number }} Start of the first line and end of the last
 * line, excluding the line break.
 */
const getLineRange = ({ value, start, end }) => {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  // Ignore a selection that ends at the very start of a line, like a triple-clicked line
  const lastIndex = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const lineEndIndex = value.indexOf('\n', lastIndex);

  return { lineStart, lineEnd: lineEndIndex === -1 ? value.length : lineEndIndex };
};

/**
 * Get the index of the line where the selection starts.
 * @param {RawTextState} state Current state.
 * @returns {number} Line index.
 */
const getStartLineIndex = ({ value, start }) => value.slice(0, start).split('\n').length - 1;

/**
 * Find the fenced code block the given line is in, matching the fences the same way the rich text
 * editor imports the Markdown. A code block in a list item, like `- ~~~`, isn’t returned, as its
 * fence line also holds the list marker, which would be lost when leaving the block, so its lines
 * are edited like any other.
 * @param {string[]} lines All the lines.
 * @param {number} lineIndex Index of the line.
 * @returns {CodeBlock | undefined} Code block, or `undefined` if the line is not in a code block.
 */
const findCodeBlock = (lines, lineIndex) => {
  const block = findCodeBlocks(lines).find(
    ({ start, end }) => start <= lineIndex && lineIndex <= end,
  );

  return block && !LIST_ITEM_FENCE_REGEX.test(lines[block.start]) ? block : undefined;
};

/**
 * Get the type of the block where the selection starts.
 * @param {RawTextState} state Current state.
 * @param {object} [options] Options.
 * @param {boolean} [options.hasTaskList] Whether the task list button is enabled, which it isn’t
 * by default. Without it, a task list item is a bulleted list item, as the rich text editor imports
 * it.
 * @returns {TextEditorBlockType} Block type.
 */
export const getBlockType = (state, { hasTaskList = false } = {}) => {
  const lines = state.value.split('\n');
  const lineIndex = getStartLineIndex(state);
  const line = lines[lineIndex];

  if (findCodeBlock(lines, lineIndex)) {
    return 'code-block';
  }

  const [, hashes] = line.match(HEADING_LINE_REGEX) ?? [];

  if (hashes) {
    return /** @type {TextEditorBlockType} */ (`heading-${hashes.length}`);
  }

  if (hasTaskList && TASK_LIST_ITEM_REGEX.test(line)) {
    return 'task-list';
  }

  if (BULLET_LIST_LINE_REGEX.test(line)) {
    return 'bulleted-list';
  }

  if (ORDERED_LIST_LINE_REGEX.test(line)) {
    return 'numbered-list';
  }

  if (line.startsWith('>')) {
    return 'blockquote';
  }

  return 'paragraph';
};

/**
 * Wrap the selection with the Markdown markers of the given inline format, or unwrap it if it’s
 * already formatted. Without a selection, the markers are inserted with the caret in between.
 * @param {RawTextState} state Current state.
 * @param {Exclude<TextEditorFormatType, 'underline'>} type Format type.
 * @returns {RawTextEdit} Edit.
 */
export const toggleInlineFormat = ({ value, start, end }, type) => {
  const marker = INLINE_MARKERS[type];
  const { length } = marker;
  const selected = value.slice(start, end);

  // The markers are selected along with the text
  if (selected.length >= length * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const text = selected.slice(length, -length);

    return { start, end, text, selectionStart: start, selectionEnd: start + text.length };
  }

  // The markers surround the selection
  if (value.slice(start - length, start) === marker && value.slice(end, end + length) === marker) {
    return {
      start: start - length,
      end: end + length,
      text: selected,
      selectionStart: start - length,
      selectionEnd: end - length,
    };
  }

  // Keep the surrounding whitespace out of the markers, because `** bold **` is not bold
  const [leading, content, trailing] = splitSurroundingWhitespace(selected);

  // Inline formatting cannot span multiple paragraphs, so format each line separately
  const text = `${leading}${content
    .split('\n')
    .map((line) => (line.trim() ? `${marker}${line}${marker}` : line))
    .join('\n')}${trailing}`;

  if (!content) {
    const caret = start + leading.length + length;

    return {
      start,
      end,
      text: `${leading}${marker}${marker}${trailing}`,
      selectionStart: caret,
      selectionEnd: caret,
    };
  }

  return {
    start,
    end,
    text,
    selectionStart: start + leading.length + length,
    selectionEnd: start + text.length - trailing.length - length,
  };
};

/**
 * Change the type of the blocks covered by the selection.
 * @param {RawTextState} state Current state.
 * @param {TextEditorBlockType} type New block type.
 * @returns {RawTextEdit} Edit.
 */
export const setBlockType = (state, type) => {
  const { value, start, end } = state;
  const lines = value.split('\n');
  const firstIndex = getStartLineIndex(state);
  const codeBlock = findCodeBlock(lines, firstIndex);

  // Leave a code block by removing its fences, then change the type of the selected lines
  if (codeBlock) {
    const { start: open, end: close, closed } = codeBlock;
    const blockStart = lines.slice(0, open).join('\n').length + (open ? 1 : 0);
    const blockEnd = blockStart + lines.slice(open, close + 1).join('\n').length;
    // The last line of an unclosed block is code, not a closing fence
    const content = lines.slice(open + 1, closed ? close : close + 1).join('\n');
    const contentStart = blockStart + lines[open].length + 1;
    /**
     * Map a position in the whole value to one in the content.
     * @param {number} position Position.
     * @returns {number} Position in the content.
     */
    const map = (position) => Math.min(Math.max(position - contentStart, 0), content.length);
    const edit = setBlockType({ value: content, start: map(start), end: map(end) }, type);

    return {
      start: blockStart,
      end: blockEnd,
      text: `${content.slice(0, edit.start)}${edit.text}${content.slice(edit.end)}`,
      selectionStart: blockStart + edit.selectionStart,
      selectionEnd: blockStart + edit.selectionEnd,
    };
  }

  const { lineStart, lineEnd } = getLineRange(state);
  const oldLines = value.slice(lineStart, lineEnd).split('\n');

  if (type === 'code-block') {
    const text = `\`\`\`\n${oldLines.join('\n')}\n\`\`\``;

    return {
      start: lineStart,
      end: lineEnd,
      text,
      selectionStart: start + 4,
      selectionEnd: end + 4,
    };
  }

  const [, level] = type.match(/^heading-(\d)$/) ?? [];
  let number = 0;

  /**
   * Get the prefix for the given line.
   * @param {string} line Line content without the prefix.
   * @returns {string} Prefix.
   */
  const getPrefix = (line) => {
    if (level) {
      return line.trim() ? `${'#'.repeat(Number(level))} ` : '';
    }

    if (type === 'bulleted-list') {
      return line.trim() ? '- ' : '';
    }

    if (type === 'task-list') {
      return line.trim() ? '- [ ] ' : '';
    }

    if (type === 'numbered-list') {
      if (!line.trim()) {
        return '';
      }

      number += 1;

      return `${number}. `;
    }

    if (type === 'blockquote') {
      return line.trim() ? '> ' : '>';
    }

    return '';
  };

  let offset = 0;
  let selectionStart = start;
  let selectionEnd = end;

  const newLines = oldLines.map((line, index) => {
    const [oldPrefix = ''] = line.match(BLOCK_PREFIX_REGEX) ?? [];
    const content = line.slice(oldPrefix.length);
    const newPrefix = getPrefix(content);
    const oldLineStart = lineStart + oldLines.slice(0, index).join('\n').length + (index ? 1 : 0);
    const oldContentStart = oldLineStart + oldPrefix.length;
    const oldLineEnd = oldLineStart + line.length;
    const newContentStart = oldContentStart + offset + newPrefix.length - oldPrefix.length;
    /**
     * Map a position on the old line to the new line, keeping it after the prefix.
     * @param {number} position Position.
     * @returns {number} New position.
     */
    const map = (position) => newContentStart + Math.max(position - oldContentStart, 0);

    if (start >= oldLineStart && start <= oldLineEnd) {
      selectionStart = map(start);
    }

    if (end >= oldLineStart && end <= oldLineEnd) {
      selectionEnd = map(end);
    }

    offset += newPrefix.length - oldPrefix.length;

    return `${newPrefix}${content}`;
  });

  // The selection may end on the next line, which is left as is, but still shifted
  if (end > lineEnd) {
    selectionEnd = end + offset;
  }

  return {
    start: lineStart,
    end: lineEnd,
    text: newLines.join('\n'),
    selectionStart,
    selectionEnd: Math.max(selectionStart, selectionEnd),
  };
};

/**
 * Replace the selection with a Markdown link.
 * @param {RawTextState} state Current state.
 * @param {object} link Link.
 * @param {string} link.url URL.
 * @param {string} [link.text] Link text. Defaults to the selected text, then the URL.
 * @returns {RawTextEdit} Edit.
 */
export const insertLink = ({ value, start, end }, { url, text }) => {
  // Keep the whitespace around the selected text out of the link, as a double-clicked word may come
  // with a trailing space
  const [leading, selected, trailing] = splitSurroundingWhitespace(value.slice(start, end));
  const label = (text ?? selected).trim() || url;
  const escapedLabel = label.replace(/([[\]\\])/g, '\\$1');
  // A URL with whitespace or parentheses has to be enclosed in angle brackets
  const destination = /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
  const markdown = `[${escapedLabel}](${destination})`;
  const caret = start + leading.length + markdown.length;

  return {
    start,
    end,
    text: `${leading}${markdown}${trailing}`,
    selectionStart: caret,
    selectionEnd: caret,
  };
};

/**
 * Insert the given Markdown at the selection. A block is separated from the surrounding text with
 * blank lines, while inline content is inserted as is.
 * @param {RawTextState} state Current state.
 * @param {string} markdown Markdown to insert.
 * @param {object} [options] Options.
 * @param {boolean} [options.block] Whether the Markdown is a block.
 * @returns {RawTextEdit} Edit.
 */
export const insertMarkdown = ({ value, start, end }, markdown, { block = false } = {}) => {
  if (!block) {
    const caret = start + markdown.length;

    return { start, end, text: markdown, selectionStart: caret, selectionEnd: caret };
  }

  const before = value.slice(0, start).replace(/[ \t]*$/, '');
  const after = value.slice(end).replace(/^[ \t]*/, '');
  const trimmedStart = before.length;
  const trimmedEnd = value.length - after.length;

  const leading = !before
    ? ''
    : before.endsWith('\n\n')
      ? ''
      : before.endsWith('\n')
        ? '\n'
        : '\n\n';

  const trailing = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const text = `${leading}${markdown}${trailing}`;
  // Place the caret after the block
  const caret = trimmedStart + text.length;

  return { start: trimmedStart, end: trimmedEnd, text, selectionStart: caret, selectionEnd: caret };
};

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
 * Line breaks, along with the spaces and tabs around them, to replace with a single space. A match
 * only starts at the beginning of a run of spaces and tabs, so a long run without a line break
 * isn’t scanned again from each of its characters, which would take quadratic time.
 */
const LINE_BREAK_REGEX = /(?<![ \t])[ \t]*(?:\r?\n[ \t]*)+/g;

/**
 * Join the lines of the given value with spaces, for a single-line editor, keeping the caret where
 * it was in the text.
 * @param {object} state Value and caret position.
 * @param {string} state.value Value.
 * @param {number} state.caret Caret position.
 * @returns {{ value: string, caret: number }} Joined value and the new caret position.
 */
export const joinLines = ({ value, caret }) => {
  const before = value.slice(0, caret).replace(LINE_BREAK_REGEX, ' ');

  return {
    value: before + value.slice(caret).replace(LINE_BREAK_REGEX, ' '),
    caret: before.length,
  };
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
