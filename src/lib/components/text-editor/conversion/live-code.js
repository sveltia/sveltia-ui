/**
 * Finding the code in pasted Markdown that the site would run, or HTML that could. It would be
 * saved as such just by pasting text from a web page, and the user wouldn’t even see some of it:
 * the editor only shows the text of a link and the code of a code block.
 */

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $isHorizontalRuleNode as isHorizontalRuleNode } from '@lexical/extension';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import {
  $getSelection as getSelection,
  $isDecoratorNode as isDecoratorNode,
  $isTextNode as isTextNode,
  $setSelection as setSelection,
} from 'lexical';
import { $importMarkdown } from './import.js';
import { getAllNodes } from './imported-placeholders.js';
import { isSafeDestination } from './link-safety.js';
import { findSyntaxTokens } from './markdown/custom-syntax/tokens.js';
import { AUTOLINK_REGEX } from './markdown/syntax.js';
import { CODE } from './transformers/code.js';
import { getRawSyntax } from './transformers/raw-syntax.js';
import { $getEditorSyntax as getEditorSyntax } from './transformers/syntax-node.js';
import { hasUntrustedSyntax, isTrustedLinkPart } from './transformers/trusted-links.js';
import { getLinkSyntax } from '../syntaxes/link-syntax.js';

/**
 * @import { Transformer } from '@lexical/markdown';
 * @import { BaseSelection, LexicalNode } from 'lexical';
 * @import { TextEditorSyntax, TextEditorValueFormat } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from '../syntaxes/types.js';
 * @import { PreparedMarkdown } from './import.js';
 */

/**
 * Names of the elements that do nothing but format or lay out their content.
 */
const FORMATTING_ELEMENTS = [
  'abbr|article|aside|b|bdi|bdo|blockquote|br|caption|cite|code|col|colgroup|dd|del|details|dfn',
  'div|dl|dt|em|figcaption|figure|footer|h[1-6]|header|hr|i|ins|kbd|li|main|mark|nav|ol|p|pre|q',
  'rp|rt|ruby|s|samp|section|small|span|strong|sub|summary|sup|table|tbody|td|tfoot|th|thead|time',
  'tr|u|ul|var|wbr',
].join('|');

/**
 * Regular expression to match what is harmless in raw HTML: an autolink, and a tag of one of the
 * {@link FORMATTING_ELEMENTS} without attributes.
 */
const HARMLESS_HTML_REGEX = new RegExp(
  `${AUTOLINK_REGEX.source}|</?(?:${FORMATTING_ELEMENTS})[ \\t]*/?>`,
  'gi',
);

/**
 * Regular expression to match a link reference definition, capturing the destination.
 */
const DEFINITION_REGEX = /^[ \t]*\[(?!\^)[^\]]+\]:[ \t]*<?([^\s>]*)/m;
/**
 * Regular expression to match the start of the code of common template languages, like `{{ a }}`,
 * `{% a %}`, `{# a #}` or `<% a %>`, for an editor that isn’t told which one the site has. A
 * comment has to be closed, as `{#a}` is an ID in the info string of a code block.
 */
