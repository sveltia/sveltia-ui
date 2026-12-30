// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import { listActiveContent, listNewActiveContent } from './active-content.js';

describe('listActiveContent', () => {
  it.each([
    ['a <script>b</script>', '<script>'],
    ['<div>\n<img src=x onerror=a>\n</div>', '<img onerror="a">'],
    ['<img src=x\nonerror=a>', '<img onerror="a">'],
    ['<a href="javascript:a">b</a>', '<a href="javascript:a">'],
    ['<a href=" java&#10;script:a">b</a>', '<a href=" java script:a">'],
    ['<iframe src="/a"></iframe>', '<iframe src="/a">'],
    ['<iframe srcdoc="a"></iframe>', '<iframe srcdoc="a">'],
    ['<svg><a xlink:href="javascript:a">b</a></svg>', '<a xlink:href="javascript:a">'],
    // An escape isn’t read in an HTML block
    ['<div>\n\\<img src=x onerror=a>\n</div>', '<img onerror="a">'],
    ['- a\n\n      b\n\n    <img src=x onerror=a>', '<img onerror="a">'],
    ['[a](javascript:b)', '<a href="javascript:b">'],
    ['[a](java&#10;script:b)', '<a href="java script:b">'],
    ['<javascript:a>', '<a href="javascript:a">'],
    ['![a][b]\n\n[b]: data:c', '<img src="data:c">'],
    ['[A]\n\n[a]: javascript:b\n[a]: c', '<a href="javascript:b">'],
  ])('finds what could run a script: %j', (markdown, description) => {
    const found = listActiveContent(markdown);

    expect(found.some((item) => item.startsWith(`CommonMark: ${description}`))).toBe(true);
    expect(found.some((item) => item.startsWith(`GFM: ${description}`))).toBe(true);
  });

  it.each([
    'a <b>b</b> <br> [c](https://e.com) ![d](e.png)',
    'a ![b](data:image/png;base64,AAAA) <p title="javascript:c">',
    '\\<script>a\\</script> &#60;script>',
    '`<script>a</script>`',
    '    <script>a</script>',
    '```\n<script>a</script>\n```',
    '<!-- <script>a</script> -->',
    '[a\\](javascript:b)',
    // There’s no reference to it
    '[a]: javascript:b',
  ])('leaves out what couldn’t: %j', (markdown) => {
    expect(listActiveContent(markdown)).toEqual([]);
  });

  it('tells the flavors apart', () => {
    expect(listActiveContent('[^a]\n\n[^a]: javascript:b')).toEqual([
      'CommonMark: <a href="javascript:b">',
    ]);
    // There’s no reference to the footnote, which CommonMark doesn’t have
    expect(listActiveContent('[^1]: a <img src=x onerror=b>')).toEqual([
      'CommonMark: <img onerror="b">',
      'GFM: <img onerror="b">',
    ]);
  });

  it('finds the code in MDX', () => {
    expect(
      listActiveContent(
        'import A from "a"\n\nb {c +\n  d} <A e={() => f}>g</A> <b>h</b><br /> `{i}`',
        {
          format: 'mdx',
        },
      ),
    ).toEqual(['MDX: import A from "a"', 'MDX: {c + d}', 'MDX: <A e={() => f}>']);
    expect(listActiveContent('{a', { format: 'mdx' })).toEqual(['MDX: unreadable']);
  });
});

describe('listNewActiveContent', () => {
  it('leaves out what was already active, wherever it is', () => {
    const source = '<script>a</script>\n\n`<script>b</script>`';

    expect(listNewActiveContent(source, `b\n\n${source}`)).toEqual([]);
    expect(listNewActiveContent(source, source.replaceAll('`', ''))).toEqual([
      'CommonMark: <script>b',
      'GFM: <script>b',
    ]);
    expect(listNewActiveContent([source, '<script>b</script>'], '<script>b</script>')).toEqual([]);
  });
});
