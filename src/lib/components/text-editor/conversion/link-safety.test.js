import { describe, expect, it } from 'vitest';

import { hasUnsafeLink, isSafeDestination, isSafeLinkURL } from './link-safety.js';

// eslint-disable-next-line no-script-url -- Testing that it’s rejected
const SCRIPT_URL = 'javascript:alert(1)';

describe('isSafeLinkURL', () => {
  it.each([
    'https://example.com',
    'http://example.com',
    'mailto:a@example.com',
    'tel:123',
    '/about',
    '#top',
    'page.html',
    '?q=1',
    '/search?a=1&b=2',
    '#a&b',
  ])('should allow %s', (url) => {
    expect(isSafeLinkURL(url)).toBe(true);
  });

  it.each([
    SCRIPT_URL,
    ' JavaScript:alert(1)',
    'java\tscript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,x',
    'vbscript:x',
    '&#106;avascript:alert(1)',
    'javascript&colon;alert(1)',
    'javascript\\:alert(1)',
  ])('should reject %j', (url) => {
    expect(isSafeLinkURL(url)).toBe(false);
  });
});

describe('isSafeDestination', () => {
  it.each(['https://example.com', '/a\\_b', '/a&amp;b', '/x&colon;y', '#a:b'])(
    'should allow %s',
    (destination) => {
      expect(isSafeDestination(destination)).toBe(true);
    },
  );

  it.each([
    SCRIPT_URL,
    'javascript\\:alert(1)',
    '&#106;avascript:alert(1)',
    '&#x6A;avascript:alert(1)',
    'javascript&colon;alert(1)',
    'java\tscript:alert(1)',
  ])('should reject %j', (destination) => {
    expect(isSafeDestination(destination)).toBe(false);
  });
});

describe('hasUnsafeLink', () => {
  it.each([
    SCRIPT_URL,
    '[a](/b)',
    '[a]({% link b.md %} "c: d")',
    '[![a](b.png "c: d")]({% link e.md %})',
    '[a]({{ b }}/c:d)',
    '<https://a.b> <a@b.c> <ftp://a.b>',
  ])('should accept %s', (markdown) => {
    expect(hasUnsafeLink(markdown)).toBe(false);
  });

  it.each([
    `[a](${SCRIPT_URL})`,
    `[a]( <${SCRIPT_URL}>)`,
    `[[a](${SCRIPT_URL})]({% link b.md %})`,
    `[a](b [c](${SCRIPT_URL})`,
    '[a]({% b %}javascript:c)',
    '[a]({% [b](javascript:c) %})',
    '[a]({{ <javascript:b> }})',
    '[a](java{% b ")" %}script:c)',
    '[a](javascript&colon;b)',
    '[a](&#0000000106;avascript:b)',
    '[a](&#x000000006A;avascript:b)',
    '[a](javascript&#0000000058;b)',
    `<${SCRIPT_URL}>`,
    '<JavaScript:a>',
    `<{{ a }}${SCRIPT_URL}>`,
    `<{{ "}" }}${SCRIPT_URL}>`,
    `[a]({{ "}" | remove: "}" }}${SCRIPT_URL})`,
    `[a]({{"{"|remove:"{"}}${SCRIPT_URL})`,
  ])('should find the link in %s', (markdown) => {
    expect(hasUnsafeLink(markdown)).toBe(true);
  });

  it.each(['](', '[a](b', ']( ', '](<', '{% ', '<', '<}', '}', '<javascript:'])(
    'takes linear time on repeated %j',
    (piece) => {
      const start = performance.now();

      hasUnsafeLink(piece.repeat(50_000));

      expect(performance.now() - start).toBeLessThan(2000);
    },
  );
});
