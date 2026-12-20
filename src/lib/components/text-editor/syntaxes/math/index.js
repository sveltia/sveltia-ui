/**
 * TeX math written between dollar signs, on top of the syntax of the editor, if any.
 */

import { createEscapeCheck } from '../../conversion/transformers/escape-check.js';
import { escapeMath, getFollowingText } from './escape.js';
import { readMathToken } from './token.js';

/**
 * @import { TextNode } from 'lexical';
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from '../types.js';
 */

/**
 * Syntaxes with math added, keyed by the syntax they are based on.
 * @type {WeakMap<object, TextEditorSyntax>}
 */
const cache = new WeakMap();
/**
 * Key of the math syntax that has no base, which is plain Markdown.
 */
const NO_SYNTAX = {};

/**
 * Add math to the given syntax. The functions of the syntax are called as its methods, as it can be
 * a class instance that uses `this`.
 * @param {TextEditorSyntax | undefined} base Syntax of the editor, or `undefined` for Markdown.
 * @returns {TextEditorSyntax} Syntax that reads math as well.
 */
const createMathSyntax = (base) => {
  const builtin = /** @type {BuiltinSyntax | undefined} */ (base);
  const startCharacters = base?.startCharacters ?? '';
  const baseNeedsEscape = builtin ? createEscapeCheck(builtin) : undefined;

  /**
   * Get the end of the token of the base syntax at the given index.
   * @param {string} text Text.
   * @param {number} start Index.
   * @returns {number | undefined} End, or `undefined` if there is no token.
   */
  const getBaseEnd = (text, start) => {
    try {
      const end = base?.readToken(text, start, { isBlockStart: false })?.end;

      return end && end > start ? end : undefined;
    } catch {
      return undefined;
    }
  };

  // `satisfies` makes the type check fail if a property added to a syntax isn’t passed on here
  const mathSyntax = /** @satisfies {Record<keyof BuiltinSyntax, unknown>} */ ({
    name: base?.name ?? 'math',
    label: base?.label,
    startCharacters: `${startCharacters}$`,
    /**
     * Read the token at the given index. The base syntax comes first, as it can use `$` itself,
     * like `${…}`.
     * @type {TextEditorSyntax['readToken']}
     */
    readToken: (text, start, context) => {
      const token = base ? base.readToken(text, start, context) : null;

      return token === null ? readMathToken(text, start) : token;
    },
    keptEscapes: '$',
    // Math isn’t rendered in a link URL or title
    linkSyntax: base,
    escapeCharacters: base?.escapeCharacters,
    /**
     * Check if the text has anything to be escaped.
     * @param {string} text Text.
     * @returns {boolean} Result.
     */
    needsEscape: (text) => text.includes('$') || !!baseNeedsEscape?.(text),
    /**
     * Escape the text of the given node.
     * @param {string} markdown Markdown exported from the node with its format.
     * @param {TextNode} node Text node.
     * @returns {string} Escaped Markdown.
     */
    escape: (markdown, node) => {
      const escaped = builtin?.escape ? builtin.escape(markdown, node) : markdown;

      return escaped.includes('$')
        ? escapeMath(escaped, getFollowingText(node), getBaseEnd)
        : escaped;
    },
    isStatement: builtin?.isStatement?.bind(base),
    formatTag: base?.formatTag?.bind(base),
    hasHtml: base?.hasHtml,
    readsLinkDestinations: base?.readsLinkDestinations,
    allowSplitTags: base?.allowSplitTags,
    hasBraceExpressions: builtin?.hasBraceExpressions,
    hasInertLinks: builtin?.hasInertLinks,
    tags: base?.tags,
  });

  return /** @type {TextEditorSyntax} */ (/** @type {unknown} */ (mathSyntax));
};

/**
 * Get the syntax of the editor with math added to it.
 * @param {TextEditorSyntax | undefined} base Syntax of the editor, or `undefined` for Markdown.
 * @returns {TextEditorSyntax} Syntax, which is the same object for the same base.
 */
export const withMath = (base) => {
  const key = base ?? NO_SYNTAX;
  let syntax = cache.get(key);

  if (!syntax) {
    syntax = createMathSyntax(base);
    cache.set(key, syntax);
  }

  return syntax;
};

/**
 * Math in plain Markdown, to find it with `findSyntaxTokens()`, like for a preview.
 */
export const mathSyntax = withMath(undefined);
