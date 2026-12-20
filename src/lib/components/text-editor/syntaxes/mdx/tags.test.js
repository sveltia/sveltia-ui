import { describe, expect, it } from 'vitest';

import { readAttributes, readSource, writeAttribute } from './attributes.js';
import { mdxSyntax } from './index.js';

const { tags } = mdxSyntax;

if (!tags) {
  throw new Error('MDX has tags');
}

describe('readSource()', () => {
  it('gets the syntax at the start of the text', () => {
    expect(readSource('<A b={">"} /> c')).toBe('<A b={">"} />');
    expect(readSource('{a} b')).toBe('{a}');
    expect(readSource('a {b}')).toBeUndefined();
    expect(readSource('')).toBeUndefined();
  });
});

describe('readAttributes()', () => {
  it('reads literal values', () => {
    expect(readAttributes('<A.B c="d &amp; e" f={[1]} g h-i=\'j\'>', 'A.B')).toEqual({
      c: 'd & e',
      f: [1],
      g: true,
      'h-i': 'j',
    });
    expect(readAttributes('<A/>', 'A')).toEqual({});
  });

  it.each(['<A {...b} />', '<A b={c} />', '<A b b />', '<A b="&copy;" />', '<A /* b */ />'])(
    'rejects %s',
    (tag) => {
      expect(readAttributes(tag, 'A')).toBeUndefined();
    },
  );
});

describe('writeAttribute()', () => {
  it('writes a value', () => {
    expect(writeAttribute('a', 'b "c" &amp; d')).toBe(' a="b &quot;c&quot; &amp;amp; d"');
    expect(writeAttribute('a', 'b\nc')).toBe(' a={"b\\nc"}');
    expect(writeAttribute('a', 0)).toBe(' a={0}');
    expect(writeAttribute('a', true)).toBe(' a');
    expect(writeAttribute('a', false)).toBe(' a={false}');
    expect(writeAttribute('a', null)).toBe(' a={null}');
    expect(writeAttribute('a', { b: [1] })).toBe(' a={{ b: [1] }}');
  });
});

describe('the tags of MDX', () => {
  it.each([
    ['<Card />', { name: 'Card', kind: 'self-closing', attributes: {} }],
    [
      '<Card title="a" size={5} open shown={false} tags={["a", 1]} link={{ href: "/a" }} />',
      {
        name: 'Card',
        kind: 'self-closing',
        attributes: {
          title: 'a',
          size: 5,
          open: true,
          shown: false,
          tags: ['a', 1],
          link: { href: '/a' },
        },
      },
    ],
    [
      '<Badge color="red">a {b}</Badge>',
      { name: 'Badge', kind: 'open', attributes: { color: 'red' }, content: 'a {b}' },
    ],
    [
      '<Card>\n\na\n\n- c\n\n</Card>',
      { name: 'Card', kind: 'open', attributes: {}, content: '\n\na\n\n- c\n\n' },
    ],
    ['<A.B c={null} />', { name: 'A.B', kind: 'self-closing', attributes: { c: null } }],
  ])('reads %s', (source, tag) => {
    expect(tags?.read(source)).toEqual(tag);
  });

  it.each([
    '',
    'a',
    '{a}',
    '<A {...b} />',
    '<A b={c} />',
    '<A b="&copy;" />',
    '<A b b />',
    '<A>',
    '<A>a',
    'import a from "a"',
  ])('does not read %j', (source) => {
    expect(tags?.read(source)).toBeUndefined();
  });

  it.each([
    [{ name: 'Card', attributes: {} }, '<Card />'],
    [
      { name: 'Card', attributes: { title: 'a', size: 5, open: true, skip: undefined } },
      '<Card title="a" size={5} open />',
    ],
    [{ name: 'Card', attributes: { title: 'a' }, children: '' }, '<Card title="a" />'],
    [
      { name: 'Badge', attributes: { color: 'red' }, children: 'a', inline: true },
      '<Badge color="red">a</Badge>',
    ],
    [{ name: 'Card', attributes: {}, children: 'a\n\n- c' }, '<Card>\n\na\n\n- c\n\n</Card>'],
  ])('writes %j', (parts, source) => {
    expect(tags?.write(parts)).toBe(source);
  });

  it('escapes and restores the content', () => {
    expect(tags?.escapeContent?.('{a} <b>', { inline: true })).toBe('\\{a\\} \\<b>');
    expect(tags?.unescapeContent?.('\\{a\\} \\<b>')).toBe('{a} <b>');
  });
});

describe('a JSX element with something else after it', () => {
  it.each(['<A>x</A> y', '<A>x</B>', '<A>x</A><B />', '<A>x</'])('isn’t read: %s', (source) => {
    expect(tags.read(source)).toBeUndefined();
  });
});
