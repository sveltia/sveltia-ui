import { describe, expect, it } from 'vitest';

import { ANY_MARK_REGEX, createMarkKey, writeMark } from './export-marks.js';

describe('writeMark', () => {
  it.each(/** @type {const} */ (['\uFDD0', '\uFDD1']))(
    'writes a mark that can be told from any other',
    (delimiter) => {
      const [key, otherKey] = [createMarkKey(delimiter), createMarkKey(delimiter)];
      const regex = new RegExp(writeMark(key, '-(\\d+)'), 'g');
      const markdown = `a${writeMark(key, '-1')}b${writeMark(otherKey, '-2')}c${writeMark(key)}d`;

      expect(key).not.toBe(otherKey);
      expect([...markdown.matchAll(regex)].map(([, content]) => content)).toEqual(['1']);
      expect(markdown.replace(ANY_MARK_REGEX, '')).toBe('abcd');
    },
  );
});
