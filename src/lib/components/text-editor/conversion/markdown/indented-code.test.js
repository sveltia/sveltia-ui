import { describe, expect, it } from 'vitest';

import { findIndentedCode, markIndentedCode } from './indented-code.js';

/**
 * Get what each line is: `c` for code, `?` for a line that may not be code for every renderer, and
 * `-` for anything else.
 * @param {string} markdown Markdown.
 * @param {number[]} [expected] Indexes of the lines supposed to be code.
 * @returns {string} Result.
 */
const read = (markdown, expected = []) =>
  findIndentedCode(markdown.split('\n'), {
    /**
     * Check if a line is supposed to be code.
     * @param {number} index Index of the line.
     * @returns {boolean} Result.
     */
    isExpected: (index) => expected.includes(index),
  })
    .map(({ isCode, isCertain }) => {
      if (!isCode) {
        return '-';
      }

      return isCertain ? 'c' : '?';
    })
    .join('');

describe('findIndentedCode', () => {
  it.each([
    ['a\n\n    b\n\n    c', '--c-c'],
    ['a\n    b', '--'],
    ['\tb\n \tb', 'cc'],
    // Lists, definitions and footnotes
    ['- a\n\n    b\n\n      c', '----c'],
    ['1) a\n\n    b', '---'],
    ['a\n: b\n\n    c', '----'],
    ['[^1]: a\n\n    b\n\n        c', '----c'],
    ['1. 1. a\n\n     b\n\n          c', '----c'],
    ['-      a\n\n         b', '?-?'],
    // A fenced block on the line of an item, which has to be closed
    ['- ~~~\n  a\n\n    b\n  ~~~\n  c', '-c-cc-'],
    ['1. 1. ```js\n      a\n      ```', '-cc'],
    ['- ```\n  a\n\n  b\n  ```', '-?-??'],
    ['- ```\n  a ``` b\n  ```', '-??'],
    ['<div>\n\n- ```\n  a\n  ```', '---??'],
    ['- ```\n  a', '-?'],
    ['- ```\n  a\n   ```', '-??'],
    ['- ```\n  a\n  ````', '-??'],
    ['- ```\n  a\nb\n  ```', '-?--'],
    ['-      ~~~\n  a\n  ~~~', '?--'],
    ['- a\n\nb\n\n    c', '----c'],
    ['- a\nb\n\n      c', '---c'],
    // An empty item
    ['-\n\n      a', '--?'],
    // A block that a paragraph can’t go on after
    ['# a\n    b\n\n    c', '-?-c'],
    ['***\n    b', '-?'],
    ['```\n\n    a\n```\n    b', '----?'],
    ['~~~ a\n~~~ b\n~~~~', '---'],
    // HTML
    ['<!-- a -->\n\n    b', '--c'],
    ['<div>\n    a\n\n    b\n\n</div>\n\n    c', '---?---c'],
    ['<br><img/>\n\n    a', '--c'],
    ['<div>\n\n</p>\n\n    a', '----?'],
    ['a <b>\n\n    c', '--c'],
    ['<pre>\n\n    a\n</pre>\n\n    b', '-----c'],
    // Renderers don’t agree on where the list ends
    ['- a\n# b\n\n    c\n\nd\n\n    e', '---?---c'],
    ['- a\n# b\n\nc\n\n    d', '-----c'],
    // An item can have another one right in it
    ['- a\n  - ~~~\n    b\n    ~~~', '--cc'],
    ['- a\n  2. ~~~\n    b\n    ~~~', '----'],
    // The line ends the containers it isn’t in, unless it goes on in the paragraph
    ['   - a\n\n    b\n      c', '--??'],
    ['   - a\n===\n\n    b', '---?'],
    ['- a\n2026 b\n\n    c', '----'],
    ['- - a\n\n        b\n\n        c', '--c-c'],
    // Kramdown lets code go on without indentation, and doesn’t take a tab after a space
    ['    a\nb\n\n    c', 'c--c'],
    ['    a\n\n \tb', 'c-?'],
    ['    a\n2. b', 'c-'],
    // Not every renderer reads a definition or a footnote
    ['a\n\n[^1]: b\n      c', '----'],
    ['[^1]: ~~~\n      a', '-?'],
    ['[^1]: ```\n    a\n\n    b\n    ```\n\nc', '-?-??--'],
    ['[^1]: ~~~\n    a\n\nb', '-?--'],
    ['[^1]: - ~~~\n      a\n      ~~~\n\nb', '-??--'],
    ['[^1]: - ~~~\n    a', '--'],
    [': ~~~\n  a\n  ~~~\n\nb', '-??--'],
    [': a\n>     b', '--'],
    ['- : -     a', '-'],
    ['> a\n: b', '--'],
    // Attribute lists, HTML and the extensions of kramdown
    ['- {: .x}\n\n      a', '--?'],
    ['<div\n  class="a">\n\n    b\n\n</div>\n\n    c', '---?---c'],
    ['<div a="\n\n    b', '--?'],
    ['{::nomarkdown}\n\n    a\n\n{:/}\n\n    b', '--?---c'],
    // The code of Jekyll
    ['{% highlight a %}\nb\n\n    c\n{% endhighlight %}\n\n    d', '-???--?'],
    ['{% highlight a %}\nb', '--'],
    // Fences in a blockquote
    ['> ~~~\n> a\n> ~~~', '-cc'],
    ['> ~~~\n> a\nb', '-?-'],
    ['>\t\ta', '?'],
    ['> a\nb\n>     c', '---'],
    [`${'> '.repeat(200)}a`, '-'],
  ])('reads %j as %j', (markdown, result) => {
    expect(read(markdown)).toBe(result);
  });

  it('reads a blockquote on its own', () => {
    expect(read('> a\n>\n>     b\n> > c\n> >\n> >     d')).toBe('--c--?');
    expect(findIndentedCode(['>     a'])).toEqual([
      {
        isCode: true,
        isCertain: true,
        isNested: true,
        isPartial: false,
        isInDefinition: false,
        quoteLength: 2,
      },
    ]);
  });

  it('reads the lines that are supposed to be code as text if they’re not', () => {
    expect(read('- a\n\n    - b\n\n        c', [2])).toBe('----c');
    expect(read('- a\n\n    - b\n\n        c')).toBe('-----');
  });
});

describe('markIndentedCode', () => {
  it('leaves the lines with syntax', () => {
    /**
     * Check if a line has syntax.
     * @param {string} line Line.
     * @returns {boolean} Result.
     */
    const hasSyntax = (line) => line.includes('{');

    expect(markIndentedCode('a\n\n    {b}', { hasSyntax })).toBe('a\n\n    {b}');
    expect(markIndentedCode('a\n\nb')).toBe('a\n\nb');
    // Only a tag is marked then
    expect(markIndentedCode('a\n\n    {b} <c>', { hasSyntax })).toBe('a\n\n    {b} \uFDE8<c>');
  });

  it('marks the lines, with the blank lines between them', () => {
    expect(markIndentedCode('a\n\n\n    b\n\n\n\n    c')).toBe(
      'a\n\n\n\uFDE5    b\n\n\n\n\uFDE5\uFDE7\uFDE7    c',
    );
    expect(markIndentedCode('# a\n    b\n>     c')).toBe('# a\n\uFDE5\uFDE5    b\n> \uFDE5    c');
    expect(markIndentedCode('> >     a')).toBe('> >\uFDE5\uFDE5\uFDE5     a');
  });
});
