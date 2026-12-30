import { describe, expect, it } from 'vitest';
import { parseCodeBlock, toCodeBlock, toFenceLanguage } from './code-editor.js';

describe('toCodeBlock', () => {
  it('should wrap code in a fence with the language', () => {
    expect(toCodeBlock('js', 'const a = 1;')).toBe('```js\nconst a = 1;\n```');
  });

  it('should keep multi-line code as is', () => {
    expect(toCodeBlock('css', 'a {\n  color: red;\n}')).toBe('```css\na {\n  color: red;\n}\n```');
  });

  it('should produce an empty block without code', () => {
    expect(toCodeBlock('plain', '')).toBe('```plain\n```');
  });

  it('should use a fence longer than any backtick run in the code', () => {
    expect(toCodeBlock('md', '```js\na\n```')).toBe('````md\n```js\na\n```\n````');
    expect(toCodeBlock('md', 'a `b` ````')).toBe('`````md\na `b` ````\n`````');
  });
});

describe('toFenceLanguage', () => {
  it('should reduce a language to what can follow a fence', () => {
    expect(toFenceLanguage('shell session')).toBe('shell');
    expect(toFenceLanguage(' c`sh\targ\nx ')).toBe('csh');
    expect(toFenceLanguage('```')).toBe('');
    expect(toFenceLanguage(undefined)).toBe('');
  });

  it.each(['shell session', 'a`b', 'a\tb', 'a\nb', '', ' ', '`', undefined])(
    'should not break the block with %j',
    (lang) => {
      const block = toCodeBlock(/** @type {any} */ (lang), 'const a = 1;');

      expect(parseCodeBlock(block).code).toBe('const a = 1;');
    },
  );
});

describe('parseCodeBlock', () => {
  it('should extract the language and the code', () => {
    expect(parseCodeBlock('```js\nconst a = 1;\n```')).toEqual({
      lang: 'js',
      code: 'const a = 1;',
    });
  });

  it('should keep line breaks within the code', () => {
    expect(parseCodeBlock('```css\na {\n  color: red;\n}\n```')).toEqual({
      lang: 'css',
      code: 'a {\n  color: red;\n}',
    });
  });

  it('should handle an empty block', () => {
    expect(parseCodeBlock('```html\n```')).toEqual({ lang: 'html', code: '' });
  });

  it('should default to plain text without a language', () => {
    expect(parseCodeBlock('```\nhello\n```')).toEqual({ lang: 'plain', code: 'hello' });
  });

  it('should return the defaults for something that is not a code block', () => {
    expect(parseCodeBlock('hello')).toEqual({ lang: 'plain', code: '' });
    expect(parseCodeBlock('')).toEqual({ lang: 'plain', code: '' });
  });

  it('should accept a language identifier with non-word characters', () => {
    expect(parseCodeBlock('```objective-c\nint a;\n```')).toEqual({
      lang: 'objective-c',
      code: 'int a;',
    });
    expect(parseCodeBlock(toCodeBlock('diff-js', '+a'))).toEqual({ lang: 'diff-js', code: '+a' });
    expect(parseCodeBlock(toCodeBlock('c++', 'int a;'))).toEqual({ lang: 'c++', code: 'int a;' });
  });

  it('should accept a fence longer than three backticks', () => {
    expect(parseCodeBlock('````md\n```js\na\n```\n````')).toEqual({
      lang: 'md',
      code: '```js\na\n```',
    });
    expect(parseCodeBlock('````md\n```\n````')).toEqual({ lang: 'md', code: '```' });
    expect(parseCodeBlock('````md\n````')).toEqual({ lang: 'md', code: '' });
  });

  it('should round-trip with toCodeBlock', () => {
    const code = 'line 1\n\nline 3';

    expect(parseCodeBlock(toCodeBlock('md', code))).toEqual({ lang: 'md', code });
    expect(parseCodeBlock(toCodeBlock('md', ''))).toEqual({ lang: 'md', code: '' });

    const fenced = '# Title\n\n```js\nconst a = 1;\n```\n\n```';

    expect(parseCodeBlock(toCodeBlock('markdown', fenced))).toEqual({
      lang: 'markdown',
      code: fenced,
    });
  });
});
