import { describe, expect, it } from 'vitest';

import { createElementReader } from './element-reader.js';

describe('createElementReader', () => {
  it.each([
    [['<div>'], true],
    [['<div>', 'a</div>'], false],
    [['<div>', '<p>', '</div>'], false],
    [['a <div>'], false],
    [['<br>', '<IMG src="a>b">', '<keygen>'], false],
    [['<div/>'], false],
    [['<div title="/">'], true],
    [['<div', 'class="a"'], true],
    [['<div', 'class="a">', '</div>'], false],
    [['<!-- <div> -->'], false],
    [['{::comment}', 'a'], true],
    [['{::nomarkdown}', '<b>', '{:/}'], false],
  ])('tells if anything is open after %j', (lines, result) => {
    const reader = createElementReader();

    lines.forEach(reader.read);

    expect(reader.isOpen()).toBe(result);
  });
});
