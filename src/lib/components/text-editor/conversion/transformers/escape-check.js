/**
 * Checking whether text has anything for a syntax to escape.
 */

/**
 * @import { BuiltinSyntax } from '../../syntaxes/types.js';
 */

/**
 * Create a function to check if a text has anything the given syntax has to escape: what its
 * `needsEscape` finds, or one of its `escapeCharacters`. Without `needsEscape`, `escape` is also
 * given any text with the characters that start syntax.
 * @param {BuiltinSyntax} syntax Syntax. Its functions are called as its methods, as it can be a
 * class instance that uses `this`.
 * @returns {(text: string) => boolean} Function.
 */
export const createEscapeCheck = (syntax) => {
  const { startCharacters, escapeCharacters = '' } = syntax;
  const escapedByFunction = syntax.escape && !syntax.needsEscape ? startCharacters : '';
  const characters = [...new Set(`${escapeCharacters}${escapedByFunction}`)];

  return (text) =>
    !!syntax.needsEscape?.(text) || characters.some((character) => text.includes(character));
};
