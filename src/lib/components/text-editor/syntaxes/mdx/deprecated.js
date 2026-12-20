/**
 * The names the MDX functions had before any syntax could be kept in the text editor. They’re kept
 * for the apps that still use them.
 */

import { findSyntaxIssue } from '../../conversion/markdown/custom-syntax/issues.js';
import { findSyntaxTokens } from '../../conversion/markdown/custom-syntax/tokens.js';
import { mdxSyntax } from './index.js';

export {
  $createSyntaxNode as $createMdxNode,
  $isSyntaxNode as $isMdxNode,
} from '../../conversion/transformers/syntax-node.js';

/**
 * Find the MDX syntax in the given Markdown.
 * @param {string} markdown Markdown.
 * @returns {ReturnType<typeof findSyntaxTokens>} Tokens.
 * @deprecated Use `findSyntaxTokens(markdown, mdxSyntax)`.
 */
export const findMdxTokens = (markdown) => findSyntaxTokens(markdown, mdxSyntax);

/**
 * Find the first problem with the MDX syntax in the given value.
 * @param {string} value Markdown with MDX.
 * @returns {ReturnType<typeof findSyntaxIssue>} Problem, if any.
 * @deprecated Use `findSyntaxIssue(value, mdxSyntax)`.
 */
export const findMdxIssue = (value) => findSyntaxIssue(value, mdxSyntax);
