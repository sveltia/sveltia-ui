import { describe, expect, it } from 'vitest';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { TEXT_ESCAPE_PLACEHOLDER as MARK } from '../placeholder-chars.js';
import { markEscapedReferences } from './escaped-references.js';

const DEFINITION = '\n\n[a b]: /c';

describe('markEscapedReferences', () => {
  it.each([
    ['\\[a b]', `${MARK}\\[a b]`],
    ['[a b\\]', `[a b${MARK}\\]`],
    ['\\[a b\\]', `${MARK}\\[a b\\]`],
    ['&#91;A  b]', `${MARK}\\[A  b]`],
    ['[a b&#x5D;', `[a b${MARK}\\]`],
    ['[x][a b\\]', `[x][a b${MARK}\\]`],
    ['\\\\\\[a b]', `\\\\${MARK}\\[a b]`],
  ])('marks the backslash of %s', (text, expected) => {
    expect(markEscapedReferences(`${text}${DEFINITION}`)).toBe(`${expected}${DEFINITION}`);
  });

  it.each([
    '[a b]',
    '\\\\[a b]',
    '\\[d]',
    '\\[^a b]',
    '`\\[a b]`',
    '```\n\\[a b]\n```',
    '<p>\n\\[a b]\n</p>',
  ])('leaves %j alone', (text) => {
    expect(markEscapedReferences(`${text}${DEFINITION}`)).toBe(`${text}${DEFINITION}`);
  });

  it('needs a definition', () => {
    expect(markEscapedReferences('\\[a]')).toBe('\\[a]');
  });

  it.each(['&#91;x y\n\n', '&#91;x ', 'x&#93; '])('takes linear time: %j', (text) => {
    expectLinearTime((size) => `${text.repeat(size)}${DEFINITION}`, markEscapedReferences, 1000);
  });
});
