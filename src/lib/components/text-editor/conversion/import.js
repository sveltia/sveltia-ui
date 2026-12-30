/**
 * Importing a Markdown or HTML value to the editor.
 */

import { $isLinkNode as isLinkNode } from '@lexical/link';
import { $generateNodesFromDOM as generateNodesFromDOM } from '@lexical/html';
import {
  HEADING,
  $convertFromMarkdownString as convertFromMarkdownString,
  $generateNodesFromMarkdownString as generateNodesFromMarkdownString,
} from '@lexical/markdown';
import {
  $createParagraphNode as createParagraphNode,
  $getRoot as getRoot,
  $getSelection as getSelection,
  HISTORY_MERGE_TAG,
} from 'lexical';
import { IMPORT_UPDATE_TAG } from '../constants.js';
import { $appendBlocks } from './blocks.js';
import { MARKDOWN_IMPORT_OPTIONS } from './import-options.js';
import { removePlaceholders } from './imported-placeholders.js';
import { getAllNodes } from './nodes.js';
import {
  exportHtml,
  findUnsupportedNode,
  getCodeLanguage,
  markInertLiquid,
  $rememberInertLiquid,
  tidyInertLiquid,
} from './html/index.js';
import {
  convertBlockSyntax,
  hideTagsInLinks,
  joinEmptyItems,
  markIndentedCode,
  markEscapedLiquid,
  markEscapedReferences,
  separateQuotes,
  toLexicalMarkdown,
} from './markdown/index.js';
import { findCodeBlocks, parseOpeningFence } from './markdown/code-blocks.js';
import { maskSyntax } from './markdown/custom-syntax/mask.js';
import {
  getSourceLines,
  withJoinedLines,
  withSourceLines,
} from './markdown/custom-syntax/source-lines.js';
import { findSyntaxTokens } from './markdown/custom-syntax/tokens.js';
import { neutralizePlaceholders } from './placeholder-chars.js';
import { loadCodeHighlighter } from '../shiki/preload.js';
import { CODE } from './transformers/code.js';
import { $rememberContainers } from './transformers/list-column.js';
import { getTransformerSyntax } from './transformers/syntax-node.js';
import { trustLinkPart, withLinkTrust } from './transformers/trusted-links.js';
import { exportMarkdown, rememberByteOrderMark, $rememberImportedCode } from './update.js';

/**
 * @import { LexicalEditor, LexicalNode } from 'lexical';
 * @import { Transformer } from '@lexical/markdown';
 * @import { BuiltinSyntax } from '../syntaxes/types.js';
 * @import { SourceLine } from './markdown/custom-syntax/source-lines.js';
 */

/**
 * Markdown prepared for the import with {@link prepareMarkdown}.
 * @typedef {object} PreparedMarkdown
 * @property {string} markdown Normalized Markdown.
 * @property {string[]} languages Programming languages used in the code blocks.
 * @property {SourceLine[]} sourceLines Source of each line of {@link markdown} with syntax, for the
 * editor components; see `withSourceLines()`. Empty for other Markdown.
 */

/**
 * Get the programming languages used in the code blocks of Markdown: the leading word of the info
 * string of each opening backtick fence, like `js` in the info string ` js title=x`, as `CODE`
 * reads it. A code block in a list item, like `- ~~~`, is left out, as it’s imported as the text
 * of the item, and so is one with a tilde fence, which is only imported as a code block once
 * converted.
 * @param {string} markdown Markdown.
 * @returns {string[]} Languages.
 */
const getCodeBlockLanguages = (markdown) => {
  const lines = markdown.split('\n');

  return findCodeBlocks(lines).flatMap(({ start }) => {
    const { fence = '', language } = parseOpeningFence(lines[start]) ?? {};

    return fence.startsWith('`') && language ? [language] : [];
  });
};

/**
 * Prepare Markdown for the import: convert the syntax Lexical doesn’t support to the one it does,
 * if the element is enabled, and list the programming languages used in the code blocks. Any
 * placeholder character the Markdown already has is replaced first. A byte order mark is left out,
 * as Lexical would take the first line for text because of it; see `rememberByteOrderMark()`.
 * @param {string} value Markdown.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @param {object} [options] Options.
 * @param {'text' | 'list'} [options.pasteTarget] What the Markdown is pasted into, if it
 * doesn’t stay on its own; see `markIndentedCode()`.
 * @returns {PreparedMarkdown} Normalized Markdown and the languages.
 * @throws {Error} The Markdown has syntax that can’t be read.
 */
