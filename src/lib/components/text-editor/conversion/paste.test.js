import {
  $getRoot as getRoot,
  $getSelection as getSelection,
  KEY_DOWN_COMMAND,
  PASTE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  $setSelection as setSelection,
} from 'lexical';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { initEditor } from '../core.js';
import { exportHtml } from './html/index.js';
import { convertMarkdownToLexical } from './import.js';
import { pasteMarkdown } from './paste.js';
import { exportMarkdown } from './update.js';
import { liquidLinksSyntax, liquidSyntax } from '../../../test-utils/liquid-syntax.js';
import { mdxSyntax } from '../syntaxes/mdx/index.js';
import { createComponent } from '../../../test-utils/editor-component.js';
import { disableCodeHighlighter } from '../../../test-utils/editor.js';

/**
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 */

const { platform, prepare, importing } = vi.hoisted(() => ({
  importing: { error: false },
  platform: { mac: false },
  prepare: { error: false },
}));

vi.mock('./import.js', async (importOriginal) => {
  const original = /** @type {any} */ (await importOriginal());

  return {
    ...original,
    /**
     * Prepare Markdown, or fail if told so.
     * @param {any[]} args Arguments.
     * @returns {any} Prepared Markdown.
     * @throws {Error} The Markdown can’t be read.
     */
    prepareMarkdown: (...args) => {
      if (prepare.error) {
        throw new Error('Unreadable');
      }

      return original.prepareMarkdown(...args);
    },
    /**
     * Import Markdown, or fail if told so.
     * @param {any[]} args Arguments.
     * @returns {any} Nodes.
     * @throws {Error} The Markdown can’t be converted.
     */
    $importMarkdown: (...args) => {
      if (importing.error) {
        throw new Error('Not importable');
      }

      return original.$importMarkdown(...args);
    },
  };
});

vi.mock('@sveltia/utils/events', async (importOriginal) => ({
  .../** @type {object} */ (await importOriginal()),
  /**
   * Whether the platform is macOS.
   * @returns {boolean} Result.
   */
  isMac: () => platform.mac,
}));

/** @type {(() => void)[]} */
const disposers = [];

beforeAll(() => {
  disableCodeHighlighter();
});

/**
 * Create an editor with the given Markdown, and the caret at the end of it.
 * @param {string} value Markdown.
 * @param {Partial<TextEditorConfig>} [config] Configuration.
 * @returns {Promise<ReturnType<typeof initEditor>>} Editor.
 */
const createEditor = async (value, config = {}) => {
  const result = initEditor({
    modes: ['rich-text'],
    enabledButtons: ['bold', 'italic', 'link', 'bulleted-list', 'numbered-list'],
    components: [],
    useMarkdownShortcuts: false,
    isCodeEditor: false,
    ...config,
  });

  disposers.push(result.dispose);
  await convertMarkdownToLexical(result.editor, value, result.enabledTransformers);
  result.editor.update(() => getRoot().selectEnd(), { discrete: true });

  return result;
};

/**
 * Export the content of the given editor as Markdown.
 * @param {Awaited<ReturnType<typeof createEditor>>} editor Editor.
 * @returns {string} Markdown.
 */
const readMarkdown = ({ editor, enabledTransformers }) =>
  editor.read(() => exportMarkdown(enabledTransformers));

/**
 * Create a `keydown` event for V with the given modifiers.
 * @param {KeyboardEventInit} init Modifiers.
 * @returns {KeyboardEvent} Event.
 */
const createKeyEvent = (init) =>
  new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', cancelable: true, ...init });

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  platform.mac = false;
  vi.restoreAllMocks();
});

