/**
 * The syntax that counts in the URL and the title of a link, which isn’t always the whole syntax of
 * the editor.
 */

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from './types.js';
 */

/**
 * Get the syntax to read and keep in the URL or the title of a link. A syntax with math added gives
 * the one it’s based on, as math isn’t rendered there.
 * @param {TextEditorSyntax | undefined} syntax Syntax of the editor.
 * @returns {TextEditorSyntax | undefined} Syntax, or `undefined` if there is none.
 */
export const getLinkSyntax = (syntax) => {
  const builtin = /** @type {BuiltinSyntax | undefined} */ (syntax);

  return builtin && 'linkSyntax' in builtin ? builtin.linkSyntax : syntax;
};
