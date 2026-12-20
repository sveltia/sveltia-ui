/**
 * What the built-in syntaxes can do besides what a syntax registered by an app can. These aren’t
 * public, as they depend on how the editor works inside.
 */

/**
 * @import { TextNode } from 'lexical';
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 */

/**
 * @typedef {Omit<TextEditorSyntax, 'escape'> & {
 * escape?: (markdown: string, node: TextNode) => string,
 * needsEscape?: (text: string) => boolean,
 * isStatement?: (source: string) => boolean,
 * hasBraceExpressions?: boolean,
 * hasInertLinks?: boolean,
 * keptEscapes?: string,
 * linkSyntax?: TextEditorSyntax | undefined,
 * }} BuiltinSyntax
 * `escape` is also given the text node. `needsEscape` checks if a text has anything for `escape`,
 * and `isStatement` if a source is a statement without reading its tokens. With
 * `hasBraceExpressions`, an expression right after another piece of syntax makes the line a
 * paragraph. With
 * `hasInertLinks`, nothing in a link URL or title is run. The backslash escapes of the characters
 * in `keptEscapes` are kept as written, though the backslash isn’t shown. With
 * `linkSyntax`, only that syntax counts in a link URL or title; see `getLinkSyntax()`.
 */

export {};
