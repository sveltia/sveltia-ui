/* eslint-disable import/first */

import { describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({
  /**
   * Get the shared mock of the given module.
   * @param {string} id Module ID.
   * @returns {Promise<any>} Mocked module exports.
   */
  getMock: async (id) => (await import('#lib/test-utils/editor-mocks.js')).editorMocks[id],
}));

vi.mock('@sveltia/utils/misc', () => getMock('@sveltia/utils/misc'));
vi.mock('@sveltia/utils/events', () => getMock('@sveltia/utils/events'));
vi.mock('@sveltia/utils/string', () => getMock('@sveltia/utils/string'));
vi.mock('@lexical/code-core', () => getMock('@lexical/code-core'));
vi.mock('../shiki/highlighter.js', () => getMock('./shiki/highlighter.js'));
vi.mock('../shiki/engine.js', () => getMock('./shiki/engine.js'));
vi.mock('../shiki/theme.js', () => getMock('./shiki/theme.js'));
vi.mock('@lexical/dragon', () => getMock('@lexical/dragon'));
vi.mock('@lexical/extension', () => getMock('@lexical/extension'));
vi.mock('@lexical/html', () => getMock('@lexical/html'));
vi.mock('../editing/alignment.js', () => getMock('./editing/alignment.js'));
vi.mock('../editing/table.js', () => getMock('./editing/table.js'));
vi.mock('./html/index.js', () => getMock('./conversion/html/index.js'));
vi.mock('@lexical/history', () => getMock('@lexical/history'));
vi.mock('@lexical/link', () => getMock('@lexical/link'));
vi.mock('@lexical/list', () => getMock('@lexical/list'));
vi.mock('@lexical/markdown', () => getMock('@lexical/markdown'));
vi.mock('@lexical/rich-text', () => getMock('@lexical/rich-text'));
vi.mock('@lexical/table', () => getMock('@lexical/table'));
vi.mock('@lexical/utils', () => getMock('@lexical/utils'));
vi.mock('lexical', () => getMock('lexical'));

import { removePlaceholdersFromMatch } from './editor-components.js';

