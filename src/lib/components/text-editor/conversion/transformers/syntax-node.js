/**
 * Syntax in the rich text editor, like MDX: each piece is a text node that can be moved, formatted
 * or removed as a whole, but not edited, and is exported as it was.
 */

import {
  $getEditor as getEditor,
  $getRoot as getRoot,
  $setState as setState,
  TextNode,
} from 'lexical';

import { decodeSyntax, encodeSyntax, MASKED_SYNTAX_REGEX } from '../markdown/custom-syntax/mask.js';
import { isCodeBlockSource } from '../markdown/custom-syntax/source.js';
import { findSyntaxTokens } from '../markdown/custom-syntax/tokens.js';
import { CODE_TAB_PLACEHOLDER, RAW_TEXT_PLACEHOLDER } from '../placeholder-chars.js';
import {
  $createEscapedCharNode,
  $isEscapedCharNode,
  EscapedCharNode,
} from './escaped-char-node.js';
import { getRawSyntaxSource, rawSyntaxState } from './raw-syntax-nodes.js';

/**
 * @import { EditorConfig, ElementNode, LexicalEditor, LexicalNode, TextFormatType } from 'lexical';
 * @import { TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from '../../syntaxes/types.js';
 */

/**
 * Syntax of each editor that has one, from its `format` or its `syntax` option; see
 * {@link $getEditorSyntax}.
 * @type {WeakMap<LexicalEditor, TextEditorSyntax>}
 */
export const editorSyntaxes = new WeakMap();

/**
 * Cache for {@link SyntaxNode.getTagKind}, as the kind is checked again for each change in the text
 * around the tag. A changed node is a new object.
 * @type {WeakMap<LexicalNode, 'open' | 'close' | undefined>}
 */
const tagKindCache = new WeakMap();

/**
 * Get the syntax of the editor that’s being read or updated. Call this within a read or an update
 * of the editor.
 * @returns {TextEditorSyntax | undefined} Syntax, or `undefined` for an editor that has none.
 */
export const $getEditorSyntax = () => editorSyntaxes.get(getEditor());

/**
 * Whether a Markdown shortcut is running; see {@link runShortcut}.
 */
let isShortcutRunning = false;

/**
 * Run a Markdown shortcut without letting it look into syntax; see {@link SyntaxNode.hasFormat}.
 * @param {() => void} shortcut Function that runs the shortcut.
 */
export const runShortcut = (shortcut) => {
  isShortcutRunning = true;

  try {
    shortcut();
  } finally {
    isShortcutRunning = false;
  }
};

/**
 * Text node holding the source of a piece of syntax. It’s raw syntax, so the source is exported
 * as is; see `BLOCK_SYNTAX_ESCAPE`.
 */
export class SyntaxNode extends TextNode {
  /**
   * Sources of the other syntax that has been made a part of this one, if the app has added it;
   * see {@link $createAddedSyntaxNode}. It’s left out of the JSON, which can be pasted.
   * @type {string[] | undefined}
   */
  __includedSources = undefined;

  /**
   * Get the node type.
   * @returns {string} Type.
   */
  static getType() {
    return 'sui-syntax';
  }

  /**
   * Clone the given node.
   * @param {SyntaxNode} node Node.
   * @returns {SyntaxNode} New node.
   */
  static clone(node) {
    const clone = new SyntaxNode(node.__text, node.__key);

    clone.__includedSources = node.__includedSources;

    return clone;
  }

  /**
   * Import JSON, for example when the node is pasted.
   * @param {any} serializedNode Input.
   * @returns {SyntaxNode} New node.
   */
  static importJSON(serializedNode) {
    return new SyntaxNode('').updateFromJSON(serializedNode);
  }

  /**
   * Create a DOM node.
   * @param {EditorConfig} config Editor configuration.
   * @param {LexicalEditor} [editor] Editor.
   * @returns {HTMLElement} New element.
   */
  createDOM(config, editor) {
    const element = super.createDOM(config, editor);

    element.classList.add('syntax-node');
    element.translate = false;
    element.spellcheck = false;
    // Code is always left-to-right
    element.dir = 'ltr';

    return element;
  }

