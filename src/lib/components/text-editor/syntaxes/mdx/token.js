/**
 * Reading the tokens of MDX: `import` and `export` statements, expressions, comments and JSX tags.
 */

import { matchAt } from '../../conversion/markdown/syntax.js';
import { readTag, skipEsm, skipGroup } from './javascript.js';

/**
 * @import { BuiltinSyntax } from '../types.js';
 * @import { TextEditorSyntax, TextEditorSyntaxTokenReader } from '#lib/typedefs.js';
 */

/**
 * Regular expression to match the start of a block of `import` and `export` statements.
 */
const STATEMENT_REGEX = /^(?:import|export)\b/;

/**
 * Regular expression to match the start of an `import` or `export` statement. MDX takes any block
 * that starts with either word for one, but text like `import duties rise` is an error there, so
 * it’s read as text, which is then escaped; see `escapeEsmKeyword()`.
 */
const ESM_START_REGEX = new RegExp(
  [
    String.raw`import\s*(?:["'{*]|/[/*])`,
    String.raw`import\s*[\p{ID_Start}$_][\p{ID_Continue}$]*\s*(?:,|/[/*]|(?<=\s)from\s*["'])`,
    String.raw`export\s*(?:[{*]|/[/*]|(?:default|const|let|var|function|class|async)\b)`,
  ].join('|'),
  'uy',
);

/**
 * Read the MDX token at the given index.
 * @type {TextEditorSyntaxTokenReader}
 */
export const readToken = (text, start, { isBlockStart }) => {
  if (isBlockStart && matchAt(ESM_START_REGEX, text, start)) {
    const end = skipEsm(text, start);

    return end === -1 ? undefined : { type: 'statement', start, end };
  }

  if (text[start] === '{') {
    const end = skipGroup(text, start);

    if (end === -1) {
      return undefined;
    }

    const isComment = /^\{\s*\/\*(?:(?!\*\/)[^])*\*\/\s*\}$/.test(text.slice(start, end));

    return { type: isComment ? 'comment' : 'expression', start, end };
  }

  if (text.startsWith('<!--', start)) {
    const end = text.indexOf('-->', start + 4);

    return end === -1 ? undefined : { type: 'comment', start, end: end + 3 };
  }

  if (/^<(?:[\p{ID_Start}$_>]|\/\s*[\p{ID_Start}$_>])/u.test(text.slice(start, start + 20))) {
    const tag = readTag(text, start);

    return tag ? { type: 'tag', start, ...tag } : undefined;
  }

  return null;
};

/**
 * Check if the source of a piece of MDX syntax is a block of `import` and `export` statements.
 * @type {NonNullable<BuiltinSyntax['isStatement']>}
 */
export const isStatement = (source) => STATEMENT_REGEX.test(source);
