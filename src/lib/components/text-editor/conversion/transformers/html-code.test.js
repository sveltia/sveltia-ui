// @vitest-environment happy-dom

import { $createTextNode as createTextNode } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { escapeCodeInHtml, markCode } from './html-code.js';

describe('escapeCodeInHtml', () => {
  const code = '`<b>`';

  /**
   * Mark the given code.
   * @param {string} markdown Code in Markdown.
   * @returns {string} Marked code.
   */
  const mark = (markdown) => {
    let marked = '';

    createEditor().editor.update(
      () => {
        marked = markCode(createTextNode(markdown), markdown);
      },
      { discrete: true },
    );

    return marked;
  };

  afterEach(disposeEditors);

  /**
   * Mark the code in the given Markdown, and escape it where needed.
   * @param {string} markdown Markdown, with each piece of code as `CODE`.
   * @param {boolean} [hasHtml] Whether the format has HTML blocks.
   * @returns {string} Markdown.
   */
  const convert = (markdown, hasHtml = true) =>
    escapeCodeInHtml(markdown.replaceAll('CODE', mark(code)), hasHtml);

  it.each([
    '<div>\nCODE',
    '<div>CODE</div>',
    '<pre>\n\nCODE',
    '<div>\n-\nCODE',
    '<div>\n- \nCODE',
    '<div>\n>\nCODE',
    '<pre>\n- a\n- CODE',
    '<pre>\n> CODE',
    '<!-- a -->\n- <div>\n  CODE',
    'a\n</div>\nCODE',
    '# a\n<b>\nCODE',
    '> <div>\n> CODE',
    '> <pre>\n>\n>> CODE',
    '- <div>\n  CODE',
    '- <div>\nCODE',
    '- <pre>\n\n  CODE',
    '- <pre>\n  - CODE',
    '-\t<pre>\n\n\tCODE',
    '- a\n  - <pre>\n    - CODE',
    '- a\n\n    <div>\n    CODE',
    '   <div>\nCODE',
    '1. > <div>\n   > CODE',
    '> 1. <pre>\n>\n>    CODE',
  ])('escapes the code in an HTML block: %j', (markdown) => {
    expect(convert(markdown)).toBe(markdown.replace('CODE', '`&#60;b>`'));
    expect(convert(markdown, false)).toBe(markdown.replace('CODE', code));
  });

  it.each([
    'CODE',
    'a <b>c</b> CODE',
    'a\n<b>\nCODE',
    '<div>\n\nCODE',
    '<pre>\n</pre>\nCODE',
    '> <pre>\n\nCODE',
    '> <div>\n>\n> CODE',
    '- <div>\n- CODE',
    '- <div>a</div>\n- CODE\n- <br>\n- CODE',
    '- <pre>\n\nCODE',
    '- a\n  - <pre>\n  - CODE',
    '1. <br>\n2. CODE',
    '    <div>\nCODE',
    'a\n\n    <pre>\n    CODE\n    </pre>',
    '- a\n\nb\n\n    <pre>\n    CODE',
    '>     <div>\n> CODE',
  ])('leaves any other code as is: %j', (markdown) => {
    expect(convert(markdown)).toBe(markdown.replaceAll('CODE', code));
  });

  it.each(['<div>\n', '- <pre>\n', '> <pre>\n', '> ', '- ', '<div>', '\n'])(
    'takes linear time with many of %j',
    (text) => {
      const marked = mark('<b>');

      expectLinearTime(
        (count) => `${text.repeat(count)}${marked}\n${text.repeat(count)}`,
        (markdown) => escapeCodeInHtml(markdown, true),
        2000,
      );
    },
  );
});
