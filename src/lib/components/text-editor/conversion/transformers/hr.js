// Adopted from https://github.com/facebook/lexical/blob/main/packages/lexical-playground/src/plugins/MarkdownTransformers/index.ts

import {
  $createHorizontalRuleNode as createHorizontalRuleNode,
  HorizontalRuleNode,
  $isHorizontalRuleNode as isHorizontalRuleNode,
} from '@lexical/extension';
import { $getState as getState, $setState as setState, createState } from 'lexical';

import { THEMATIC_BREAK } from '../markdown/syntax.js';

/**
 * @import { ElementTransformer } from '@lexical/markdown';
 * @import { ElementNode, LexicalNode } from 'lexical';
 */

/**
 * Markdown of a horizontal rule. Unlike `---`, it can’t be taken for the underline of a setext
 * heading or the delimiter of front matter.
 */
export const HORIZONTAL_RULE_MARKDOWN = '***';

/**
 * Regular expression to match a rule as it can be typed.
 */
const TYPED_RULE_REGEX = /^(?:---|\*\*\*|___)\s?$/;
/**
 * Regular expression to match any other rule at the start of a line. Dashes without spaces are left
 * out, as they can be the underline of a heading.
 */
const OTHER_RULE_REGEX = new RegExp(`^(?!-+[ \\t]*$)${THEMATIC_BREAK}`);

/**
 * State of a horizontal rule holding how it was written, like `* * *`, if it’s not one that can be
 * typed.
 */
const ruleSourceState = createState('suiRuleSource', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {string} Markdown, or an empty string.
   */
  parse: (value) => (typeof value === 'string' && OTHER_RULE_REGEX.test(value) ? value : ''),
});

/**
 * @type {ElementTransformer}
 */
export const HR = {
  dependencies: [HorizontalRuleNode],
  /**
   * Export a horizontal rule the way it was written.
   * @param {LexicalNode} node Node.
   * @returns {string | null} Markdown, or `null` for any other node.
   */
  export: (node) =>
    isHorizontalRuleNode(node) ? getState(node, ruleSourceState) || HORIZONTAL_RULE_MARKDOWN : null,
  regExp: new RegExp(`${TYPED_RULE_REGEX.source}|${OTHER_RULE_REGEX.source}`),
  /**
   * Replace the paragraph with a horizontal rule.
   * @param {ElementNode} parentNode Paragraph.
   * @param {LexicalNode[]} _children Content after the match, which is empty.
   * @param {string[]} match Match.
   * @param {boolean} isImport Whether Markdown is being imported.
   * @returns {false | void} `false` to leave the paragraph as is.
   */
  replace: (parentNode, _children, [source], isImport) => {
    const isTypedRule = TYPED_RULE_REGEX.test(source);

    if (!isTypedRule && !isImport) {
      return false;
    }

    const line = createHorizontalRuleNode();

    if (!isTypedRule) {
      setState(line, ruleSourceState, source.trimEnd());
    }

    if (isImport || parentNode.getNextSibling() !== null) {
      parentNode.replace(line);
    } else {
      parentNode.insertBefore(line);
    }

    // Moving the selection for each rule of an import would take quadratic time
    if (!isImport) {
      line.selectNext();
    }

    return undefined;
  },
  type: 'element',
};