  /**
   * Set the text format, unless the node is a block of `import` and `export` statements or a code
   * block, which can’t have any Markdown syntax around it.
   * @param {Parameters<TextNode['setFormat']>[0]} format Format.
   * @returns {this} Node.
   */
  setFormat(format) {
    return this.isStatement() || isCodeBlockSource(this.getTextContent())
      ? this
      : super.setFormat(format);
  }

  /**
   * Check if the node has the given text format. While a Markdown shortcut is running, the node
   * counts as code, where Lexical doesn’t look for the opening marker, like the `*` in `{a * b}`.
   * @param {TextFormatType} type Format.
   * @returns {boolean} Result.
   */
  hasFormat(type) {
    return (type === 'code' && isShortcutRunning) || super.hasFormat(type);
  }

  /**
   * Check if the node is a statement of the syntax, like a block of `import` and `export`
   * statements in MDX.
   * @returns {boolean} Result.
   */
  isStatement() {
    const text = this.getTextContent();
    const syntax = $getEditorSyntax();

    if (!syntax) {
      return false;
    }

    const builtin = /** @type {BuiltinSyntax} */ (syntax);

    return builtin.isStatement
      ? builtin.isStatement(text)
      : findSyntaxTokens(text, syntax).tokens[0]?.type === 'statement';
  }

  /**
   * Get the kind of a tag that has a counterpart.
   * @returns {'open' | 'close' | undefined} Kind, or `undefined` for any other syntax.
   */
  getTagKind() {
    const node = this.getLatest();

    if (!tagKindCache.has(node)) {
      const text = node.getTextContent();
      const syntax = $getEditorSyntax();
      const { kind, end } = (syntax ? findSyntaxTokens(text, syntax).tokens[0] : undefined) ?? {};

      // A whole element can be a piece of syntax as well; see `maskSyntax()`
      tagKindCache.set(node, kind !== 'self-closing' && end === text.length ? kind : undefined);
    }

    return tagKindCache.get(node);
  }
}

/**
 * Create a node for a piece of syntax, like a tag, an expression or a statement.
 * @param {string} source Source of the syntax.
 * @returns {SyntaxNode} Node.
 */
export const $createSyntaxNode = (source) =>
  setState(new SyntaxNode(source).setMode('token'), rawSyntaxState, source);

/**
 * Check if the given node is a piece of syntax in a rich text editor with the `mdx` format or a
 * `syntax`. Its text content is the source of the syntax.
 * @param {LexicalNode | null | undefined} node Node.
 * @returns {node is SyntaxNode} Result.
 */
export const $isSyntaxNode = (node) => node instanceof SyntaxNode;

/**
 * Create a node for a piece of syntax the app adds, like a tag, an expression or a statement. The
 * node is exported as the given source, though the lines can be joined or indented to fit in the
 * block it’s in. Call this within an update of a rich text editor with the `mdx` format or a
 * `syntax`. The node is inline, so it goes in a paragraph or another block. Statements need a
 * paragraph of their own at the top level.
 *
 * Like an editor component, the syntax is meant to be active, so the change isn’t held back because
 * of it. The source can include other syntax in the editor, like a statement it’s added to, which
 * is still checked. Don’t pass any other text that could come from somewhere else.
 * @param {string} source Source of the syntax, which isn’t checked; see `findSyntaxIssue()`.
 * @returns {SyntaxNode} Node.
 * @example
 * $getRoot().append($createParagraphNode().append($createSyntaxNode("import A from './a.js'")));
 */
export const $createAddedSyntaxNode = (source) => {
  const node = $createSyntaxNode(source);

  node.__includedSources = getRoot()
    .getAllTextNodes()
    .filter((item) => $isSyntaxNode(item) && source.includes(item.getTextContent()))
    .flatMap((item) => {
      const { __includedSources: sources } = /** @type {SyntaxNode} */ (item);

      return sources ?? [item.getTextContent()];
    });

  return node;
};

/**
 * Text match transformer that carries the syntax of the editor.
 * @typedef {TextMatchTransformer & { syntax: TextEditorSyntax }} SyntaxTransformer
 */

