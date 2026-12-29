import { describe, expect, it } from 'vitest';

import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { readHtml } from './html-state.js';

describe('readHtml', () => {
  it.each([
    ['', undefined],
    ['a < b > c', undefined],
    ['<b title="a > b">c</b>', undefined],
    ['<b title = c>', undefined],
    ['<b a"b=c>', undefined],
    ['<b title=>', undefined],
    ['<!-- a > b -->', undefined],
    ['<!-->', undefined],
    ['<script>a<b "</script>', undefined],
    ['<', { tagName: '', part: 'name' }],
    ['<b', { tagName: 'b', part: 'name' }],
    ['</B ', { tagName: '/b', part: 'name' }],
    ['<b title', { tagName: 'b', part: 'name' }],
    ['<b title= ', { tagName: 'b', part: 'equal' }],
    ['<b title=a"', { tagName: 'b', part: 'value' }],
    ['<b title=a c', { tagName: 'b', part: 'name' }],
    ['<b title="a > b', { tagName: 'b', end: '"' }],
    ['<b title=\'a > " b', { tagName: 'b', end: "'" }],
    ['<!-- a >', { end: '-->' }],
    ['<![CDATA[ a >', { end: ']]>' }],
    ['<?php a >', { end: '?>' }],
    ['<!DOCTYPE', { end: '>' }],
    ['<SCRIPT type="a">b<c', { end: '</script' }],
    ['<script-a>b', undefined],
  ])('tells what a text ends within: %j', (text, state) => {
    expect(readHtml(text, undefined, ['script'])).toEqual(state);
  });

  it.each([
    ['<b', ' title="a', ' > b"', '>'],
    ['<b title', '=', '"a', '>"', '>'],
    ['<b title=', 'a', 'b', '>'],
    ['<!--', ' a > ', '<script>', '-->'],
    ['<script', '>', 'a<b', ' "', '</script', ' >'],
  ])('goes on from the text before: %j', (...texts) => {
    /** @type {import('./html-state.js').HtmlState | undefined} */
    let state;

    texts.forEach((text, index) => {
      state = readHtml(text, state, ['script']);
      expect(!state).toBe(index === texts.length - 1);
    });
  });

  it('takes linear time', () => {
    ['<', '<b ', '<b a="', '<!--', '<script>', '</script', 'a=b '].forEach((text) => {
      expectLinearTime(
        (count) => text.repeat(count),
        (input) => readHtml(input, undefined, ['script']),
        2000,
      );
    });
  });
});