describe('removePlaceholdersFromMatch', () => {
  it('matches a text match component after the placeholder of an HTML block line', () => {
    const replace = vi.fn();

    const transformer = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({
          type: 'text-match',
          importRegExp: /^<aside>(?<text>.*)<\/aside>$/,
          regExp: /(?!)/,
          replace,
        }),
      )
    );

    const match = '\uFDD7<aside>“_a_”</aside>'.match(transformer.importRegExp);

    expect(match?.index).toBe(1);
    expect(match?.[0]).toBe('<aside>“_a_”</aside>');
    expect('<i>'.match(transformer.importRegExp)).toBeNull();
    // Lexical calls `exec()` for a pattern that only looks ahead
    expect(transformer.importRegExp.exec('\uFDD7<aside>a</aside>')?.index).toBe(1);
    expect(transformer.importRegExp.exec('<i>')).toBeNull();
    expect(transformer.importRegExp.source).toBe('^<aside>(?<text>.*)<\\/aside>$');

    transformer.replace('node', match);
    expect(replace).toHaveBeenCalledWith('node', expect.anything());

    const [[, cleaned]] = replace.mock.calls;

    expect([...cleaned]).toEqual(['<aside>“_a_”</aside>', '“_a_”']);
    expect(cleaned.groups).toEqual({ text: '“_a_”' });
    expect(cleaned.index).toBe(1);

    transformer.replace('node', Object.assign(['a', undefined], { index: 0 }));
    expect([...replace.mock.calls[1][1]]).toEqual(['a', undefined]);
  });

  it('keeps the matching of a component pattern that replaces its own', () => {
    // Like an inline component of Sveltia CMS with a trigger, which only matches `\w+` after `@`
    const importRegExp = Object.assign(/@?\w+/, {
      /**
       * Find the first word after `@`.
       * @param {string} text Text.
       * @returns {RegExpMatchArray | null} Match.
       */
      [Symbol.match]: (text) => /@\w+/.exec(text),
    });

    const transformer = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({ type: 'text-match', importRegExp, regExp: /(?!)/, replace: vi.fn() }),
      )
    );

    expect('hi @bob'.match(transformer.importRegExp)?.[0]).toBe('@bob');
    expect(transformer.importRegExp.exec('hi @bob')?.[0]).toBe('@bob');
    expect(transformer.importRegExp.exec('\uFDD7hi @bob')?.index).toBe(4);
  });

  it('gives a multiline component the lines without the placeholders', () => {
    const handleImportAfterStartMatch = vi.fn(() => null);

    const transformer = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({ type: 'multiline-element', handleImportAfterStartMatch }),
      )
    );

    transformer.handleImportAfterStartMatch({ lines: ['\uFDD7<aside>', 'a\t'], startLineIndex: 0 });
    expect(handleImportAfterStartMatch).toHaveBeenCalledWith({
      lines: ['<aside>', 'a\t'],
      startLineIndex: 0,
    });
  });

  it('matches an element component at the start of an HTML block line', () => {
    const replace = vi.fn();

    const transformer = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({ type: 'element', regExp: /^<video src="(.*)">/, replace }),
      )
    );

    const match = '\uFDD7<video src="a\uFDD5b">x'.match(transformer.regExp);

    // Lexical removes the match from the start of the line by its length
    expect(match?.[0]).toBe('\uFDD7<video src="a\uFDD5b">');
    expect(match?.index).toBe(0);
    expect('<video src="c">'.match(transformer.regExp)?.[0]).toBe('<video src="c">');
    expect('a\uFDD7<video src="c">'.match(transformer.regExp)).toBeNull();

    const children = [{ type: 'text' }];

    transformer.replace('parent', children, match, true);
    expect(replace.mock.calls[0][1]).toBe(children);
    expect([...replace.mock.calls[0][2]]).toEqual(['<video src="a\tb">', 'a\tb']);
  });

  it('matches a multiline component at the start and the end of HTML block lines', () => {
    const replace = vi.fn();

    const transformer = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({
          type: 'multiline-element',
          regExpStart: /^<aside>/,
          regExpEnd: { optional: true, regExp: /<\/aside>$/ },
          replace,
        }),
      )
    );

    expect('\uFDD7<aside>'.match(transformer.regExpStart)?.[0]).toBe('\uFDD7<aside>');
    expect('\uFDD7</aside>'.match(transformer.regExpEnd.regExp)?.[0]).toBe('\uFDD7</aside>');
    expect('ab</aside>'.match(transformer.regExpEnd.regExp)?.index).toBe(2);
    expect(transformer.regExpEnd.optional).toBe(true);

    transformer.replace('root', null, null, null, ['a\uFDD5b', '\uFDD7c'], true);
    expect(replace).toHaveBeenCalledWith('root', null, null, null, ['a\tb', 'c'], true);

    const plainEnd = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({ type: 'multiline-element', regExpStart: /^a/, regExpEnd: /b$/ }),
      )
    );

    expect('\uFDD7ab'.match(plainEnd.regExpEnd)?.index).toBe(2);
  });

  it('restores the backticks after a tilde fence in the match and the lines', () => {
    const replace = vi.fn();

    const transformer = /** @type {any} */ (
      removePlaceholdersFromMatch(
        /** @type {any} */ ({ type: 'multiline-element', regExpStart: /^```js (.*)$/, replace }),
      )
    );

    const startMatch = '```js \uFDD1a\uFDD1'.match(transformer.regExpStart);

    transformer.replace('root', null, startMatch, null, ['```js \uFDD1', 'b', '```'], true);

    const [, , match, , lines] = replace.mock.calls[0];

    expect([...match]).toEqual(['```js `a`', '`a`']);
    expect(lines).toEqual(['~~~js `', 'b', '~~~']);
  });

  it('leaves a transformer without an import alone', () => {
    const multiline = /** @type {any} */ ({ type: 'multiline-element' });
    const textMatch = /** @type {any} */ ({ type: 'text-match', regExp: /x/ });

    expect(removePlaceholdersFromMatch(multiline)).toEqual(multiline);
    expect(removePlaceholdersFromMatch(textMatch)).toEqual(textMatch);
  });
});
