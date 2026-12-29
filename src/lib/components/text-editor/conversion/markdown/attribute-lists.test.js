import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import {
  ATTRIBUTE_LIST_REGEX,
  findActiveAttributeLists,
  hasAddedAttributeList,
} from './attribute-lists.js';

describe('findActiveAttributeLists', () => {
  it.each([
    ['a{: onclick="b()"}', [1]],
    ['{: .a}\n{: .a\nonclick="b()"}', [7]],
    ["{: .a }{:b: ONCLICK='c'}", [7]],
    ['{: href="javascript:a"}', [0]],
    ['{: src="data:a"} {: action="java&Tab;script:a"}', [0, 17]],
    ['{: srcdoc="a"}', [0]],
    ['{::nomarkdown}a{:/}', [0]],
    ['{::options a="b" /}', [0]],
    ['{: a="\\}" onclick="b"}', [0]],
  ])('finds %j', (text, expected) => {
    expect(findActiveAttributeLists(text)).toEqual(expected);
  });

  it.each([
    '',
    'a',
    '{: .a #b c="d"}',
    '{: href="https://a.b/?c&d" target="_blank"}',
    '{: href="/a:b"}',
    '{: onclick="a"',
    '{: .a} onclick="b"}',
    '{::comment}a{:/}',
    '{ onclick="a"}',
  ])('leaves %j', (text) => {
    expect(findActiveAttributeLists(text)).toEqual([]);
  });

  it('takes linear time', () => {
    ['{:', '{: onclick="', '}', '{: a}', 'onclick="'].forEach((text) => {
      expectLinearTime(
        (count) => `${text.repeat(count)}{:${text.repeat(count)}`,
        findActiveAttributeLists,
        2000,
      );
    });
  });
});

describe('hasAddedAttributeList', () => {
  it('checks if a list that can run a script was added', () => {
    expect(hasAddedAttributeList('[a]{: onclick="b"}', '[a]')).toBe(true);
    expect(hasAddedAttributeList('[a]{: .b}', '[a]')).toBe(false);
    expect(hasAddedAttributeList('[c]{: onclick="b"}', '[a]{: onclick="b"}')).toBe(false);
  });
});

describe('ATTRIBUTE_LIST_REGEX', () => {
  it('matches any list that isn’t escaped', () => {
    expect(ATTRIBUTE_LIST_REGEX.exec('a{: .b}{: .c} e')?.[0]).toBe('{: .b}');
    expect(ATTRIBUTE_LIST_REGEX.exec('{::nomarkdown}a')?.[0]).toBe('{::nomarkdown}');
    expect(ATTRIBUTE_LIST_REGEX.exec('\\{: .a}')).toBeNull();
    expect(ATTRIBUTE_LIST_REGEX.exec('{: .a')).toBeNull();
  });
});
