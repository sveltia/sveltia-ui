import { CodeExtension, CodeHighlightNode, CodeNode } from '@lexical/code-core';
import { registerDragonSupport } from '@lexical/dragon';
import {
  buildEditorFromExtensions,
  HorizontalRuleExtension,
  HorizontalRuleNode,
} from '@lexical/extension';
import { createEmptyHistoryState, registerHistory } from '@lexical/history';
import { registerMarkdownShortcuts } from '@lexical/markdown';
import { registerRichText } from '@lexical/rich-text';
import { TableCellNode, TableExtension, TableNode, TableRowNode } from '@lexical/table';
import { configExtension, defineExtension } from 'lexical';
import { EDITOR_THEME, NODE_MAP, TRANSFORMER_MAP } from './constants.js';
import { editorComponents, getHtmlConfig } from './conversion/html/index.js';
import { registerCodeHighlighting, shikiTokenizer } from './shiki/highlighter.js';
import { getCodeTheme, observeCodeTheme } from './shiki/theme.js';
import { CODE } from './conversion/transformers/code.js';
import { HR } from './conversion/transformers/hr.js';
import {
  createSyntaxTransformer,
  editorSyntaxes,
  SyntaxNode,
} from './conversion/transformers/syntax-node.js';
import { keepComponentFormat } from './conversion/transformers/component-format.js';
import { getFormatExportNode } from './conversion/transformers/inline-code.js';
import { matchSyntaxSource } from './conversion/transformers/syntax-components.js';
import { addComponentPatterns } from './conversion/transformers/component-patterns.js';
import {
  INDENTED_RAW_SYNTAX,
  NESTED_RAW_SYNTAX,
  RAW_CODE_SPAN,
  RAW_ADDRESS,
  RAW_HTML,
  RAW_NOTE_FENCE,
  RAW_SYNTAX,
  UNREAD_MARKERS,
} from './conversion/transformers/raw-syntax.js';
import {
  RAW_LIQUID_CODE,
  RAW_LIQUID_LINK,
  registerLiquidLinkEditing,
} from './conversion/transformers/liquid-link.js';
import { getLinkSyntax } from './syntaxes/link-syntax.js';
import { EscapedCharNode } from './conversion/transformers/escaped-char-node.js';
import { $ensureParagraphAfterTable, $normalizeTableHeaders } from './editing/table.js';
import { createTableTransformer } from './conversion/transformers/table.js';
import { registerSingleLine } from './editing/single-line.js';
import { getEditorSetup, normalizeConfig } from './config.js';
import { removePlaceholdersFromMatch } from './conversion/editor-components.js';
import { expandJoinedLines } from './conversion/markdown/custom-syntax/source-lines.js';
import {
  registerCodeEditorCommands,
  registerListCommands,
  registerTabIndentation,
} from './editing/commands.js';
import { registerGuards, registerStyleGuard } from './editing/guards.js';
import { registerSyntaxEditing, registerSyntaxShortcuts } from './editing/syntax.js';
import { registerMathEditing } from './syntaxes/math/editing.js';
import { $isTypingMath, MATH_SHORTCUT } from './syntaxes/math/shortcut.js';
import { mergeUnregisters } from './utils.js';
import { registerLinkCommands } from './editing/link.js';
import { registerValueExport } from './conversion/update.js';
import { registerPasteAsMarkdown } from './conversion/paste.js';

/**
 * @import { LexicalEditor } from 'lexical';
 * @import { TextMatchTransformer, Transformer } from '@lexical/markdown';
 * @import { TextEditorConfig, TextEditorNodeType } from '#lib/typedefs.js';
 * @import { EditorSetup } from './config.js';
 * @import { BuiltinSyntax } from './syntaxes/types.js';
 * @import { ExportDetail } from './conversion/update.js';
 */

/**
 * @typedef {object} InitEditorResult
 * @property {LexicalEditor} editor Editor instance.
 * @property {Transformer[]} enabledTransformers List of enabled Markdown transformers.
 * @property {() => void} flush Export the content scheduled to be exported right away, instead
 * of after the delay, so the value reflects what was just typed. Does nothing if nothing is
 * scheduled.
 * @property {() => void} dispose Remove all registered Lexical listeners.
 */

/**
 * @typedef {object} InitEditorOptions
 * @property {(detail: ExportDetail) => void} [onExport] Function to call with the Markdown or HTML
 * value and the selection state, a moment after the editor content or selection has changed.
 * @property {(value: string) => void} [onPaste] Function to call with the text the user pastes as
 * Markdown.
 */

/**
 * Maximum number of entries in the undo stack.
 */
const HISTORY_MAX_DEPTH = 200;

/**
 * Get the unique items of a map keyed by button type, for the enabled buttons.
 * @template T
 * @param {Partial<Record<TextEditorNodeType, T[]>>} map Items by button type.
 * @param {TextEditorNodeType[]} enabledButtons Enabled buttons.
 * @returns {T[]} Items.
 */
