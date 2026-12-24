import { describe, expect, it } from 'vitest';
import {
  ABBREVIATION_DEFINITION_REGEX,
  endsParagraph,
  findHtmlBlockLines,
  hasAbbreviationDefinition,
  interruptsParagraph,
  isParagraphLine,
} from './block-structure.js';

describe('isParagraphLine', () => {
  it('should only match paragraph text', () => {
    expect(isParagraphLine('a')).toBe(true);
    ['', '  ', '- a', '# a', '> a', '| a |', '    a', '***', '==='].forEach((line) => {
      expect(isParagraphLine(line)).toBe(false);
    });
  });
});

describe('endsParagraph', () => {
  it('should match a blank line or a block on its own', () => {
    ['', ' \t', '# a', '***', '- - -'].forEach((line) => {
      expect(endsParagraph(line)).toBe(true);
    });
    ['a', '- a', '> a', '| a |'].forEach((line) => {
      expect(endsParagraph(line)).toBe(false);
    });
  });
});

describe('interruptsParagraph', () => {
  it('should match a blank line or the start of another block, but not an indented line', () => {
    ['', '- a', '1. a', '# a', '> a', '| a |', '```', '<div>', '***', '==='].forEach((line) => {
      expect(interruptsParagraph(line)).toBe(true);
    });
    ['a', '    a', '\ta', '<span>'].forEach((line) => {
      expect(interruptsParagraph(line)).toBe(false);
    });
  });
});

describe('findHtmlBlockLines', () => {
  it('should find an HTML block that ends with a blank line', () => {
    expect(findHtmlBlockLines(['<div>', '`a', '', 'b'])).toEqual([true, true, false, false]);
  });

  it('should find an HTML block that ends with its end condition, across blank lines', () => {
    expect(findHtmlBlockLines(['<pre>', '', 'a', '</pre>', 'b'])).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(findHtmlBlockLines(['<!-- a', '', '-->', 'b'])).toEqual([true, true, true, false]);
  });

  it('should only start an HTML block with a standalone tag outside a paragraph', () => {
    expect(findHtmlBlockLines(['a', '<span>', 'b'])).toEqual([false, false, false]);
    expect(findHtmlBlockLines(['<span>', 'b'])).toEqual([true, true]);
    expect(findHtmlBlockLines(['# a', '<span>'])).toEqual([false, true]);
  });
});

describe('ABBREVIATION_DEFINITION_REGEX', () => {
  it('matches an abbreviation definition only', () => {
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[HTML]: Hyper Text')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('   *[A_\\]B]:')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('* [MY]: x')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('\\*[MY]: x')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[MY]*')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[a](b)*')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('a *[MY]: x')).toBe(false);
  });

  it('doesn’t match italic text', () => {
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[Note]:* text')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[Note]: some text*')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[Note]:* See **this**')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[Note]: a \\* b* c')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[注]: あ*い')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[Note]: **a** b*')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[Note]: a **b***')).toBe(false);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[A]: x (*b*) c')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[A]: x **b**')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[A]: a *b* c')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[A]: a \\* b')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[A]: a\\* b')).toBe(true);
    expect(ABBREVIATION_DEFINITION_REGEX.test('*[A]: a * b')).toBe(true);
  });

  it('takes linear time on a long label', () => {
    const start = performance.now();

    ABBREVIATION_DEFINITION_REGEX.test(`*[${'\\a'.repeat(100_000)}`);
    ABBREVIATION_DEFINITION_REGEX.test(`*[A]: ${'a*'.repeat(100_000)}`);
    ABBREVIATION_DEFINITION_REGEX.test(`*[A]: ${' *'.repeat(100_000)}`);
    ABBREVIATION_DEFINITION_REGEX.test(`*[A]: ${'*'.repeat(100_000)}`);
    ABBREVIATION_DEFINITION_REGEX.test(`*[A]: ${'**a'.repeat(100_000)}`);
    ABBREVIATION_DEFINITION_REGEX.test(`*[A]: ${'\\*'.repeat(100_000)}`);

    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('hasAbbreviationDefinition', () => {
  /**
   * Check the whole of the given value.
   * @param {string} value Markdown.
   * @returns {boolean} Result.
   */
  const check = (value) => hasAbbreviationDefinition(value, 0, value.length);

  it('finds a definition on any line', () => {
    expect(check('*[A]: b')).toBe(true);
    expect(check('a _b\n*[A]: c_')).toBe(true);
    expect(check('*[A]: _x\n*[B]: y_')).toBe(true);
    expect(check('*[A]: a **b\nc** d')).toBe(true);
    expect(check('a\nb')).toBe(false);
  });

  it('leaves out italic text closed on a later line', () => {
    expect(check('*[Note]: a _b\nc_ d*')).toBe(false);
    expect(check('*[Note]: a **b\\\nc** d*')).toBe(false);
    // The range ends before the closing marker
    expect(hasAbbreviationDefinition('*[Note]: a _b\nc_ d*', 0, 16)).toBe(false);
    expect(hasAbbreviationDefinition('*[Note]: a _b_ c* d', 0, 14)).toBe(false);
  });

  it('doesn’t look for the closing marker in another block', () => {
    expect(check('*[A]: b\n\nc*')).toBe(true);
    expect(check('*[A]: b\n# c*')).toBe(true);
  });

  it('takes linear time', () => {
    const start = performance.now();

    check('*[A]: b\n'.repeat(20_000));
    check(`*[A]: ${'b\n'.repeat(50_000)}`);

    expect(performance.now() - start).toBeLessThan(1000);
  });
});