describe('pasteMarkdown', () => {
  it('inserts the Markdown at the selection, converted to the nodes', async () => {
    const editor = await createEditor('Intro');

    await pasteMarkdown(editor.editor, '- [One](https://example.com/)\n- **Two**', [
      ...editor.enabledTransformers,
    ]);

    expect(readMarkdown(editor)).toBe('Intro\n\n- [One](https://example.com/)\n- **Two**');
  });

  it('inserts inline Markdown into the paragraph', async () => {
    const editor = await createEditor('Intro');

    await pasteMarkdown(editor.editor, ' *one*', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('Intro _one_');
  });

  it('keeps escaped characters as literal text', async () => {
    const editor = await createEditor('');

    await pasteMarkdown(
      editor.editor,
      '1\\. Not a list, \\*not italic\\*',
      editor.enabledTransformers,
    );

    expect(editor.editor.read(() => getRoot().getTextContent())).toBe(
      '1. Not a list, *not italic*',
    );
  });

  it('converts the syntax Lexical doesn’t support, like a setext heading', async () => {
    const editor = await createEditor('', { enabledButtons: ['heading-1'] });

    await pasteMarkdown(editor.editor, 'Title\n=====', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('# Title');
  });

  it('inserts a code block even if the highlighter fails to load', async () => {
    const editor = await createEditor('', { enabledButtons: ['code-block'] });

    await pasteMarkdown(editor.editor, '```js\nconst a = 1;\n```', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('```js\nconst a = 1;\n```');
  });

  it('keeps escaped characters next to a horizontal rule', async () => {
    const editor = await createEditor('');

    await pasteMarkdown(editor.editor, '\\*One\\*\n\n---', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('\\*One\\*\n\n***');
  });

  it('inserts a table where the caret was', async () => {
    const editor = await createEditor('Intro\n\nOutro');

    editor.editor.update(() => getRoot().getFirstChildOrThrow().selectEnd(), { discrete: true });
    await pasteMarkdown(editor.editor, '| A |\n| - |\n| 1 |', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('Intro\n\n| A |\n| --- |\n| 1 |\n\nOutro');
  });

  describe('next to existing text', () => {
    const code = '```js\ncode\n```';

    const config = /** @type {Partial<TextEditorConfig>} */ ({
      enabledButtons: ['heading-2', 'blockquote', 'code-block', 'bulleted-list', 'table'],
    });

    /**
     * Paste Markdown in the first text of the value, then type a character.
     * @param {string} value Value.
     * @param {[number, number]} offsets Offsets of the selection.
     * @param {string} text Markdown.
     * @returns {Promise<string>} New value.
     */
    const pasteAt = async (value, [start, end], text) => {
      const editor = await createEditor(value, config);

      editor.editor.update(() => getRoot().getAllTextNodes()[0].select(start, end), {
        discrete: true,
      });
      await pasteMarkdown(editor.editor, text, editor.enabledTransformers);
      editor.editor.update(() => getSelection()?.insertText('@'), { discrete: true });

      return readMarkdown(editor);
    };

    it.each([
      ['a heading', '## Head', '## Head@'],
      ['a quote', '> Quote', '> Quote@'],
      ['a code block', code, '```js\ncode@\n```'],
    ])('keeps %s apart', async (_label, text, atEnd) => {
      expect(await pasteAt('Intro', [5, 5], text)).toBe(`Intro\n\n${atEnd}`);
      expect(await pasteAt('Intro', [2, 2], text)).toBe(`In\n\n${text}\n\n@tro`);
      expect(await pasteAt('Intro', [0, 0], text)).toBe(`${text}\n\n@Intro`);
      expect(await pasteAt('Intro', [2, 4], text)).toBe(`In\n\n${text}\n\n@o`);
      expect(await pasteAt('Intro', [0, 5], text)).toBe(atEnd);
      expect(await pasteAt('## Intro', [5, 5], text)).toBe(`## Intro\n\n${atEnd}`);
      expect(await pasteAt('- Intro', [5, 5], text)).toBe(`- Intro\n\n${atEnd}`);
    });

    it('keeps the blocks at both ends apart', async () => {
      expect(await pasteAt('Intro', [2, 2], `## Head\n\nText\n\n${code}`)).toBe(
        `In\n\n## Head\n\nText\n\n${code}\n\n@tro`,
      );
    });

    it('still joins paragraphs with the text', async () => {
      expect(await pasteAt('Intro', [2, 2], 'a\n\n## Head\n\nb')).toBe('Ina\n\n## Head\n\nb@tro');
    });

    it('doesn’t add blocks to a table cell or a code block', async () => {
      expect(await pasteAt('| A |\n| --- |\n| b |', [1, 1], '## Head')).toBe(
        '| AHead@ |\n| --- |\n| b |',
      );
      expect(await pasteAt('```js\na \n```', [2, 2], code)).toBe('```js\na code@\n```');
    });
  });

  it('pastes the text as is if the Markdown import fails', async () => {
    const editor = await createEditor('Intro ');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    /** @type {import('@lexical/markdown').ElementTransformer} */
    const failingTransformer = {
      type: 'element',
      dependencies: [],
      regExp: /^Boom$/,
      /**
       * Export nothing.
       * @returns {null} Nothing.
       */
      export: () => null,
      /**
       * Fail the import.
       * @throws {Error} Always.
       */
      replace: () => {
        throw new Error('Boom');
      },
    };

    await pasteMarkdown(editor.editor, 'Boom', [failingTransformer]);

    expect(editor.editor.read(() => getRoot().getTextContent())).toBe('Intro Boom');
    expect(consoleError).toHaveBeenCalledOnce();
  });

  it('does nothing if the editor is read-only', async () => {
    const editor = await createEditor('Intro');

    editor.editor.setEditable(false);
    await pasteMarkdown(editor.editor, '- One', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('Intro');
  });

  it('does nothing if the editor has no selection', async () => {
    const editor = await createEditor('Intro');

    editor.editor.update(() => setSelection(null), { discrete: true });
    await pasteMarkdown(editor.editor, '- One', editor.enabledTransformers);

    expect(readMarkdown(editor)).toBe('Intro');
  });
});

describe('Paste as Markdown shortcut', () => {
  /**
   * Press the given keys, then paste the given text as the browser would.
   * @param {Awaited<ReturnType<typeof createEditor>>} editor Editor.
   * @param {KeyboardEventInit} keys Modifiers.
   * @param {string} text Plain text on the clipboard.
   * @returns {KeyboardEvent} `keydown` event.
   */
  const pressAndPaste = ({ editor: lexical }, keys, text) => {
    const clipboardData = new DataTransfer();
    const keyEvent = createKeyEvent(keys);

    clipboardData.setData('text/plain', text);
    lexical.dispatchCommand(KEY_DOWN_COMMAND, keyEvent);
    lexical.dispatchCommand(
      PASTE_COMMAND,
      new ClipboardEvent('paste', { clipboardData, cancelable: true }),
    );

    return keyEvent;
  };

  /**
   * Wait for the editor to have the given Markdown.
   * @param {Awaited<ReturnType<typeof createEditor>>} editor Editor.
   * @param {string} markdown Markdown.
   */
  const waitForMarkdown = async (editor, markdown) => {
    await vi.waitFor(() => {
      expect(readMarkdown(editor)).toBe(markdown);
    });
  };

  it('pastes the plain text as Markdown after Ctrl+Shift+V', async () => {
    const editor = await createEditor('Intro');
    const keyEvent = pressAndPaste(editor, { ctrlKey: true, shiftKey: true }, '- One\n- Two');

    // The browser does the paste
    expect(keyEvent.defaultPrevented).toBe(false);
    await waitForMarkdown(editor, 'Intro\n\n- One\n- Two');
  });

  it('converts text with Windows line breaks', async () => {
    const editor = await createEditor('Intro');

    pressAndPaste(editor, { ctrlKey: true, shiftKey: true }, '- One\r\n- Two\r\n');
    await waitForMarkdown(editor, 'Intro\n\n- One\n- Two');
  });

  it('uses Cmd+Shift+V and Cmd+Option+Shift+V on macOS', async () => {
    platform.mac = true;

    const editor = await createEditor('Intro');

    pressAndPaste(editor, { metaKey: true, shiftKey: true }, '- One');
    await waitForMarkdown(editor, 'Intro\n\n- One');
    pressAndPaste(editor, { metaKey: true, altKey: true, shiftKey: true }, '\n\n- Two');
    await waitForMarkdown(editor, 'Intro\n\n- One\n- Two');
  });

  it('leaves a regular paste alone', async () => {
    const editor = await createEditor('Intro ');

    pressAndPaste(editor, { ctrlKey: true }, '*One*');
    await waitForMarkdown(editor, 'Intro \\*One\\*');
  });

  it('leaves Ctrl+Shift+V alone on macOS', async () => {
    platform.mac = true;

    const editor = await createEditor('Intro ');

    pressAndPaste(editor, { ctrlKey: true, shiftKey: true }, '*One*');
    await waitForMarkdown(editor, 'Intro \\*One\\*');
  });

  it('waits a moment for the paste, like Chrome on macOS fires it in a later task', async () => {
    const editor = await createEditor('Intro');

    vi.useFakeTimers();

    try {
      const clipboardData = new DataTransfer();

      clipboardData.setData('text/plain', '- One');
      editor.editor.dispatchCommand(
        KEY_DOWN_COMMAND,
        createKeyEvent({ ctrlKey: true, shiftKey: true }),
      );
      vi.advanceTimersByTime(500);
      editor.editor.dispatchCommand(
        PASTE_COMMAND,
        new ClipboardEvent('paste', { clipboardData, cancelable: true }),
      );
    } finally {
      vi.useRealTimers();
    }

    await waitForMarkdown(editor, 'Intro\n\n- One');
  });

  it('forgets the shortcut after a second', async () => {
    const editor = await createEditor('Intro ');

    vi.useFakeTimers();

    try {
      const clipboardData = new DataTransfer();

      clipboardData.setData('text/plain', '*One*');
      editor.editor.dispatchCommand(
        KEY_DOWN_COMMAND,
        createKeyEvent({ ctrlKey: true, shiftKey: true }),
      );
      vi.advanceTimersByTime(1000);
      editor.editor.dispatchCommand(
        PASTE_COMMAND,
        new ClipboardEvent('paste', { clipboardData, cancelable: true }),
      );
    } finally {
      vi.useRealTimers();
    }

    await waitForMarkdown(editor, 'Intro \\*One\\*');
  });

  it('forgets the shortcut when another key is pressed', async () => {
    const editor = await createEditor('Intro ');

    editor.editor.dispatchCommand(
      KEY_DOWN_COMMAND,
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
    );
    pressAndPaste(editor, { metaKey: true }, '*One*');
    await waitForMarkdown(editor, 'Intro \\*One\\*');
  });

  it('stops waiting for the paste when the editor is removed', async () => {
    const editor = await createEditor('Intro');
    const clear = vi.spyOn(globalThis, 'clearTimeout');

    editor.editor.dispatchCommand(
      KEY_DOWN_COMMAND,
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
    );
    clear.mockClear();
    editor.dispose();

    expect(clear).toHaveBeenCalled();
  });

  it('leaves a paste without text alone', async () => {
    const editor = await createEditor('Intro');

    pressAndPaste(editor, { ctrlKey: true, shiftKey: true }, '');
    await waitForMarkdown(editor, 'Intro');
  });

  it('pastes the plain text of an input event as Safari does', async () => {
    const editor = await createEditor('Intro');
    const dataTransfer = new DataTransfer();

    dataTransfer.setData('text/plain', '- One');
    editor.editor.dispatchCommand(
      KEY_DOWN_COMMAND,
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
    );
    editor.editor.dispatchCommand(
      PASTE_COMMAND,
      new InputEvent('beforeinput', {
        inputType: 'insertFromPaste',
        dataTransfer,
        cancelable: true,
      }),
    );
    await waitForMarkdown(editor, 'Intro\n\n- One');
  });

  it('leaves a URL to the link paste handler, which links the selected text', async () => {
    const editor = await createEditor('Intro');
    const clipboardData = new DataTransfer();
    const pasteEvent = new ClipboardEvent('paste', { clipboardData, cancelable: true });

    clipboardData.setData('text/plain', 'https://example.com/');
    // The link paste handler reads the target, which a dispatched command doesn’t set
    Object.defineProperty(pasteEvent, 'target', { value: document.createElement('div') });
    editor.editor.update(() => getRoot().getAllTextNodes()[0].select(0, 5), { discrete: true });
    editor.editor.dispatchCommand(
      KEY_DOWN_COMMAND,
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
    );
    editor.editor.dispatchCommand(PASTE_COMMAND, pasteEvent);
    await waitForMarkdown(editor, '[Intro](https://example.com/)');
  });

  it('leaves a paste that is neither a clipboard event nor an input event alone', async () => {
    const editor = await createEditor('Intro');
    const update = vi.spyOn(editor.editor, 'update');

    editor.editor.dispatchCommand(
      KEY_DOWN_COMMAND,
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
    );
    editor.editor.dispatchCommand(PASTE_COMMAND, createKeyEvent({ ctrlKey: true, shiftKey: true }));
    await new Promise((resolve) => {
      setTimeout(resolve);
    });

    // Only the rich text editor handles the paste, which has nothing to insert
    expect(update.mock.calls.filter(([, options]) => options?.tag === 'paste')).toHaveLength(1);
  });

  it('is not available in the code editor', async () => {
    const editor = await createEditor('', { isCodeEditor: true });
    // The shortcut is only remembered until the key event is over
    const timer = vi.spyOn(globalThis, 'setTimeout');

    editor.editor.dispatchCommand(
      KEY_DOWN_COMMAND,
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
    );

    expect(timer).not.toHaveBeenCalled();
  });
});

describe('Regular paste of Markdown as plain text', () => {
  /** @type {TextEditorConfig['enabledButtons']} */
  const codeButtons = ['bold', 'link', 'code-block'];

  const example = [
    '<h1>Hi</h1>',
    '',
    'Oh, hello world! Take [this](https://github.com/netlify/netlify-cms/) with you.',
  ].join('\n');

  /**
   * Paste the given data without the shortcut, and wait for it to be handled.
   * @param {Awaited<ReturnType<typeof createEditor>>} editor Editor.
   * @param {string | Record<string, string>} data Plain text, or data by type.
   * @param {EventTarget} [target] Event target.
   */
  const paste = async ({ editor: lexical }, data, target = document.createElement('div')) => {
    const clipboardData = new DataTransfer();

    Object.entries(typeof data === 'string' ? { 'text/plain': data } : data).forEach(
      ([type, value]) => {
        clipboardData.setData(type, value);
      },
    );

    const event = new ClipboardEvent('paste', { clipboardData, cancelable: true });

    // The link paste handler reads the target, which a dispatched command doesn’t set
    Object.defineProperty(event, 'target', { value: target });
    lexical.dispatchCommand(PASTE_COMMAND, event);
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  };

  /**
   * Get the text of the editor.
   * @param {Awaited<ReturnType<typeof createEditor>>} editor Editor.
   * @returns {string} Text.
   */
  const readText = ({ editor }) => editor.read(() => getRoot().getTextContent());

  /**
   * Whether the editor has a link.
   * @param {Awaited<ReturnType<typeof createEditor>>} editor Editor.
   * @returns {boolean} Result.
   */
  const hasLink = ({ editor }) =>
    editor.read(() =>
      getRoot()
        .getAllTextNodes()
        .some((node) => node.getParent()?.getType() === 'link'),
    );

  it('converts a link along with raw HTML, saved as copied', async () => {
    const editor = await createEditor('');

    await paste(editor, example);
    expect(readMarkdown(editor)).toBe(example);
    expect(hasLink(editor)).toBe(true);
  });

  it('converts text with Windows line breaks', async () => {
    const editor = await createEditor('', { enabledButtons: ['heading-2', 'link'] });

    await paste(editor, '## Title\r\n\r\n[a](/b)\r\n');
    expect(readMarkdown(editor)).toBe('## Title\n\n[a](/b)');
  });

  it('is undone to the literal text, then to the original content', async () => {
    const editor = await createEditor('Intro ');

    await paste(editor, 'see [this](https://example.com/).');
    expect(readMarkdown(editor)).toBe('Intro see [this](https://example.com/).');
    expect(hasLink(editor)).toBe(true);

    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readText(editor)).toBe('Intro see [this](https://example.com/).');
    expect(hasLink(editor)).toBe(false);

    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readText(editor)).toBe('Intro ');

    editor.editor.dispatchCommand(REDO_COMMAND, undefined);
    expect(hasLink(editor)).toBe(false);
    editor.editor.dispatchCommand(REDO_COMMAND, undefined);
    expect(hasLink(editor)).toBe(true);
  });

  it('is undone to the same literal text as pasted without a conversion', async () => {
    const markdown = '## A\n\n- b\tc\n- **d**\n';
    const converted = await createEditor('One two', { enabledButtons: ['heading-2', 'bold'] });
    const literal = await createEditor('One two', { enabledButtons: ['heading-2', 'bold'] });

    [converted, literal].forEach(({ editor }) => {
      editor.update(() => getRoot().getAllTextNodes()[0].select(1, 5), { discrete: true });
    });

    await paste(converted, markdown);
    converted.editor.dispatchCommand(UNDO_COMMAND, undefined);
    // Unknown data keeps the text from being converted
    await paste(literal, { 'text/plain': markdown, 'text/x-test': 'a' });
    expect(readMarkdown(converted)).toBe(readMarkdown(literal));

    converted.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readMarkdown(converted)).toBe('One two');
  });

  it('keeps a change made right before it', async () => {
    const editor = await createEditor('Intro');

    editor.editor.update(() => getRoot().selectEnd().insertText(' typed '));
    await paste(editor, '**a**');
    expect(readMarkdown(editor)).toBe('Intro typed **a**');
    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readText(editor)).toBe('Intro typed ');
  });

  it.each([
    'It costs 5 * 3, or a_b and snake_case_name.',
    '*One* and _two_',
    'Version 1. is out',
    '- One',
    'https://example.com/a_b_c',
    '/usr/local/**/*.js',
    '<h1>Hi</h1>',
  ])('leaves other text alone: %s', async (text) => {
    const editor = await createEditor('');

    await paste(editor, text);
    expect(readText(editor)).toBe(text);
    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readText(editor)).toBe('');
  });

  it('prefers HTML on the clipboard', async () => {
    const editor = await createEditor('');

    await paste(editor, { 'text/plain': '**a**', 'text/html': '<p>**a**</p>' });
    expect(readText(editor)).toBe('**a**');
  });

  it('links the selected text to a pasted URL', async () => {
    const editor = await createEditor('Intro');

    editor.editor.update(() => getRoot().getAllTextNodes()[0].select(0, 5), { discrete: true });
    await paste(editor, 'https://example.com/');
    expect(readMarkdown(editor)).toBe('[Intro](https://example.com/)');
  });

  it.each([
    ['a code block', '```\nab\n```', ['code-block']],
    ['inline code', '`ab`', ['code']],
    ['a link', '[ab](/c)', ['link']],
  ])('keeps the text literal in %s', async (_label, value, enabledButtons) => {
    const editor = await createEditor(value, {
      enabledButtons: /** @type {any} */ ([...enabledButtons, 'bold']),
    });

    editor.editor.update(
      () => {
        const [node] = getRoot().getAllTextNodes();

        // The browser selection normally brings the format of the text
        node.select(1, 1).setFormat(node.getFormat());
      },
      { discrete: true },
    );
    await paste(editor, '**x**');
    expect(readText(editor)).toBe('a**x**b');
  });

  it('leaves a paste in a text field of a component alone', async () => {
    const editor = await createEditor('Intro');
    const root = document.createElement('div');
    const input = document.createElement('input');

    document.body.append(root);
    editor.editor.setRootElement(root);
    root.append(input);
    input.focus();
    await paste(editor, '**x**', input);
    expect(readText(editor)).toBe('Intro');
    root.remove();
  });

  it('leaves a paste without a selection alone', async () => {
    const editor = await createEditor('Intro');

    editor.editor.update(() => setSelection(null), { discrete: true });
    await paste(editor, '**x**');
    expect(readText(editor)).toBe('Intro');
  });

  it('keeps a single-line field on one line', async () => {
    const editor = await createEditor('', { multiline: false });

    await paste(editor, '# A\n\n[b](/c)');
    expect(readMarkdown(editor)).not.toContain('\n');
    expect(hasLink(editor)).toBe(true);
  });

  it('drops an unsafe link', async () => {
    const editor = await createEditor('');

    await paste(editor, '**a** [b](javascript:alert(1))');
    expect(hasLink(editor)).toBe(false);
    expect(readMarkdown(editor)).toBe('**a** b');
  });

  it.each([
    ['**x**', '| A |\n| --- |\n| b**x** |'],
    ['- x\n- y', '| A |\n| --- |\n| b- x<br>\\- y |'],
  ])('only converts inline Markdown in a table cell: %j', async (text, expected) => {
    const editor = await createEditor('| A |\n| --- |\n| b |');

    editor.editor.update(() => getRoot().getAllTextNodes()[1].select(1, 1), { discrete: true });
    await paste(editor, text);
    expect(readMarkdown(editor)).toBe(expected);
  });

  it('gives the same result as the shortcut in HTML', async () => {
    const editor = await createEditor('', { format: 'html' });

    await paste(editor, '**a** <script>b</script>');
    expect(editor.editor.read(() => exportHtml(editor.editor))).toBe(
      '<p><strong>a</strong> &lt;script&gt;b&lt;/script&gt;</p>',
    );
  });

  it.each([
    ['MDX', mdxSyntax, '**a** <b>c</b><br />'],
    ['a registered syntax', liquidSyntax, '**a** <kbd>b</kbd>'],
    ['a disabled button', undefined, '## a\n\n[c](/d)'],
  ])('gives the same result as the shortcut with %s', async (_label, syntax, text) => {
    const pasted = await createEditor('', { syntax });
    const expected = await createEditor('', { syntax });

    await paste(pasted, text);
    await pasteMarkdown(expected.editor, text, expected.enabledTransformers);
    expect(readMarkdown(pasted)).toBe(text);
    expect(readMarkdown(expected)).toBe(text);
  });

  it.each([
    ['a title', '[Docs](https://example.com "{{ a }}")'],
    ['an encoded title', '[Docs](https://example.com "&#123;&#123; b }}")'],
    ['a URL', '**x** [Docs](/{{c}})'],
    ['a nested link', '## x\n\n- y\n- **[Docs](/d "{% e %}")**'],
  ])('keeps the text literal with syntax in %s of a link', async (_label, text) => {
    const editor = await createEditor('Intro ', { syntax: liquidLinksSyntax });

    await paste(editor, text);
    expect(hasLink(editor)).toBe(false);
    expect(readText(editor).replace(/\n+/g, '\n')).toBe(`Intro ${text.replace(/\n+/g, '\n')}`);
    expect(readMarkdown(editor)).not.toMatch(/(?<!\\)\{[{%]/);
    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readText(editor)).toBe('Intro ');
  });

  it.each([
    ['a link', 'a [b](/c "{{ hs1 }}")'],
    ['a link to a script', '**a** [b](java{{hs2}}script:alert(1))'],
    ['a link to a script with an empty comment', '**a** [b](java{##}script:alert(1))'],
    ['a code block', '```js title="{% include hs3 %}"\nb\n```'],
    ['a code block with tildes', '~~~js {{ hs4 }}\nb\n~~~'],
  ])('keeps the text literal without a syntax if %s hides code', async (_label, text) => {
    const editor = await createEditor('', { enabledButtons: codeButtons });

    await paste(editor, text);
    expect(readText(editor).replace(/\n+/g, '\n')).toBe(text);
  });

  it.each([
    ['Liquid', liquidSyntax],
    ['Liquid with its links', liquidLinksSyntax],
  ])('keeps a code block literal if it hides %s code', async (_label, syntax) => {
    const editor = await createEditor('', { syntax, enabledButtons: codeButtons });
    const text = '```js title="{% include x %}"\nb\n```';

    await paste(editor, text);
    expect(readText(editor).replace(/\n+/g, '\n')).toBe(text);
  });

  it.each([
    ['no syntax', undefined, '{1,3} title="a.js"'],
    ['an ID', undefined, '{#id .b}'],
    ['a syntax', liquidLinksSyntax, '{1,3} title="a.js"'],
    ['MDX', mdxSyntax, 'title={"a"}'],
  ])('converts a code block with other metadata: %s', async (_label, syntax, meta) => {
    const editor = await createEditor('', { syntax, enabledButtons: codeButtons });
    const text = `\`\`\`js ${meta}\nb\n\`\`\``;

    await paste(editor, text);
    expect(readText(editor)).toBe('b');
    expect(readMarkdown(editor)).toBe(text);
  });

  describe('with an editor component', () => {
    const note = createComponent('hidden-note', /^:::note\n([^]*?)\n:::$/m, {
      inline: false,
      around: [':::note\n', '\n:::'],
    });

    const image = createComponent('hidden-image', /!\[([^\]]*)\]\(([^)]*)\)/, {
      /**
       * Get the Markdown of an image.
       * @param {string[]} captures Alternative text and source.
       * @returns {string} Markdown.
       */
      getMarkdown: ([alt, src]) => `![${alt}](${src})`,
    });

    it.each([
      ['a title', ':::note\n[Docs](/a "{{ hc1 }}")\n:::'],
      ['an encoded title', ':::note\n[Docs](/a "&#123;{ hc2 }}")\n:::'],
      ['a code block', ':::note\n```js {{ hc3 }}\na\n```\n:::'],
      ['an attribute', ':::note\n<a b="[Docs](/{{hc4}})">\n:::'],
      ['an encoded attribute', ':::note\n<a b="[Docs](/&lcub;&#x7B;hc5}})">\n:::'],
      ['its text', ':::note\n{{ hc7 }}\n:::'],
      ['HTML', ':::note\n<img src="x" onerror="alert(1)">\n:::'],
      ['an image', '![a](/b.png "{{ hc6 }}")'],
    ])('keeps the text literal with code in %s', async (_label, text) => {
      const value = `**x**\n\n${text}`;

      await Promise.all(
        [undefined, liquidSyntax, liquidLinksSyntax].map(async (syntax) => {
          const editor = await createEditor('', {
            syntax,
            enabledButtons: codeButtons,
            components: [note, image],
          });

          await paste(editor, value);
          expect(readText(editor).replace(/\n+/g, '\n')).toBe(value.replace(/\n+/g, '\n'));
        }),
      );
    });

    it.each([
      ['no code', ':::note\n[Docs](/a "b")\n:::'],
      ['an image', '![a](/b.png)'],
    ])('converts one with %s', async (_label, text) => {
      const editor = await createEditor('', {
        syntax: liquidLinksSyntax,
        components: [note, image],
      });

      await paste(editor, `**x**\n\n${text}`);
      expect(readMarkdown(editor)).toBe(`**x**\n\n${text}`);
      expect(readText(editor)).not.toContain('a');
    });
  });

  it('doesn’t trust the links it converts', async () => {
    const link = '[Docs](/a "{{ tl1 }}")';
    const mdx = await createEditor('', { syntax: mdxSyntax });
    const liquid = await createEditor('', { syntax: liquidLinksSyntax });

    await paste(mdx, `**x** ${link} \\* y`);
    expect(hasLink(mdx)).toBe(true);
    await paste(liquid, `**x** ${link}`);
    expect(hasLink(liquid)).toBe(false);
  });

  it('converts links with syntax the value already has, or with the shortcut', async () => {
    const existing = '[a](/{{f}}) and';
    const editor = await createEditor(existing, { syntax: liquidLinksSyntax });

    await paste(editor, ' [b](/{{f}})');
    expect(readMarkdown(editor)).toBe(`${existing} [b](/{{f}})`);
    await pasteMarkdown(editor.editor, ' [c](/{{g}})', editor.enabledTransformers);
    expect(readMarkdown(editor)).toBe(`${existing} [b](/{{f}}) [c](/{{g}})`);
  });

  it.each([
    ['HTML with an attribute', undefined, '**a** <img src="x" onerror="alert(1)">'],
    ['a harmful element', undefined, '- a\n- b <script>c</script>'],
    ['an HTML block', undefined, '## a\n\n<div>\n`<img src="x" onerror="alert(1)">`\n</div>'],
    ['HTML over some lines', undefined, '## a\n\n<div\n  onclick="alert(1)">\nb\n</div>'],
    ['an unsafe definition', undefined, '**a** [b][c]\n\n[c]: javascript:alert(1)'],
    ['an unsafe definition over two lines', undefined, '**a** [b][c]\n\n[c]:\njavascript:alert(1)'],
    ['an MDX expression', mdxSyntax, '**a** {alert(1)}'],
    ['a JSX tag', mdxSyntax, '**a** <B c={alert(1)} />'],
    ['an MDX statement', mdxSyntax, '**a**\n\nexport const b = alert(1)'],
    ['a registered syntax', liquidSyntax, '**a** {{ b_c_d }}'],
  ])('keeps the text literal with %s', async (_label, syntax, text) => {
    const editor = await createEditor('Intro ', { syntax });

    await paste(editor, text);
    expect(readText(editor).replace(/\n+/g, '\n')).toBe(`Intro ${text.replace(/\n+/g, '\n')}`);

    // The user can still ask for it
    const converted = await createEditor('', { syntax });

    await pasteMarkdown(converted.editor, text, converted.enabledTransformers);
    expect(readText(converted)).not.toContain('**');
  });

  it('escapes a tag joined from the text around a harmless one', async () => {
    const editor = await createEditor('');

    await paste(editor, '**a** <im<b>g src="x" onerror="alert(1)">');
    expect(readMarkdown(editor)).toBe('**a** &#60;im<b>g src="x" onerror="alert(1)">');
  });

  it.each(
    /** @type {[string, Partial<TextEditorConfig>][]} */ ([
      ['**a**<br><kbd>b</kbd> <https://example.com/>', {}],
      ['**a** [b][c]\n\n[c]: https://example.com/ "d"', {}],
      ['**a** `<img src="x">`', {}],
      ['**a** $b < c$ and\n\n***', { math: true }],
      ['```js\na\n```', { enabledButtons: ['code-block'], syntax: liquidSyntax }],
      ['**a** [b](/c "d")', { syntax: liquidLinksSyntax }],
    ]),
  )('converts harmless syntax: %j', async (text, config) => {
    const editor = await createEditor('', {
      enabledButtons: ['bold', 'link', 'code'],
      ...config,
    });

    await paste(editor, text);
    expect(readMarkdown(editor)).toBe(text);
    expect(readText(editor)).not.toContain('**');
  });

  it('keeps the text literal if the links can’t be checked', async () => {
    const editor = await createEditor('Intro ', { syntax: liquidLinksSyntax });

    importing.error = true;
    await paste(editor, '**a**');
    importing.error = false;
    expect(readText(editor)).toBe('Intro **a**');
  });

  it('pastes the text as is if the Markdown can’t be read', async () => {
    const editor = await createEditor('Intro ');

    prepare.error = true;
    await paste(editor, '**a**');
    prepare.error = false;
    expect(readMarkdown(editor)).toBe('Intro \\*\\*a\\*\\*');
    editor.editor.dispatchCommand(UNDO_COMMAND, undefined);
    expect(readText(editor)).toBe('Intro ');
  });

  it('does nothing if the editor becomes read-only', async () => {
    const editor = await createEditor('Intro');

    editor.editor.setEditable(false);
    await paste(editor, '**a**');
    expect(readText(editor)).toBe('Intro');
  });
});