export const prepareMarkdown = (value, enabledTransformers, { pasteTarget } = {}) => {
  // A transformer is found by its regular expression, because the transformers can come wrapped
  // in a `$state` proxy, which leaves a regular expression as is but not the transformer object
  // itself
  const hasCodeBlocks = enabledTransformers.some(
    (transformer) => 'regExpStart' in transformer && transformer.regExpStart === CODE.regExpStart,
  );

  const hasHeadings = enabledTransformers.some(
    (transformer) => 'regExp' in transformer && transformer.regExp === HEADING.regExp,
  );

  const syntax = getTransformerSyntax(enabledTransformers);
  const { startCharacters = '', hasHtml = true } = /** @type {BuiltinSyntax} */ (syntax ?? {});
  const neutralValue = joinEmptyItems(neutralizePlaceholders(value.replace(/^\uFEFF/, '')));

  // Like HTML blocks, MDX has no indented code blocks
  const markedValue = hasHtml
    ? markIndentedCode(neutralValue, {
        pasteTarget,
        /**
         * Check if a line has the syntax of the editor.
         * @param {string} line Line.
         * @returns {boolean} Result.
         */
        hasSyntax: (line) => {
          if (!syntax || ![...startCharacters].some((char) => line.includes(char))) {
            return false;
          }

          const { tokens, errorIndex } = findSyntaxTokens(line.trim(), syntax);

          return !!tokens.length || errorIndex !== undefined;
        },
      })
    : neutralValue;

  const safeValue = hideTagsInLinks(hasHtml ? separateQuotes(markedValue) : markedValue, syntax);
  // The syntax is hidden from all the other steps
  const maskedValue = syntax ? maskSyntax(safeValue, syntax) : safeValue;

  // A syntax that starts with a brace has escapes of its own
  const source = markEscapedReferences(
    startCharacters.includes('{') ? maskedValue : markEscapedLiquid(maskedValue),
  );

  const markdown = convertBlockSyntax(source, { hasCodeBlocks, hasHeadings });

  return {
    markdown,
    languages: getCodeBlockLanguages(markdown),
    sourceLines: syntax ? getSourceLines(source, markdown) : [],
  };
};

/**
 * Convert Markdown prepared with {@link prepareMarkdown} to Lexical nodes, either replacing the
 * content of the root or returning the nodes to be inserted somewhere. Called within an editor
 * update.
 * @param {PreparedMarkdown} prepared Prepared Markdown.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @param {object} [options] Options.
 * @param {boolean} [options.toRoot] Whether to replace the content of the root.
 * @returns {LexicalNode[]} Imported nodes.
 */