const pickForButtons = (map, enabledButtons) => [
  ...new Set(
    Object.entries(map)
      .filter(([button]) => enabledButtons.includes(/** @type {TextEditorNodeType} */ (button)))
      .flatMap(([, items]) => /** @type {T[]} */ (items)),
  ),
];

/**
 * Define the Lexical extension the editor is built from, with the nodes and the dependencies the
 * enabled features need.
 * @param {EditorSetup} setup Editor setup.
 * @returns {ReturnType<typeof defineExtension>} Extension.
 */
const createEditorExtension = ({
  enabledButtons,
  components,
  isCodeEditor,
  format,
  syntax,
  hasCodeBlock,
  hasTable,
  hasHorizontalRule,
  hasTaskList,
  hasBlockSyntax,
}) =>
  defineExtension({
    name: '@sveltia/ui/editor',
    namespace: 'editor',
    dependencies: [
      // `CodeNode` expects the editor to be built with `CodeExtension`, which also registers the
      // `CodeNode` and `CodeHighlightNode` nodes
      ...(hasCodeBlock ? [CodeExtension] : []),
      // Table editing: selecting cells, moving between them with the Tab key, and scrolling a wide
      // table. Markdown and the HTML export support neither merged cells nor cell colors
      ...(hasTable
        ? [
            configExtension(TableExtension, {
              hasCellMerge: false,
              hasCellBackgroundColor: false,
              hasHorizontalScroll: true,
              hasTabHandler: true,
            }),
          ]
        : []),
      // Selecting a horizontal rule with a click, so it can be deleted
      ...(hasHorizontalRule ? [HorizontalRuleExtension] : []),
    ],
    // Start with an empty editor state like `createEditor` does, instead of a blank paragraph. The
    // Markdown import then becomes the first state in the history, so undoing right after the
    // editor loads doesn’t revert it to the blank paragraph and clear the value
    $initialEditorState: null,
    nodes: [
      ...components.map(({ node }) => node),
      ...pickForButtons(NODE_MAP, enabledButtons),
      ...(isCodeEditor ? [CodeNode, CodeHighlightNode] : []),
      ...(syntax ? [SyntaxNode, EscapedCharNode] : []),
      // We haven’t implemented buttons for horizontal rules and tables yet, but we still want to
      // support them in Markdown, so always include them in the node list, unless the editor is
      // limited to a single line
      ...(hasBlockSyntax ? [HorizontalRuleNode, TableNode, TableCellNode, TableRowNode] : []),
    ],
    theme: EDITOR_THEME,
    html: format === 'html' ? getHtmlConfig({ hasCodeBlock, hasTaskList }) : undefined,
    /**
     * Log an error like `createEditor` does by default, instead of throwing it.
     * @param {Error} error Error.
     */
    onError: (error) => {
      // eslint-disable-next-line no-console
      console.error(error);
    },
  });

/**
 * Get the Markdown transformers for the enabled features, in the order they have to be applied.
 * @param {EditorSetup} setup Editor setup.
 * @returns {Transformer[]} Transformers.
 */
const getEnabledTransformers = ({
  enabledButtons,
  components,
  isCodeEditor,
  syntax,
  math,
  hasBlockSyntax,
}) => {
  const componentTransformers = components
    .map(({ transformer }) => removePlaceholdersFromMatch(addComponentPatterns(transformer)))
    .map((transformer) => (syntax ? matchSyntaxSource(transformer) : transformer))
    .map((transformer) => expandJoinedLines(transformer))
    .map((transformer) => keepComponentFormat(transformer, getFormatExportNode));

  const syntaxTransformers = syntax ? [createSyntaxTransformer(syntax)] : [];
  // A syntax with math also locks math as it’s typed
  const mathTransformers = math ? [MATH_SHORTCUT] : [];

  // A configured syntax reads Liquid-like code itself. Math alone isn’t one
  const liquidTransformers =
    isCodeEditor || getLinkSyntax(syntax) ? [] : [RAW_LIQUID_LINK, RAW_LIQUID_CODE];

  // Like HTML blocks, MDX has none
  const { hasHtml: hasIndentedCode = true } = /** @type {BuiltinSyntax} */ (syntax ?? {});

  return [
    ...componentTransformers,
    ...syntaxTransformers,
    ...mathTransformers,
    // Raw HTML comes before the editor’s own syntax, so a line of an HTML block that starts like a
    // link, for example, is still raw HTML. Only an editor component takes precedence
    ...(isCodeEditor ? [] : [RAW_NOTE_FENCE, RAW_ADDRESS, RAW_HTML, UNREAD_MARKERS]),
    ...liquidTransformers,
    ...(isCodeEditor || enabledButtons.includes('code') ? [] : [RAW_CODE_SPAN]),
    // Before the lists, as a rule like `* * *` starts like an item
    ...(hasBlockSyntax ? [HR] : []),
    ...pickForButtons(TRANSFORMER_MAP, enabledButtons),
    ...(isCodeEditor ? [CODE] : []),
    // Horizontal rules and tables are always supported in Markdown; see `createEditorExtension()`
    ...(hasBlockSyntax
      ? [
          // A table cell can only have inline content, so only the components with a text match
          // transformer can be used there
          createTableTransformer(
            /** @type {TextMatchTransformer[]} */ (
              [...componentTransformers, ...syntaxTransformers].filter(
                ({ type }) => type === 'text-match',
              )
            ),
            liquidTransformers,
          ),
        ]
      : []),
    // Last, so the syntax of the editor’s own comes first
    ...(isCodeEditor
      ? []
      : hasIndentedCode
        ? [RAW_SYNTAX, NESTED_RAW_SYNTAX]
        : [INDENTED_RAW_SYNTAX]),
  ];
};

