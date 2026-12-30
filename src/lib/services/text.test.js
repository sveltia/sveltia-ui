// cspell:ignore virama Ἀθήνα αθηνα Ёлка елка مُحَمَّد محمد שָׁלוֹם שלום
import { describe, expect, it } from 'vitest';
import { fold, getItemLabel, getSearchTerms, matchesSearchTerms, normalize } from './text.js';

describe('fold', () => {
  it('should strip diacritics and convert to lower case, keeping whitespace', () => {
    expect(fold(' Été ')).toBe(' ete ');
  });
});

describe('getSearchTerms', () => {
  it('should split and normalize the terms', () => {
    expect(getSearchTerms('  Café  LATTE ')).toEqual(['cafe', 'latte']);
  });

  it('should give no terms for blank search terms', () => {
    expect(getSearchTerms('')).toEqual([]);
    expect(getSearchTerms('   ')).toEqual([]);
  });
});

describe('matchesSearchTerms', () => {
  it('should match a value containing every term, in any order', () => {
    expect(matchesSearchTerms('cafe latte', ['latte', 'caf'])).toBe(true);
    expect(matchesSearchTerms('cafe latte', ['latte', 'tea'])).toBe(false);
  });

  it('should match any value with no terms', () => {
    expect(matchesSearchTerms('anything', [])).toBe(true);
  });
});

describe('normalize', () => {
  it('should trim whitespace', () => {
    expect(normalize('  hello  ')).toBe('hello');
  });

  it('should return empty string for blank input', () => {
    expect(normalize('   ')).toBe('');
    expect(normalize('')).toBe('');
  });

  it('should convert to lower case', () => {
    expect(normalize('HELLO')).toBe('hello');
    expect(normalize('Hello World')).toBe('hello world');
  });

  it('should strip diacritics', () => {
    expect(normalize('café')).toBe('cafe');
    expect(normalize('naïve')).toBe('naive');
    expect(normalize('résumé')).toBe('resume'); // cspell:disable-line
  });

  it('should handle strings without diacritics unchanged (apart from case)', () => {
    expect(normalize('hello world')).toBe('hello world');
  });
});

describe('getItemLabel', () => {
  /**
   * Create an element.
   * @param {string} html Inner HTML.
   * @returns {HTMLElement} Element.
   */
  const create = (html) => {
    const element = document.createElement('div');

    element.innerHTML = html;

    return element;
  };

  it('should prefer the `data-label` attribute', () => {
    const element = create('<span class="label">Shown</span>');

    element.dataset.label = 'Data';
    expect(getItemLabel(element)).toBe('Data');
  });

  it('should fall back to the `.label` element', () => {
    expect(
      getItemLabel(create('<span class="icon">home</span><span class="label">Home</span>')),
    ).toBe('Home');
  });

  it('should fall back to the whole text unless told not to', () => {
    const element = create('<span>Whole</span> text');

    expect(getItemLabel(element)).toBe('Whole text');
    expect(getItemLabel(element, { textFallback: false })).toBe('');
  });
});

describe('normalize in other scripts', () => {
  it.each([
    ['パン', 'ハン'],
    ['がき', 'かき'],
    ['ビール', 'ビル'],
    ['ﾊﾟﾝ', 'ﾊﾝ'],
    // Devanagari with and without a virama, and Thai with and without a tone mark
    ['क्', 'क'],
    ['ไม้', 'ไม'],
  ])('should keep %s apart from %s', (marked, plain) => {
    expect(normalize(marked)).not.toBe(normalize(plain));
  });

  it('should not find a kana in its voiced form', () => {
    expect(matchesSearchTerms(normalize('パン'), getSearchTerms('ハ'))).toBe(false);
  });

  it('should match composed and decomposed input', () => {
    ['パン', 'ヴ', 'é', 'क़', '한'].forEach((value) => {
      expect(normalize(value.normalize('NFD'))).toBe(normalize(value.normalize('NFC')));
    });
  });

  it.each([
    ['Ἀθήνα', 'αθηνα'],
    ['Ёлка', 'елка'],
    // Arabic and Hebrew vowel marks
    ['مُحَمَّد', 'محمد'],
    ['שָׁלוֹם', 'שלום'],
  ])('should still strip the marks of %s', (value, expected) => {
    expect(normalize(value)).toBe(expected);
  });

  it('should match a Hangul syllable being typed', () => {
    expect(matchesSearchTerms(normalize('한글'), getSearchTerms('하'))).toBe(true);
  });
});