const TEMPLATE_CODE_REGEX = /\{[{%]|\{#[^]*?#\}|<%/;
/**
 * Regular expression to match a character reference of `{`, which an editor component can decode.
 */
const BRACE_REFERENCE_REGEX = /&(?:#0*123|#x0*7b|lbrace|lcub);/gi;

/**
 * Check if the given Markdown, which is saved as is, has HTML other than harmless tags, syntax the
 * site would run, or the definition of an unsafe link.
 * @param {string} markdown Markdown.
 * @param {TextEditorSyntax | undefined} syntax Syntax of the editor other than math, which isn’t
 * code.
 * @returns {boolean} Result.
 */
const hasLiveCode = (markdown, syntax) => {
  // A space keeps what’s around a tag from making another one
  const text = markdown.replace(HARMLESS_HTML_REGEX, ' ');
  const [, destination] = text.match(DEFINITION_REGEX) ?? [];

  return (
    /<[a-z/!?]/i.test(text) ||
    // The destination can also be on the next line
    (destination !== undefined && (!destination || !isSafeDestination(destination))) ||
    (!!syntax &&
      ([...syntax.startCharacters].some((char) => text.includes(char)) ||
        // A statement doesn’t need a start character
        !!findSyntaxTokens(text, syntax).tokens.length))
  );
};

/**
 * Check if the URL or the title of a link has template code, unless it’s trusted.
 * @param {string[]} parts URL and title.
 * @returns {boolean} Result.
 */
const hasUntrustedTemplateCode = (parts) =>
  parts.some((part) => TEMPLATE_CODE_REGEX.test(part) && !isTrustedLinkPart(part));

/**
 * Check if the info string of a code block has template code. A single brace is fine, as in
 * `{1,3}`.
 * @param {string} info Info string.
 * @param {TextEditorSyntax | undefined} syntax Syntax of the site, if it’s known.
 * @returns {boolean} Result, which is also `true` for code that can’t be read.
 */
const hasTemplateCodeInInfo = (info, syntax) =>
  TEMPLATE_CODE_REGEX.test(info) ||
  (!!syntax &&
    info
      .split('')
      .some(
        (char, index) =>
          syntax.startCharacters.includes(char) &&
          syntax.readToken(info, index, { isBlockStart: false }) !== null,
      ));

/**
 * Check if the given Markdown has code that would be live once it’s converted. It’s converted to
 * look at the nodes as they would be saved, without trusting the links. Called within an editor
 * update.
 * @param {string} value Markdown.
 * @param {PreparedMarkdown} prepared Prepared Markdown.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @param {TextEditorValueFormat | undefined} format Value format. Raw syntax is escaped in HTML.
 * @returns {boolean} Result, which is also `true` if the Markdown can’t be converted.
 */
export const $hasLiveCode = (value, prepared, enabledTransformers, format) => {
  const syntax = getLinkSyntax(getEditorSyntax());
  // The syntax isn’t run in a link or an info string, like that of MDX
  const hasInertLinks = !!(/** @type {BuiltinSyntax | undefined} */ (syntax)?.hasInertLinks);

  /**
   * Check if a node has live code. Any other text is escaped when saved.
   * @param {LexicalNode} node Node.
   * @returns {boolean} Result.
   */
  const isLive = (node) => {
    if (isLinkNode(node)) {
      return syntax
        ? hasUntrustedSyntax(node, syntax)
        : hasUntrustedTemplateCode([node.getURL(), node.getTitle() ?? '']);
    }

    if (isCodeNode(node)) {
      // Lexical keeps what’s after the language in a state it doesn’t export
      const markdown = /** @type {string} */ (CODE.export?.(node, () => ''));

      return !hasInertLinks && hasTemplateCodeInInfo(markdown.split('\n', 1)[0], syntax);
    }

    if (isTextNode(node)) {
      const rawSyntax = format === 'html' ? undefined : getRawSyntax(node);

      return rawSyntax !== undefined && hasLiveCode(rawSyntax, syntax);
    }

    // What an editor component shows and saves is up to the app, so check the whole text
    if (isDecoratorNode(node) && !isHorizontalRuleNode(node)) {
      const text = value.replace(BRACE_REFERENCE_REGEX, '{');

      return TEMPLATE_CODE_REGEX.test(text) || hasLiveCode(text, syntax);
    }

    return false;
  };

  // The import moves the selection
  const selection = /** @type {BaseSelection} */ (getSelection()).clone();

  try {
    return getAllNodes($importMarkdown(prepared, enabledTransformers, { trustLinks: false })).some(
      isLive,
    );
  } catch {
    return true;
  } finally {
    setSelection(selection);
  }
};
