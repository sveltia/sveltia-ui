/**
 * Locking math as it’s typed.
 */

import { $getSelection as getSelection, $isRangeSelection as isRangeSelection } from 'lexical';

import { findSyntaxTokens } from '../../conversion/markdown/custom-syntax/tokens.js';
import {
  $createSyntaxNode as createSyntaxNode,
  $getEditorSyntax as getEditorSyntax,
  SyntaxNode,
} from '../../conversion/transformers/syntax-node.js';
import { isUnsafeMath, separateLessThan } from './source.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 * @import { TextNode } from 'lexical';
 */

/**
 * Regular expression to match math typed up to the caret: `$$…$$` with more than whitespace in it,
 * or `$…$` as Pandoc reads it.
 */
export const TYPED_MATH_REGEX = new RegExp(
  `(?<![\\\\$])(?:${[
    String.raw`\$\$[ \t]*(?:\\.|[^\\$\s])(?:\\.|[^\\$\n])*\$\$`,
    String.raw`\$(?![\s$])(?:\\.|[^\\$\n])*?(?<![\s\\])\$`,
  ].join('|')})$`,
);

/**
 * Regular expression to match math that has been opened and not closed yet: `$` or `$$` with no
 * other `$` after it. A `$` followed by a space or punctuation, like in `US$)`, or by an amount,
 * like `$5` or `$10k`, doesn’t open math, and neither does one within code that isn’t closed.
 */
export const OPEN_MATH_REGEX = new RegExp(
  [
    '^(?:[^`]|`[^`]*`)*?',
    String.raw`(?<![\\$])(?:\$\$(?=[^$])`,
    String.raw`|\$(?![\s$),.;:!?\]]|\d[\d.,]*[kKMB]?(?![\w^({\\]))(?=.))`,
    String.raw`(?:\\.|[^\\$])*$`,
  ].join(''),
);

/**
 * Check if math is being typed, so the Markdown shortcuts for formatting have to be left alone, as
 * `*`, `_` or `[…](…)` are part of the TeX. Call this within an editor read or update.
 * @returns {boolean} Result.
 */
export const $isTypingMath = () => {
  const selection = getSelection();

  if (!isRangeSelection(selection) || !selection.isCollapsed()) {
    return false;
  }

  const { offset } = selection.anchor;

  return OPEN_MATH_REGEX.test(selection.anchor.getNode().getTextContent().slice(0, offset));
};

/**
 * Shortcut that locks math as it’s typed, which would otherwise be text, and then escaped. It’s
 * only for the editors with math.
 * @type {TextMatchTransformer}
 */
export const MATH_SHORTCUT = {
  dependencies: [SyntaxNode],
  /**
   * Leave the export to the other transformers.
   * @returns {null} Nothing.
   */
  export: () => null,
  regExp: TYPED_MATH_REGEX,
  trigger: '$',
  /**
   * Replace the typed math with a syntax node, and put the caret after it.
   * @param {TextNode} node Text node with the math.
   */
  replace: (node) => {
    const source = node.getTextContent();
    const syntax = getEditorSyntax();
    // The syntax may use `$` itself, and read something else here
    const [token] = syntax ? findSyntaxTokens(source, syntax).tokens : [];

    if (
      token?.start !== 0 ||
      token.end !== source.length ||
      isUnsafeMath(source) ||
      // Math can’t be followed by a digit
      (!source.startsWith('$$') && /^\d/.test(node.getNextSibling()?.getTextContent() ?? ''))
    ) {
      return;
    }

    const syntaxNode = createSyntaxNode(separateLessThan(source)).setFormat(node.getFormat());

    node.replace(syntaxNode);
    syntaxNode.selectNext(0, 0);
  },
  type: 'text-match',
};
