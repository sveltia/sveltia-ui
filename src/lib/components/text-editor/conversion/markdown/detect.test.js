import { describe, expect, it } from 'vitest';
import { expectLinearTime } from '#lib/test-utils/complexity.js';
import { isClearlyInlineMarkdown, isClearlyMarkdown } from './detect.js';

describe('isClearlyMarkdown', () => {
  it.each([
    ['heading', '# Title'],
    ['heading followed by a blank line', '# Title\n\nText'],
    ['heading followed by a Windows line break', '# Title\r\n\r\nText'],
    ['subheading right before text', 'Intro\n## Title\nText'],
    ['link', 'See [this](https://example.com/).'],
    ['link with a title', '[this](/a "Title")'],
    ['link in angle brackets', '[this](<a b.html>)'],
    ['relative link', '[this](../a.md)'],
    ['anchor link', '[this](#a)'],
    ['link next to CJK text', 'これは[リンク](/a)です'],
    ['link with formatted text', '[a *b*](/c)'],
    ['link after an escaped one', '\\[a](/b) [c](/d)'],
    ['image', '![](a.png)'],
    ['linked image', '[![a](b.png)](https://example.com)'],
    ['bold text', 'Some **bold text** here'],
    ['bold text next to CJK text', 'これは**重要**です'],
    ['bulleted list', '- One\n- Two'],
    ['loose list', '* One\n\n* Two'],
    ['numbered list', 'Steps:\n\n1. One\n2. Two'],
    ['numbered list with parentheses', '1) One\n2) Two'],
    ['task list item', '- [ ] One'],
    ['table', '| A | B |\n| --- | :-: |\n| 1 | 2 |'],
    ['table without outer pipes', 'A | B\n--- | ---\n1 | 2'],
    ['code block', 'Run:\n\n```sh\nnpm i\n```'],
  ])('accepts a %s', (_label, text) => {
    expect(isClearlyMarkdown(text)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['prose', 'Hello, world! It’s 5 o’clock (or so) - isn’t it?\n\nYes; “it is”.'],
    ['a lone asterisk', 'Price* and 5 * 3 * 2'],
    ['a lone underscore', 'a _ b, _private'],
    ['single emphasis', '*One* and _two_'],
    ['snake case', 'snake_case_name and __init__'],
    ['a number in a sentence', 'It was no. 1. Then came 2. and 3.'],
    ['a single numbered line', '1. One'],
    ['dates', '24. April\n25. April'],
    ['numbers out of order', '1. One\n3. Three'],
    ['a single bulleted line', '- One\ntwo'],
    ['changed lines', '- old\n+ new'],
    ['a comment block', '/**\n * One\n * Two\n */'],
    ['a URL', 'https://example.com/a_b_c?d=*e*#f'],
    ['a URL in brackets', 'See [1] (https://example.com)'],
    ['a file path', '/usr/local/some_dir/file.txt'],
    ['path patterns', '**/a/** src/**/*.js **/*.{ts,js}'],
    ['powers and arguments', '2**3**4, f(*args, **options), a ** b ** c'],
    ['a hash tag', '#title and #1'],
    ['an empty heading', '#'],
    ['a comment in a script', '# Install\nnpm install\n# Build\nnpm run build'],
    ['code that looks like a link', 'handlers[name](event.target) and [x](y)'],
    ['an escaped link', '\\[a](https://example.com/)'],
    ['escaped bold text', '\\**a**'],
    ['syntax in inline code', 'Use `[a](/b)` or ``**c**``'],
    ['inline code', 'Run `npm install`'],
    ['HTML tags', '<h1>Hi</h1>\n\n<a href="https://example.com/">a</a>'],
    ['a quote', '> One\n> Two'],
    ['a rule', 'a\n\n---\n\nb'],
    ['pipes', 'a | b\nc | d'],
    ['a delimiter row alone', '--- | ---'],
    ['an open fence', '```\na'],
  ])('refuses %s', (_label, text) => {
    expect(isClearlyMarkdown(text)).toBe(false);
  });

  it.each(['[', '![', '**a', '[a](', '[a](b ', '[a](b "', '`', '\\', '|', '- ', ' ', '#'])(
    'takes linear time on repeated %j',
    (part) => {
      expectLinearTime(
        (size) => part.repeat(size),
        (text) => isClearlyMarkdown(text),
        2000,
      );
    },
  );
});

describe('isClearlyInlineMarkdown', () => {
  it.each(['**a**', '[a](/b)\n'])('accepts a line with inline syntax: %j', (text) => {
    expect(isClearlyInlineMarkdown(text)).toBe(true);
  });

  it.each(['a', '`**a**`', '## a', '- a\n- b', '**a**\n\n[b](/c)', '**a**\r\nb'])(
    'refuses other text: %j',
    (text) => {
      expect(isClearlyInlineMarkdown(text)).toBe(false);
    },
  );
});
