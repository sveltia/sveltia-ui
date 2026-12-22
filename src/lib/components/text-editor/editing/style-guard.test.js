// @vitest-environment happy-dom

import {
  $createCodeHighlightNode as createCodeHighlightNode,
  $createCodeNode as createCodeNode,
} from '@lexical/code-core';
import {
  $createParagraphNode as createParagraphNode,
  $createTabNode as createTabNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';

const HOSTILE_STYLE = 'position:fixed;inset:0;background:url(https://example.com/a)';

afterEach(disposeEditors);

describe('registerStyleGuard', () => {
  it.each([
    ['the rich text editor', {}],
    ['the code editor', { isCodeEditor: true, defaultLanguage: 'plain' }],
  ])('removes the styles of text and elements in %s', (_name, config) => {
    const { editor } = createEditor(config);

    editor.update(
      () => {
        const code = createCodeNode('plain');
        const highlight = createCodeHighlightNode('b').setStyle(`color:#000;${HOSTILE_STYLE}`);

        code.append(highlight);
        code.setStyle(HOSTILE_STYLE);
        code.setTextStyle(HOSTILE_STYLE);

        const paragraph = createParagraphNode().append(
          createTextNode('a').setStyle(HOSTILE_STYLE),
          createTabNode().setStyle(HOSTILE_STYLE),
        );

        paragraph.setTextStyle('color:#000');
        getRoot().clear().append(paragraph, code);
      },
      { discrete: true },
    );

    const json = JSON.stringify(editor.getEditorState().toJSON());

    expect(json).not.toContain('fixed');
    expect(json).not.toContain('example.com');
    expect(editor.getRootElement()?.innerHTML).not.toContain('fixed');
    expect(editor.getRootElement()?.innerHTML).not.toContain('example.com');
  });
});