/**
 * Create the import-only transformer that creates a node for each piece of syntax replaced with
 * `maskSyntax()`. It also tells the other transformers that the editor has the syntax; see
 * {@link getTransformerSyntax}.
 * @param {TextEditorSyntax} syntax Syntax.
 * @returns {SyntaxTransformer} Transformer.
 */
export const createSyntaxTransformer = (syntax) => ({
  syntax,
  dependencies: [SyntaxNode, EscapedCharNode],
  /**
   * Export an escaped character with its backslash, and leave the rest to `getSyntaxEscape()`.
   * @param {LexicalNode} node Node.
   * @param {(node: ElementNode) => string} _exportChildren Function to export the children of an
   * element, unused.
   * @param {(node: TextNode, textContent: string) => string} exportFormat Function to export a text
   * node with its format.
   * @returns {string | null} Markdown, or `null` for any other node.
   */
  export: (node, _exportChildren, exportFormat) =>
    // The node can be pasted with any other text, which is left to be escaped
    $isEscapedCharNode(node) && /^[!-/:-@[-`{-~]$/.test(node.getTextContent())
      ? // The formatting would escape the backslash, so it goes in after
        exportFormat(node, RAW_TEXT_PLACEHOLDER).replace(
          RAW_TEXT_PLACEHOLDER,
          () => `\\${node.getTextContent()}`,
        )
      : null,
  importRegExp: MASKED_SYNTAX_REGEX,
  // Never used as a shortcut
  regExp: /(?!)/,
  /**
   * Replace the encoded source with a node.
   * @param {TextNode} node Text node with the matched text.
   * @param {RegExpMatchArray} match Match, with the encoded source.
   */
  replace: (node, [, letters]) => {
    // Lexical splits the imported text at each tab, so the tabs are only restored once it’s done;
    // see `removeImportPlaceholders()`
    const source = decodeSyntax(letters).replaceAll('\t', CODE_TAB_PLACEHOLDER);
    const { keptEscapes = '' } = /** @type {BuiltinSyntax} */ (syntax);
    const isEscape = source.length === 2 && source[0] === '\\' && keptEscapes.includes(source[1]);

    node.replace(
      (isEscape ? $createEscapedCharNode(source[1]) : $createSyntaxNode(source)).setFormat(
        node.getFormat(),
      ),
    );
  },
  type: 'text-match',
});

/**
 * Export-only transformer that keeps the syntax in a table cell encoded, as the text of a cell
 * goes through some processing, like escaping pipes. The syntax is then restored with
 * `unmaskSyntaxInTableCell()`.
 * @type {TextMatchTransformer}
 */
export const SYNTAX_TABLE_CELL = {
  dependencies: [SyntaxNode],
  /**
   * Export a node.
   * @param {LexicalNode} node Node.
   * @param {(node: ElementNode) => string} _exportChildren Function to export the children of an
   * element, unused.
   * @param {(node: TextNode, textContent: string) => string} exportFormat Function to export a text
   * node with its format.
   * @returns {string | null} Encoded source with its format, or `null` for any other node, like one
   * that has been pasted with any other text, which is left to be escaped.
   */
  export: (node, _exportChildren, exportFormat) =>
    $isSyntaxNode(node) && getRawSyntaxSource(node) === node.getTextContent()
      ? exportFormat(node, encodeSyntax(node.getTextContent()))
      : null,
  // Never used to import Markdown or as a shortcut
  regExp: /(?!)/,
  type: 'text-match',
};

/**
 * Get the syntax of the editor the given transformers are for, which is the one of the transformer
 * created with {@link createSyntaxTransformer}. The transformer is found by its property, which the
 * other transformers don’t have; see `prepareMarkdown()`.
 * @param {Transformer[]} transformers Transformers.
 * @returns {TextEditorSyntax | undefined} Syntax, or `undefined` if the editor has none.
 */
export const getTransformerSyntax = (transformers) =>
  /** @type {SyntaxTransformer | undefined} */ (
    transformers.find((transformer) => 'syntax' in transformer && transformer.syntax)
  )?.syntax;
