import { describe, expect, it } from 'vitest';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { joinEmptyItems } from './empty-items.js';

describe('joinEmptyItems', () => {
  it.each([
    ['1.\n   <p>x</p>\n2. b', '1. <p>x</p>\n2. b'],
    ['- \n    <!-- x\ny', '- <!-- x\ny'],
    ['- \n  foo\n- b', '- foo\n- b'],
    ['-\n  ```\n  a\n  ```', '- ```\n  a\n  ```'],
    // The code moves along
    ['- \n    ```\n    a\n      b\n   c\n\n    ```\n- d', '- ```\n  a\n    b\n  c\n\n  ```\n- d'],
    ['- a\n-\n  <p>x</p>', '- a\n- <p>x</p>'],
    // Text that would be a check box
    ['- \n  [ ] a', '- \\[ ] a'],
    ['- \n  [x]', '- \\[x]'],
    // Code in a list the editor has as text
    ['1)\n   ```\n   a\n   ```', '1) ```\n   a\n   ```'],
    ['- a\n\n  b\n- \n  c', '- a\n\n  b\n- c'],
    ['- a\n\n  -\n    <p>', '- a\n\n  - <p>'],
  ])('joins the content with the marker: %j', (value, expected) => {
    expect(joinEmptyItems(value)).toBe(expected);
  });

  it.each([
    '- a\n- b',
    // The editor keeps it as written
    '-\n  foo',
    // Not in the item
    '-\n\n  <p>',
    '-\n<p>',
    // Indented code, a list item or a thematic break
    '- \n      <p>',
    '- \n  - a',
    '- \n  ***',
    // The editor has it as text
    '1) \n   <p>',
    '1) \n   a\n   ```\n   b\n   ```',
    // It’s in the text above, or escaped
    '- a\n1) \n   ```\n   b\n   ```',
    '- a\n\n    1)\n       ```\n       b\n       ```',
    // A heading, and a paragraph
    'a\n-\n  <p>',
    'a\n1.\n   <p>',
    '- a\n  -\n    <p>',
    // Code and HTML
    '```\n-\n  <p>\n```',
    '    -\n      <p>',
    '<pre>\n\n-\n  <p>\n</pre>',
    '-',
  ])('leaves anything else alone: %j', (value) => {
    expect(joinEmptyItems(value)).toBe(value);
  });

  it('takes linear time', () => {
    expectLinearTime((length) => '- \n  <p>\n'.repeat(length), joinEmptyItems, 200);
  });
});
