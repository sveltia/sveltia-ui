// @vitest-environment happy-dom

import { $getRoot as getRoot } from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';
import { disableCodeHighlighter } from '#lib/test-utils/editor.js';
import { createEditor, disposeEditors } from '#lib/test-utils/html-editor.js';
import { convertMarkdownToLexical } from './import.js';
import { exportMarkdown } from './update.js';

disableCodeHighlighter();
afterEach(disposeEditors);

/**
 * Import Markdown and export it again.
 * @param {string} markdown Markdown.
 * @param {'markdown' | 'mdx'} [format] Format.
 * @returns {Promise<string | undefined>} Markdown.
 */
const roundTrip = async (markdown, format = 'markdown') => {
  const { editor, enabledTransformers } = createEditor({ format });

  return convertMarkdownToLexical(editor, markdown, enabledTransformers);
};

describe('What an edit elsewhere must not change', () => {
  it.each([
    // Backticks over lines in an HTML block
    /* eslint-disable no-template-curly-in-string */
    '<script>\nconst t = `a\n${b} < c`;\n</script>',
    '<script>\nconst a = `x\n<b>${1}</b>`;\n</script>',
    /* eslint-enable no-template-curly-in-string */
    '<p>Use `one\n<two>` and <em>em</em></p>',
    '<div>\n[a](b\n"<c>") <b>d</b>\n</div>',
    // Escapes
    'a \\[b]\n\n[b]: /c',
    'a [b\\]\n\n[b]: /c',
    'a\n\\{:b}',
    'a \\{: .b}',
    // Lists in a definition list
    'a\n: *     <b>',
    'a\n: -\t    <b>',
    'a\n:   1. b\n: - c * d',
    'a\n: * <!--<b>',
    // An unclosed comment in a footnote
    '[^1]: a\n\n    <!--<b>\n\n[^1]',
    // Not a link, but what’s in a tag is no text either
    '<a title="&#91;b]">c</a>\n\n[b]: /d',
    '<a\ntitle="[b&#93;">c</a>\n\n[b]: /d',
    '<http://a.com/&#91;b]>\n\n[b]: /d',
    // Nor is it if it only looks like a tag or an autolink
    '\\<a:b\\[a]> c\n\n[a]: d',
    '\\<b c="\n\n\\[a]"> d\n\n[a]: e',
    // Text, not a check box
    '- \n\n  [ ] a',
    // The editor has such a list as text
    '1) \n   <b\n   c="d">',
    // Definitions
    '- a\n  [b]: c',
    '> a\n> [b]: c',
    '>  a\n>  [b]: c',
    '> > a\n> > [b]: c',
    '> - a\n>   [b]: c',
    '> <div>\n> [b]: c\n> </div>',
    '<div>\n[b]: c\n</div>\n\n[b]',
    'a\n\t[b]: c',
    '> a\n> \t[b]: c',
    '[^a]: b\n    [c]: d',
    '[^a]:\n[b]: c\n\n[b]',
    'a\n[b]: c\n\n[b]',
    '[a]: b\n[c]: d\n\n[c]',
    // The list needs its indentation
    ' - a\n[^b]: c',
  ])('is kept as written: %j', async (markdown) => {
    expect(await roundTrip(markdown)).toBe(markdown);
  });

  it.each([
    ['  1. ```\n     a\n     ```\n\n[^b]: c', '1. ```\n   a\n   ```\n\n[^b]: c'],
    [' - a\n\n      b\n\n[^c]: d', '- a\n\n     b\n\n[^c]: d'],
    ['  * a\n    * b\n\n      c\n\n[^d]: e', '* a\n    * b\n\n      c\n\n[^d]: e'],
  ])('moves along with a list above a footnote: %j', async (markdown, expected) => {
    expect(await roundTrip(markdown)).toBe(expected);
  });

  it.each([
    ['1.\n   <p>a</p>\n2. b', '1. <p>a</p>\n2. b'],
    ['- \n    <!-- a\n<body onload=b>\n\nc', '- <!-- a\n<body onload=b>\n\nc'],
    ['- \n  ```\n  a\n  ```\n- b', '- ```\n  a\n  ```\n- b'],
    ['1)\n   ```\n   a\n   ```', '1) ```\n   a\n   ```'],
    ['- \n  [ ] a\n- b', '- \\[ ] a\n- b'],
  ])('stays in a list item without anything after the marker: %j', async (markdown, expected) => {
    expect(await roundTrip(markdown)).toBe(expected);
  });

  it('is code over two lines of a blockquote in a list item', async () => {
    expect(await roundTrip('- > a `b\n  > <img src=x onerror=c>`')).toBe(
      '- > a \\`b\n  > \\<img src=x onerror=c>\\`',
    );
  });

  it.each([
    ['> a\n > b', '> a\n> b'],
    ['> a\n > <!--\n> <b>\n> -->', '> a\n> <!--\n> <b>\n> -->'],
    ['>a\n> b', '> a\n> b'],
    [">[a]:.\n> 'b'", "> [a]:.\n> 'b'"],
    ['>a\n>b', '>a\n>b'],
  ])('is a blockquote with any marker: %j', async (markdown, expected) => {
    expect(await roundTrip(markdown)).toBe(expected);
  });

  it.each([
    ['a `<b>\n2. > c` d', 'a \\`\\<b>\n2. > c\\` d'],
    ['a `<b>\n2. c` d', 'a \\`\\<b>\n2. c\\` d'],
    // List items
    ['1. a `<b>\n2. c` d', '1. a \\`<b>\n2. c\\` d'],
    ['a\n===\n2. c `<b>\n3. d`', '# a\n\n2. c \\`<b>\n3. d\\`'],
    ['> a `b\n2. <b>c</b>`', '> a \\`b\n\n2. <b>c</b>\\`'],
  ])('is code next to what looks like a list item: %j', async (markdown, expected) => {
    expect(await roundTrip(markdown)).toBe(expected);
  });

  it.each([
    ['x\n[a]: b\n\n[a]', '\\[a]: b\n\n[a]'],
    ['> x\n> [a]: b', '> \\[a]: b'],
    ['- x\n  [a]: b', '-   \\[a]: b'],
    ['<b>\n[a]: b\n\n[a]', '\\[a]: b\n\n[a]'],
    // A definition already
    ['[^c]:\n[a]: b\n\n[a]', '[a]: b\n\n[a]'],
  ])('makes no other definition once the line above is gone: %j', async (markdown, expected) => {
    const { editor, enabledTransformers } = createEditor({ format: 'markdown' });

    await convertMarkdownToLexical(editor, markdown, enabledTransformers);
    editor.update(
      () => {
        const node = getRoot().getFirstDescendant();

        node?.getNextSibling()?.remove();
        node?.remove();
      },
      { discrete: true },
    );
    expect(editor.read(() => exportMarkdown(enabledTransformers)).trim()).toBe(expected);
  });

  it.each([
    // The second quote isn’t in the item
    ['- > a `b\n> <b>c</b>`', '- > a \\`b\n\n> <b>c</b>\\`'],
    // Not a list item, but text of the paragraph
    ['`<b>\n    7. > a `b', '\\`\\<b>\n    7. > a \\`b'],
  ])('is read with the right blockquote: %j', async (markdown, expected) => {
    expect(await roundTrip(markdown)).toBe(expected);
  });

  it.each(['- \n  ```\n\n```', '1. \n   ```\n\n```', 'a\n    ~~~\n- ~~~\n', '- ```\n'])(
    'can be exported with nearly empty code in MDX: %j',
    async (markdown) => {
      expect(await roundTrip(markdown, 'mdx')).toBeTypeOf('string');
    },
  );
});