/**
 * Register the Lexical listeners for the enabled features.
 * @param {LexicalEditor} editor Editor instance.
 * @param {EditorSetup} setup Editor setup.
 * @param {Transformer[]} enabledTransformers Enabled Markdown transformers.
 * @param {Required<InitEditorOptions>} options Options.
 * @returns {{ flush: () => void, unregister: () => void }} Function to export the value right
 * away, and function to unregister them all.
 */
const registerEditorListeners = (
  editor,
  {
    enabledButtons,
    useMarkdownShortcuts,
    isCodeEditor,
    defaultLanguage,
    format,
    syntax,
    math,
    multiline,
    hasCodeBlock,
    hasTable,
    hasLink,
  },
  enabledTransformers,
  { onExport, onPaste },
) => {
  // The order matters, as listeners with the same priority are called in the registration order
  const unregisterFeatures = mergeUnregisters(
    registerRichText(editor),
    registerDragonSupport(editor),
    // Cap the undo stack, as each entry holds a snapshot of the whole document
    registerHistory(
      editor,
      createEmptyHistoryState(),
      1000,
      undefined,
      undefined,
      HISTORY_MAX_DEPTH,
    ),
    isCodeEditor ? registerCodeEditorCommands(editor, defaultLanguage) : undefined,
    multiline || isCodeEditor ? undefined : registerSingleLine(editor),
    useMarkdownShortcuts
      ? syntax
        ? registerSyntaxShortcuts(editor, enabledTransformers, math ? $isTypingMath : undefined)
        : registerMarkdownShortcuts(editor, enabledTransformers)
      : undefined,
    hasCodeBlock
      ? registerCodeHighlighting(editor, {
          ...shikiTokenizer,
          defaultLanguage,
          defaultTheme: getCodeTheme(),
        })
      : undefined,
    hasCodeBlock ? observeCodeTheme(editor) : undefined,
    hasLink ? registerLinkCommands(editor) : undefined,
    hasTable
      ? editor.registerNodeTransform(TableNode, (table) => {
          $ensureParagraphAfterTable(table);

          // A Markdown table always has a single header row on top, while an HTML table can have
          // any number of them, as well as a header column
          if (format !== 'html') {
            $normalizeTableHeaders(table);
          }
        })
      : undefined,
    syntax ? registerSyntaxEditing(editor, { multiline }) : undefined,
    math ? registerMathEditing(editor, { multiline }) : undefined,
    registerListCommands(editor, enabledButtons),
    isCodeEditor ? undefined : registerGuards(editor, { format, enabledButtons }),
    // Raw syntax is only exported to Markdown
    format !== 'html' && enabledTransformers.includes(RAW_LIQUID_LINK)
      ? registerLiquidLinkEditing(editor)
      : undefined,
    registerStyleGuard(editor),
  );

  const valueExport = registerValueExport(editor, enabledTransformers, format, onExport);

  const unregisterInput = mergeUnregisters(
    registerTabIndentation(editor),
    isCodeEditor ? undefined : registerPasteAsMarkdown(editor, enabledTransformers, onPaste),
  );

  return {
    flush: valueExport.flush,
    unregister: mergeUnregisters(unregisterFeatures, valueExport.unregister, unregisterInput),
  };
};

/**
 * Initialize the Lexical editor.
 * @param {Partial<TextEditorConfig>} config Editor configuration.
 * @param {InitEditorOptions} [options] Options.
 * @returns {InitEditorResult} Editor instance and cleanup.
 */
export const initEditor = (config, { onExport = () => {}, onPaste = () => {} } = {}) => {
  const setup = getEditorSetup(normalizeConfig(config));
  const enabledTransformers = getEnabledTransformers(setup);
  const editor = buildEditorFromExtensions(createEditorExtension(setup));

  // Let the HTML import tell the elements the components import
  editorComponents.set(editor, setup.components);

  // Let the syntax nodes read tags the way the editor does
  if (setup.syntax) {
    editorSyntaxes.set(editor, setup.syntax);
  }

  const { flush, unregister } = registerEditorListeners(editor, setup, enabledTransformers, {
    onExport,
    onPaste,
  });

  return {
    editor,
    enabledTransformers,
    flush,
    /**
     * Remove all registered Lexical listeners.
     */
    dispose: () => {
      unregister();
      editor.dispose();
    },
  };
};
