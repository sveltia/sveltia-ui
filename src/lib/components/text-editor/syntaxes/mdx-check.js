/**
 * Telling MDX from the other syntaxes, without importing the MDX syntax itself.
 */

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from './types.js';
 */

/**
 * Check if the given syntax is MDX, with or without math. No other syntax has `hasInertLinks`.
 * @param {TextEditorSyntax | undefined} syntax Syntax, if any.
 * @returns {boolean} Result.
 */
export const isMdxSyntax = (syntax) =>
  !!(/** @type {BuiltinSyntax | undefined} */ (syntax)?.hasInertLinks);
