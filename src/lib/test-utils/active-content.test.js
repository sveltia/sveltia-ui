import { describe, expect, it } from 'vitest';

import { findActiveContent } from './active-content.js';

describe('findActiveContent', () => {
  it.each([
    'a <script>b</script>',
    '<div>\n<img src=x onerror=a>\n</div>',
    '<a href="javascript:a">b</a>',
    // An escape isn’t read in an HTML block
    '<div>\n\\<script>a\n</div>',
    '- a\n\n      b\n\n    <script>c</script>',
    '[a](javascript:b)',
    '[a](java&#10;script:b)',
    '<javascript:a>',
    '![a][b]\n\n[b]: data:c',
    '[A]\n\n[a]: javascript:b',
  ])('finds what could run a script: %j', (markdown) => {
    expect(findActiveContent(markdown)).toEqual(['CommonMark', 'GFM']);
  });

  it.each([
    'a <b>b</b> <br> [c](https://e.com) ![d](e.png)',
    '\\<script>a\\</script> &#60;script>',
    '`<script>a</script>`',
    '    <script>a</script>',
    '```\n<script>a</script>\n```',
    '<!-- <script>a</script> -->',
    '[a\\](javascript:b)',
    '[a]: javascript:b',
  ])('leaves out what couldn’t: %j', (markdown) => {
    expect(findActiveContent(markdown)).toEqual([]);
  });

  it('tells the flavors apart', () => {
    expect(findActiveContent('[^a]\n\n[^a]: javascript:b')).toEqual(['CommonMark']);
  });
});