export const $importMarkdown = (
  { markdown, sourceLines },
  enabledTransformers,
  { toRoot = false } = {},
) => {
  const { markdown: preparedValue, hasPlaceholders, joinedLines } = toLexicalMarkdown(markdown);

  /**
   * Convert the prepared Markdown to nodes.
   * @returns {LexicalNode[]} Nodes.
   */
  const $convert = () => {
    if (!toRoot) {
      return generateNodesFromMarkdownString(
        preparedValue,
        enabledTransformers,
        MARKDOWN_IMPORT_OPTIONS,
      );
    }

    convertFromMarkdownString(
      preparedValue,
      enabledTransformers,
      undefined,
      MARKDOWN_IMPORT_OPTIONS,
    );

    return getRoot().getChildren();
  };

  const nodes = withSourceLines(sourceLines, () =>
    withJoinedLines(joinedLines, () => withLinkTrust($convert)),
  );

  // The text of raw HTML and raw syntax is restored as well. The lines of an HTML block have a
  // placeholder. Other raw syntax, like an autolink or a definition label, only differs from its
  // text if Lexical has decoded an escape or a character reference in it. The links are trusted
  if (
    hasPlaceholders ||
    /[\\&]|\]\(|\{[{%]/.test(preparedValue) ||
    getTransformerSyntax(enabledTransformers)
  ) {
    removePlaceholders(nodes);
  }

  return nodes;
};

/**
 * Number of the latest import started for each editor.
 * @type {WeakMap<LexicalEditor, number>}
 */
const latestImports = new WeakMap();

/**
 * Import a value to the editor, replacing the current content.
 * @param {LexicalEditor} editor Editor instance.
 * @param {object} args Arguments.
 * @param {string[]} args.languages Programming languages used in the code blocks.
 * @param {() => void} args.$import Function to convert the value to Lexical nodes, called within an
 * editor update.
 * @param {() => string} args.$export Function to convert the editor content back to the value.
 * @param {string} args.formatName Name of the value format, used in the error message.
 * @returns {Promise<string | undefined>} The value as the editor exports it once imported, which
 * can differ in style from the given value. `undefined` if another import has been started for the
 * same editor in the meantime, in which case this value is skipped.
 * @throws {Error} Failed to convert the value to Lexical nodes.
 */
const importValue = async (editor, { languages, $import, $export, formatName }) => {
  const importId = (latestImports.get(editor) ?? 0) + 1;

  latestImports.set(editor, importId);

  /**
   * Check if a newer import has been started while waiting for the highlighter. Imports can finish
   * out of order, as only those with code blocks have to wait, and an older value must not
   * overwrite a newer one.
   * @returns {boolean} Result.
   */
  const isSuperseded = () => latestImports.get(editor) !== importId;

  try {
    // Preload the highlighter for every language used in the document, so code blocks are
    // highlighted as soon as they appear rather than a moment later
    await Promise.all(languages.map(async (lang) => loadCodeHighlighter(lang)));
  } catch (ex) {
    if (isSuperseded()) {
      return undefined;
    }

    throw ex;
  }

  if (isSuperseded()) {
    return undefined;
  }

  // Lexical commits an empty state when the root element is attached, and the history keeps it as
  // the current entry. An empty state can’t be restored, so undoing to it throws an error. Merge
  // the first import into that entry instead of pushing it onto the undo stack
  const isEmpty = editor.getEditorState().isEmpty();
  /** @type {unknown} */
  let error;

  editor.update(
    () => {
      try {
        $import();
      } catch (ex) {
        error = ex;
      }
    },
    // Tell the import from a change made by the user, and commit it right away, so the node
    // transforms, e.g. the one giving a code block its default language, have run by the time the
    // content is exported below
    { tag: isEmpty ? [IMPORT_UPDATE_TAG, HISTORY_MERGE_TAG] : IMPORT_UPDATE_TAG, discrete: true },
  );

  if (error) {
    throw new Error(`Failed to convert ${formatName}`, { cause: error });
  }

  return editor.read($export);
};

/**
 * Convert Markdown to Lexical nodes.
 * @param {LexicalEditor} editor Editor instance.
 * @param {string} source Current Markdown value.
 * @param {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @returns {Promise<string | undefined>} The value as the editor exports it once imported, which
 * can differ in style from the given value, e.g. `_text_` for `*text*`. `undefined` if another
 * import has been started for the same editor in the meantime, in which case this value is skipped.
 * @throws {Error} Failed to convert the value to Lexical nodes.
 */
export const convertMarkdownToLexical = async (editor, source, enabledTransformers) => {
  // Lexical only takes `\n` as a line break, and would write a `\r` as a character reference
  const value = source.replace(/\r\n?/g, '\n');
  const prepared = prepareMarkdown(value, enabledTransformers);

  return importValue(editor, {
    languages: prepared.languages,
    /**
     * Import the Markdown.
     */
    $import: () => {
      rememberByteOrderMark(editor, value.startsWith('\uFEFF'));
      $importMarkdown(prepared, enabledTransformers, { toRoot: true });
      $rememberContainers(getRoot().getChildren());
      $rememberImportedCode(value, enabledTransformers);
    },
    /**
     * Export the content as Markdown.
     * @returns {string} Markdown.
     */
    $export: () => exportMarkdown(enabledTransformers),
    formatName: 'Markdown',
  });
};

/**
 * Convert HTML to Lexical nodes. Inline content outside any block, like bare text, is wrapped with
 * a paragraph. An element that none of the registered nodes can import, like `<img>` or a heading
 * with the heading buttons disabled, as well as a comment, causes an error instead of being
 * silently dropped.
 * @param {LexicalEditor} editor Editor instance.
 * @param {string} value Current HTML value.
 * @returns {Promise<string | undefined>} The value as the editor exports it once imported, which
 * can differ in style from the given value, e.g. `<strong>` for `<b>`. `undefined` if another
 * import has been started for the same editor in the meantime, in which case this value is skipped.
 * @throws {Error} Failed to convert the value to Lexical nodes.
 */
export const convertHtmlToLexical = async (editor, value) => {
  const dom = new DOMParser().parseFromString(markInertLiquid(value), 'text/html');

  return importValue(editor, {
    languages: [...dom.querySelectorAll('pre > code')]
      .map(getCodeLanguage)
      .filter((lang) => lang !== undefined),
    /**
     * Import the HTML.
     * @throws {Error} The HTML has an element the editor cannot handle.
     */
    $import: () => {
      const unsupportedNode = findUnsupportedNode(editor, dom);

      if (unsupportedNode) {
        throw new Error(
          unsupportedNode.nodeType === Node.COMMENT_NODE
            ? 'Unsupported comment'
            : `Unsupported element: <${/** @type {Element} */ (unsupportedNode).localName}>`,
        );
      }

      const root = getRoot();

      tidyInertLiquid(editor, dom);
      root.clear();
      $appendBlocks(root, generateNodesFromDOM(editor, dom));
      $rememberInertLiquid(root.getChildren());

      // Any scheme that does no harm is fine in a link that’s already in the content
      getAllNodes(root.getChildren())
        .filter(isLinkNode)
        .forEach((link) => trustLinkPart(link.getURL()));

      // Like the Markdown import, there should be at least one paragraph
      // @see https://github.com/facebook/lexical/issues/2308
      if (root.isEmpty()) {
        root.append(createParagraphNode());
      }

      if (getSelection() !== null) {
        root.selectStart();
      }
    },
    /**
     * Export the content as HTML.
     * @returns {string} HTML.
     */
    $export: () => exportHtml(editor),
    formatName: 'HTML',
  });
};
