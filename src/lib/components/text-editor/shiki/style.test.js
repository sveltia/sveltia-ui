import { describe, expect, it } from 'vitest';
import { sanitizeHighlightStyle } from './style.js';

describe('sanitizeHighlightStyle', () => {
  it.each([
    'color:#D73A49',
    'color:#fff;background-color:#ffffff80',
    'color:inherit;font-style:italic;font-weight:bold',
    'text-decoration:underline line-through',
  ])('keeps a style of the highlighter as it is: %s', (style) => {
    expect(sanitizeHighlightStyle(style)).toBe(style);
  });

  it.each([
    ['position:fixed;inset:0;z-index:99999', ''],
    ['background:url(https://example.com/a)', ''],
    ['background-color:url(https://example.com/a)', ''],
    ['color:#000;position:fixed;background-image:url(//example.com)', 'color:#000'],
    ['color:red !important', ''],
    ['color:var(--x)', ''],
    ['--listitem-marker-content:url(a)', ''],
    ['font-weight:900;font-size:100px', ''],
    ['content:";color:#000;"', 'color:#000'],
    ['color', ''],
    [':#000', ''],
  ])('removes anything else from %s', (style, expected) => {
    expect(sanitizeHighlightStyle(style)).toBe(expected);
    expect(sanitizeHighlightStyle(expected)).toBe(expected);
  });
});
