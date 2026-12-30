import { describe, expect, it } from 'vitest';
import {
  getBlockType,
  insertLink,
  insertMarkdown,
  joinLines,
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

describe('toggleInlineFormat with block prefixes and existing markers', () => {
  /**
   * Toggle the format on the marked value.
   * @param {string} marked Value with markers.
   * @param {any} [type] Format type.
   * @returns {string} Result with markers.
   */
  const toggle = (marked, type = 'bold') =>
    apply(state(marked), toggleInlineFormat(state(marked), type));

  it.each([
    ['|- one\n- two|', '- **|one**\n- **two|**'],
    ['|## T|', '## **|T|**'],
    ['|1. one\n2) two|', '1. **|one**\n2) **two|**'],
    ['|- [ ] one\n  * [x] two|', '- [ ] **|one**\n  * [x] **two|**'],
    ['|> > - one\n> ## two|', '> > - **|one**\n> ## **two|**'],
  ])('puts the markers after the prefixes in %j, and removes them again', (before, after) => {
    expect(toggle(before)).toBe(after);
    expect(toggle(after).replaceAll('|', '')).toBe(before.replaceAll('|', ''));
  });

  it('leaves a thematic break, and formats only the lines that need it', () => {
    expect(toggle('|- - -|')).toBe('|- - -|');
    expect(toggle('|**one**\ntwo|')).toBe('**|one**\n**two|**');
  });

  it('only unwraps markers that pair with each other', () => {
    expect(toggle('|**a** and **b**|')).toBe('**|a and b|**');
    expect(toggle('**|a** and **b|**')).toBe('**|a and b|**');
    expect(toggle('**a |b** c|')).toBe('**|a b c|**');
    expect(toggle('|_a_ and _b_|', 'italic')).toBe('_|a and b|_');
    expect(toggle('|~~a~~ and ~~b~~|', 'strikethrough')).toBe('~~|a and b|~~');
    expect(toggle('|`a` and `b`|', 'code')).toBe('`|a and b|`');
  });

  it('tells italic from bold, and code from markers', () => {
    expect(toggle('|***a***|')).toBe('*|a|*');
    expect(toggle('|*a* and *b*|')).toBe('**|*a* and *b*|**');
    expect(toggle('|__a__|', 'italic')).toBe('_|__a__|_');
    expect(toggle('__|a|__', 'italic')).toBe('___|a|___');
    expect(toggle('|**a `**` b**|')).toBe('|a `**` b|');
    expect(toggle('|``a`b``|', 'code')).toBe('|a`b|');
    expect(toggle('|a`b|', 'code')).toBe('``|a`b|``');
    expect(toggle('|`a` `` b`c ``|', 'code')).toBe('``|a b`c|``');
  });

  it('removes markers within a word', () => {
    expect(toggle('foo_|bar|_baz', 'italic')).toBe('foo|bar|baz');
  });
});

describe('nested list items', () => {
  /**
   * Change the block type on the marked value.
   * @param {string} marked Value with markers.
   * @param {any} type Block type.
   * @returns {string} Result with markers.
   */
  const change = (marked, type) => apply(state(marked), setBlockType(state(marked), type));

  it('detects their type', () => {
    expect(getBlockType(state('- one\n  - |two'))).toBe('bulleted-list');
    expect(getBlockType(state('1. one\n\n   2. |two'))).toBe('numbered-list');
    expect(getBlockType(state('- one\n  - [ ] |two'), { hasTaskList: true })).toBe('task-list');
    // Indented code, rather than a list item
    expect(getBlockType(state('    - |code'))).toBe('paragraph');
    expect(getBlockType(state('- one\n\n      - |code'))).toBe('paragraph');
    expect(getBlockType(state('- one\n\ntext\n  - |two'))).toBe('paragraph');
  });

  it('changes them in place, keeping them nested, numbered per level', () => {
    expect(change('|- one\n  - two|', 'numbered-list')).toBe('1. |one\n   1. two|');
    expect(change('|- a\n  - b\n  - c\n- d\n  - e|', 'numbered-list')).toBe(
      '1. |a\n   1. b\n   2. c\n2. d\n   1. e|',
    );
    expect(change('|1. one\n   1. two|', 'task-list')).toBe('- [ ] |one\n   - [ ] two|');
    expect(change('- one\n  - [ ] t|wo', 'bulleted-list')).toBe('- one\n  - t|wo');
    expect(change('  - |one', 'numbered-list')).toBe('  1. |one');
  });

  it('keeps a later paragraph of an item in it', () => {
    expect(change('|- a\n\n  b|', 'numbered-list')).toBe('1. |a\n\n   b|');
  });

  it('moves what is nested in a changed item along with it', () => {
    expect(change('- |one\n  - two\n\n  more\n- three', 'numbered-list')).toBe(
      '1. |one\n   - two\n\n   more\n- three',
    );
  });

  it('leaves indented code outside a list', () => {
    expect(change('    - |code', 'paragraph')).toBe('    - |code');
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
