<!--
  @component
  A rich text editor based on Lexical.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { setContext, untrack } from 'svelte';
  import Alert from '../alert/alert.svelte';
  import { getTextBoxLabelAttrs } from '../../services/label.js';
  import TextArea from '../text-field/text-area.svelte';
  import Toast from '../toast/toast.svelte';
  import { getEditorSetup } from './config.js';
  import { DEFAULT_BUTTON_TYPES } from './constants.js';
  import { attachFullscreen } from './editing/fullscreen.svelte.js';
  import EmojiAutocomplete from './widgets/emoji-autocomplete.svelte';
  import FloatingLinkEditor from './widgets/floating-link-editor.svelte';
  import LexicalRoot from './lexical-root.svelte';
  import HeldChangeMessage from './widgets/held-change-message.svelte';
  import BlockHandle from './widgets/block-handle.svelte';
  import TableCellMenuButton from './widgets/table-cell-menu-button.svelte';
  import { registerRawTextSelection, registerRawTextSingleLine } from './editing/raw-text-area.js';
  import { createSourceHighlighter } from './shiki/source-highlight.svelte.js';
  import { createEditorStore, syncEditorProps } from './store.svelte.js';
  import { insertComponentInstances, refocusEditor } from './toolbar/actions.js';
  import TextEditorToolbar from './toolbar/text-editor-toolbar.svelte';

  /**
   * @import {
   * EditorCommonProps,
   * FormFieldStateProps,
   * LinkSuggestion,
   * TextEditorComponent,
   * TextEditorMathRequest,
   * TextEditorMode,
   * TextEditorNodeType,
   * TextEditorToolbarMenu,
   * TextEditorSyntax,
   * TextEditorValueFormat,
   * WidgetStateProps,
   * } from '#lib/typedefs.js';
   * @import { NormalizedEditorConfig } from './config.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [value] Input value in the {@link format}. A value set from outside
   * is kept as is until the user changes the content, although the rich text editor writes Markdown
   * or HTML in its own style, such as `_text_` for `*text*` or `<strong>` for `<b>`.
   * @property {TextEditorValueFormat} [format] Format of the {@link value}: `markdown`, `mdx`
   * or `html`. With `mdx`, the MDX syntax, like a JSX tag or an expression, is shown as source that
   * can be removed but not edited in the rich text mode, and is kept as is, while any text that
   * looks like it is escaped. Markdown with MDX syntax that can’t be read can only be edited in the
   * plain text mode.
   * With `html`, the plain text mode shows the HTML source, and editor components have to
   * implement `importDOM` and `exportDOM` for their nodes. HTML with an element the editor cannot
   * handle, like `<img>`, can only be edited in the plain text mode. Attributes not used by the
   * editor, like `class`, are dropped once the content is changed in the rich text mode.
   * @property {TextEditorSyntax} [syntax] Syntax of a template language, like Liquid, to keep
   * intact in the `markdown` format, as `mdx` does for MDX: its tags, expressions and statements
   * are locked, exported as they were, and any text that looks like them is escaped.
   * @property {boolean} [math] Whether the `markdown` or `mdx` value has TeX math between dollar
   * signs, `$…$` or `$$…$$`, to keep intact: it’s locked in the rich text mode and exported as it
   * was. As in Pandoc, amounts of money like `$5 and $10` are not math. An escaped `\$` stays
   * escaped.
   * @property {(equation: TextEditorMathRequest) => Promise<string | undefined>} [editMath]
   * Function that lets the user write or change an equation, like in a dialog, for use with `math`.
   * It adds an Insert Equation button to the toolbar, and is also called when an equation in the
   * rich text editor is clicked. Return the new source, delimiters included, like `$x^2$`, an empty
   * string to remove the equation, or `undefined` to leave things as they are. The source is kept
   * as is, so check that it’s read as math, like with `findSyntaxTokens` and `mathSyntax`. Like
   * the other options, it’s only read when the editor is created.
   * @property {boolean} [pending] Whether the user has changed the content, and the editor has yet
   * to update {@link value}, which it does a moment later. That takes a pause in typing if the
   * content is long and has code to check, which is also the case while the user fixes the source
   * of a {@link heldValue}. Bind it to wait for the change before reading the value, for example to
   * save it. Read-only.
   * @property {string} [heldValue] Markdown or HTML with a change that is held back, as it would
   * make something run that was inert before, like a script in code. The editor shows a message,
   * and {@link value} stays as it was until the user has fixed the source or agreed to the change.
   * Bind it and treat the value as invalid as long as it’s set, or saving it would leave out the
   * change. It’s kept when the editor is removed: give it to a new editor along with the value to
   * go on with the change, but never save it. Set it to `undefined` to drop the change, for example
   * when the user reverts the field. Setting another {@link value} drops it as well, unless a new
   * held value is set at the same time, like when the editor is reused for another field. One given
   * to an editor is checked again: if it turns out safe, it moves to the value on its own, but not
   * while the editor is disabled or read-only. Both can still be updated right after the editor is
   * removed, with what was just typed.
   * @property {'ltr' | 'rtl' | 'auto'} [dir] The `dir` attribute on the editable text box, both
   * the rich text editor and the `<textarea>` element of the plain text mode.
   * @property {TextEditorMode[]} [modes] Enabled modes.
   * @property {TextEditorNodeType[]} [buttons] Enabled buttons. All the inline and block level
   * buttons by default, except the HTML-only `underline`.
   * @property {TextEditorComponent[]} [components] Editor components.
   * @property {TextEditorToolbarMenu[]} [menus] Custom menus on the toolbar, placed before the
   * Insert menu in the given order. An item listed in a menu is moved there from its usual place.
   * Only the enabled {@link buttons} and {@link components} can be listed; block buttons and
   * `align` can’t be moved. Like the other options, it’s only read when the editor is created.
   * @property {boolean} [multiline] Whether the content can span multiple paragraphs and lines.
   * With `false`, the content is kept in a single paragraph: the Enter key does nothing, and the
   * paragraphs and lines of pasted or imported content are joined with spaces. Only the inline
   * buttons and the editor components with a text match transformer are enabled then, horizontal
   * rules and tables in Markdown are kept as text, and the HTML format has no plain text mode.
   * @property {boolean} [minimal] Whether to make the editor compact: it starts with the height of
   * a single line, like a single-line editor, and stops growing at 240 pixels, scrolling the
   * content beyond that.
   * @property {boolean} [useMarkdownShortcuts] Whether to enable Markdown keyboard shortcuts in the
   * rich text editor.
   * @property {boolean} [useEmojiAutocomplete] Whether to autocomplete emojis when the user
   * types a shortcode, like `:smi`.
   * @property {(query: string) => LinkSuggestion[]} [getLinkSuggestions] Function to get the
   * destinations to suggest while the user enters the URL of a link, such as the pages of the site,
   * in the order to show them. It’s called with what the user has typed, which is empty until they
   * do, and returns the matching ones, limited to a number that can be listed at once. Like the
   * other options, it’s only read when the editor is created.
   */

  /**
   * @type {EditorCommonProps & WidgetStateProps & FormFieldStateProps & Props &
   * Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(''),
    pending = $bindable(false),
    heldValue = $bindable(undefined),
    format = 'markdown',
    syntax = undefined,
    math = false,
    editMath = undefined,
    flex = false,
    dir = undefined,
    modes = ['rich-text', 'plain-text'],
    buttons = [...DEFAULT_BUTTON_TYPES],
    components = [],
    menus = [],
    multiline = true,
    minimal = false,
    useMarkdownShortcuts = true,
    useEmojiAutocomplete = true,
    getLinkSuggestions = undefined,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    ariaLabel = undefined,
    ariaLabelledby = undefined,
    ariaDescribedby = undefined,
    'aria-label': ariaLabelAttr = undefined,
    'aria-labelledby': ariaLabelledbyAttr = undefined,
    'aria-describedby': ariaDescribedbyAttr = undefined,
    // Not rendered, but kept out of `restProps`, which go on the wrapper element
    children: _children,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * Labelling attributes for the editable text box. They’re pulled out of `restProps` because the
   * rest goes on the presentational wrapper, where ARIA would ignore them.
   */
  const labelAttrs = $derived(
    getTextBoxLabelAttrs({
      ariaLabel,
      ariaLabelledby,
      ariaDescribedby,
      props: {
        'aria-label': ariaLabelAttr,
        'aria-labelledby': ariaLabelledbyAttr,
        'aria-describedby': ariaDescribedbyAttr,
      },
    }),
  );

  /** Whether the user can change the content, which the widgets below are only shown for. */
  const editable = $derived(!disabled && !readonly);

  const editorStore = createEditorStore();

  // svelte-ignore state_referenced_locally
  editorStore.config = {
    ...editorStore.config,
    modes,
    enabledButtons: buttons,
    components,
    menus,
    multiline,
    useMarkdownShortcuts,
    useEmojiAutocomplete,
    getLinkSuggestions,
    format,
    syntax,
    math,
    editMath,
  };

  setContext('editorStore', editorStore);

  const heldChangeMessageId = `${editorStore.editorId}-held-change`;

  /** Features derived from the editor configuration, which the store holds normalized. */
  const setup = $derived(
    getEditorSetup(/** @type {NormalizedEditorConfig} */ (editorStore.config)),
  );

  /**
   * Whether top-level blocks can be moved with a handle, which there is a gutter for. A single-line
   * or minimal editor is for short text, which it would only get in the way of.
   */
  const hasBlockHandle = $derived(multiline && !minimal);

  const usePlainText = $derived(!editorStore.useRichText && !hidden);
  /**
   * The `dir` attribute on the `<textarea>` of the plain text mode. The rich text mode keeps the
   * hidden `<textarea>` in sync with the editor, setting its value on every change, and the browser
   * resolves `dir="auto"` over the whole value each time it’s set, which makes typing in a long
   * document slow. As nobody sees the `<textarea>` meanwhile, it only gets `auto` once it’s shown.
   */
  const textAreaDir = $derived(dir === 'auto' && editorStore.useRichText ? undefined : dir);

  /** Language of the source shown in the plain text mode. */
  // svelte-ignore state_referenced_locally
  const sourceLanguage = format === 'html' ? 'html' : 'markdown';

  /** Highlighter of the Markdown or HTML source shown in the plain text mode. */
  const highlightSource = createSourceHighlighter({
    language: sourceLanguage,
    /**
     * Check if the plain text mode is shown.
     * @returns {boolean} Result.
     */
    isActive: () => usePlainText,
    /**
     * Get the Markdown or HTML source.
     * @returns {string} Source.
     */
    getSource: () => editorStore.sourceValue,
  });

  $effect(() => {
    // Keep the block type of the selection up to date in the plain text mode, so the toolbar can
    // reflect it like in the rich text mode
    const { textArea, useRichText } = editorStore;

    if (!textArea || useRichText) {
      return undefined;
    }

    return untrack(() =>
      registerRawTextSelection(
        textArea,
        (blockType) => {
          editorStore.selection = { blockNodeKey: null, blockType, inlineTypes: [] };
        },
        {
          /**
           * Tell whether the task list button is enabled. It’s read on every change rather than
           * once, so a change to the buttons is followed.
           * @returns {boolean} Result.
           */
          hasTaskList: () => setup.hasTaskList,
        },
      ),
    );
  });

  $effect(() => {
    const { textArea } = editorStore;

    if (!textArea || multiline) {
      return undefined;
    }

    return registerRawTextSingleLine(textArea);
  });

  /**
   * Insert new instances of the given editor component at the caret, in the mode the editor is in:
   * their nodes in the rich text mode, or their Markdown in the plain text mode. While the editor
   * doesn’t have the focus, for example while a dialog has it, they go where the caret was when the
   * editor lost the focus. Use it to insert content the editor can’t create on its own, like images
   * selected in a dialog that a component’s `onInsert` function opens, or dropped onto the editor.
   * Call it on the component instance, bound with `bind:this`. Nothing is inserted while the editor
   * is disabled or read-only, or in the plain text mode with the `html` format, whose source is
   * HTML rather than Markdown. With an empty `propsList`, nothing happens, not even a focus change.
   * @param {TextEditorComponent} component Editor component, one of {@link components}.
   * @param {Record<string, any>[]} propsList Properties of the instances, one item per instance.
   * @param {object} [options] Options.
   * @param {boolean} [options.block] Whether to insert each instance as a separate block: followed
   * by a new paragraph in the rich text mode, or surrounded by blank lines in the plain text mode.
   * By default, only a block component is, while an inline one stays within the text.
   * @param {boolean} [options.focus] Whether to move the focus back to the editor, for example from
   * the dialog the instances were chosen in. By default, the focus is left to the new nodes in the
   * rich text mode, while the plain text mode always focuses the `<textarea>`.
   * @returns {Promise<void>} Nothing.
   */
  export const insertComponent = async (component, propsList, { block, focus } = {}) => {
    // Lexical applies an update even while the editor isn’t editable
    if (editable && propsList.length) {
      await insertComponentInstances(editorStore, component, propsList, { block, focus });
    }
  };

  /**
   * Move the focus to the editor shown: the rich text editor, where the caret was, or the
   * `<textarea>` of the plain text mode. Use it, for example, once a dialog opened by a component’s
   * `onInsert` function has been cancelled. Call it on the component instance, bound with
   * `bind:this`.
   * @returns {Promise<void>} Nothing.
   */
  export const focus = async () => {
    await refocusEditor(editorStore);
  };

  /** Whether the editor can fill the page. */
  const canFullscreen = $derived(multiline && !minimal);

  // An open non-modal `<dialog>` is just a box, until it’s shown as a modal in fullscreen mode.
  // Until then, it’s an unnamed `group`, which screen readers pass over: Chromium ignores `none`
  // and `presentation` on a dialog, and `generic` isn’t a role authors can set
  const dialogAttrs = $derived.by(() => {
    if (!editorStore.fullscreen) {
      return { role: 'group', 'aria-label': undefined, 'aria-labelledby': undefined };
    }

    const { 'aria-label': label, 'aria-labelledby': labelledBy } = labelAttrs;

    return {
      role: undefined,
      'aria-label': label ?? (labelledBy ? undefined : _('_sui.text_editor.text_editor')),
      'aria-labelledby': labelledBy,
    };
  });

  // Leave fullscreen mode if the editor is hidden or can’t fill the page any more
  $effect(() => {
    if (hidden || !canFullscreen) {
      editorStore.fullscreen = false;
    }
  });

  // Check a change held back earlier, which may turn out safe, once the user can edit it
  $effect(() => {
    if (editable && editorStore.initialized && editorStore.heldChange) {
      untrack(() => {
        editorStore.recheckHeldChange();
      });
    }
  });

  syncEditorProps(editorStore, {
    /**
     * Pass the value to the editor.
     * @returns {string} Value.
     */
    getInputValue: () => value,
    /**
     * Update the value with the editor’s.
     * @param {string} newValue New value.
     */
    setValue: (newValue) => {
      if (value !== newValue) {
        value = newValue;
      }
    },
    /**
     * Update the `pending` prop.
     * @param {boolean} newValue New value.
     */
    setPending: (newValue) => {
      pending = newValue;
    },
    /**
     * Get the `heldValue` prop.
     * @returns {string | undefined} Held value.
     */
    getHeldValue: () => heldValue,
    /**
     * Update the `heldValue` prop.
     * @param {string | undefined} newValue New value.
     */
    setHeldValue: (newValue) => {
      heldValue = newValue;
    },
  });
</script>

<dialog
  {...restProps}
  {...dialogAttrs}
  open
  class={[
    'sui text-editor',
    { flex, 'single-line': !multiline, minimal, 'has-block-handle': hasBlockHandle },
  ]}
  {hidden}
  style:--sui-text-editor-toolbar-height="{editorStore.toolbarHeight}px"
  style:--sui-text-editor-message-height="{editorStore.messageHeight}px"
  {@attach attachFullscreen(editorStore)}
>
  <TextEditorToolbar {disabled} {readonly} {canFullscreen} />
  {#if editorStore.heldChange && !hidden}
    <HeldChangeMessage id={heldChangeMessageId} {editable} />
  {/if}
  <LexicalRoot
    {...labelAttrs}
    {dir}
    hidden={!editorStore.useRichText || hidden}
    {disabled}
    {readonly}
    {required}
    invalid={invalid || !!editorStore.heldChange}
    aria-errormessage={editorStore.heldChange ? heldChangeMessageId : undefined}
  />
  <TextArea
    {...labelAttrs}
    bind:element={editorStore.textArea}
    id="{editorStore.editorId}-plain-text"
    autoResize={true}
    rows={multiline ? undefined : 1}
    aria-multiline={multiline ? undefined : false}
    bind:value={editorStore.sourceValue}
    {useEmojiAutocomplete}
    highlight={highlightSource}
    {flex}
    dir={textAreaDir}
    hidden={editorStore.useRichText || hidden}
    {disabled}
    {readonly}
    {required}
    invalid={invalid || !!editorStore.heldChange}
    aria-errormessage={editorStore.heldChange ? heldChangeMessageId : undefined}
  />
  {#if editorStore.config.useEmojiAutocomplete && editable}
    <EmojiAutocomplete />
  {/if}
  {#if hasBlockHandle && editable}
    <BlockHandle />
  {/if}
  {#if setup.hasLink && editable}
    <FloatingLinkEditor />
  {/if}
  {#if setup.hasTable && editable}
    <TableCellMenuButton />
  {/if}
</dialog>

{#if editorStore.showConverterError}
  <Toast bind:show={editorStore.showConverterError}>
    <Alert status="error">{_('_sui.text_editor.converter_error')}</Alert>
  </Toast>
{/if}

<style lang="scss">
  @use '../../styles/mixins';

  .text-editor {
    // The button on the selected table cell is positioned against this
    position: relative;
    // Undo the default styles of a `<dialog>`
    inset: auto;
    margin: var(--sui-focus-ring-width);
    border: 0;
    padding: 0;
    width: calc(100% - var(--sui-focus-ring-width) * 2);
    height: auto;
    max-width: none;
    max-height: none;
    overflow: visible;
    color: inherit;
    background: transparent;

    // Not in fullscreen mode, where the editor is a flex container, so the content can be scrolled
    &.flex:not([hidden], :modal) {
      display: block; // Avoid Tailwind .flex class collisions
    }

    // Fill the page. The toolbar stays where it is, and only the content scrolls
    &:modal {
      position: fixed;
      inset: 0;
      display: flex;
      flex-direction: column;
      // Override the styles an app gives the editor on the page, like negative margins
      margin: 0 !important;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
        env(safe-area-inset-left);
      width: 100dvw !important;
      height: 100dvh;
      max-width: none;
      max-height: none;
      overflow: hidden;
      color: var(--sui-color-text);
      background-color: var(--sui-color-background);
      --sui-text-editor-toolbar-top: 0px;
      // Keep a comfortable line length
      --sui-text-editor-fullscreen-padding: max(16px, calc((100% - 960px) / 2));

      &::backdrop {
        background: transparent;
      }

      :global {
        > .wrapper > [role='toolbar'] {
          position: relative;
          border-width: 0 0 1px;
          border-radius: 0;
        }

        > .lexical-root,
        > .text-area:not([hidden]) {
          flex: 1;
          min-height: 0;
        }

        // The text box of either mode, which fills the rest of the page
        > .lexical-root,
        > .text-area:not([hidden]) > :is(textarea, .clone) {
          overflow: auto;
          border-width: 0;
          border-radius: 0 !important;
          // The editor is all there is on the page, so it needs no focus ring
          outline: 0;
          padding-block: 24px;
          padding-inline: var(--sui-text-editor-fullscreen-padding);
        }

        > .lexical-root {
          // A focused element gets a `z-index`, which applies to a flex item, and would hide the
          // button on the selected table cell behind the editor
          z-index: auto;
          // This is the scroll container of nested editors, so their sticky toolbars stick to its
          // top
          --sui-text-editor-inner-toolbar-top: 0px;
        }

        > .text-area:not([hidden]) {
          grid-template-rows: minmax(0, 1fr);

          > :is(textarea, .clone) {
            height: 100%;
            max-height: none;
            min-height: 0;
            resize: none;
            // Reserve the room for the scrollbar, so the highlighted clone wraps the lines at the
            // same place
            scrollbar-gutter: stable;
          }
        }
      }
    }

    // A nested editor can’t fill the page on its own; the outer one can
    :global(.sui.text-editor .fullscreen-toggle) {
      display: none;
    }

    // The rules below only apply to the editor’s own boxes, not to those of the editors and fields
    // nested in its editor components, hence the child combinators

    // Fit a single line of text, rather than the room a multiline editor starts with
    &:is(.single-line, .minimal) {
      :global {
        > .lexical-root,
        > .text-area > :is(textarea, .clone) {
          min-height: 0;
        }
      }
    }

    // Room for the block handle at the start of each line
    &.has-block-handle > :global(.lexical-root) {
      padding-inline-start: 32px;
    }

    &.has-block-handle:modal > :global(.lexical-root) {
      padding-inline-start: max(32px, var(--sui-text-editor-fullscreen-padding));
    }

    // Keep a block moved with the keyboard out from under the sticky toolbar
    &.has-block-handle > :global(.lexical-root > *) {
      --toolbar-end: calc(
        var(--sui-text-editor-toolbar-top, 0px) + var(--sui-text-editor-toolbar-height, 0px)
      );

      scroll-margin-top: calc(var(--toolbar-end) + var(--sui-text-editor-message-height, 0px));
    }

    // The toolbar doesn’t cover anything in fullscreen mode
    &.has-block-handle:modal > :global(.lexical-root > *) {
      scroll-margin-top: 0;
    }

    &.minimal {
      :global {
        // Stop growing at a certain height, and scroll the content beyond it. The highlighted
        // clone of the plain text mode is capped too, so it doesn’t make the box taller, and
        // scrolls along
        > .lexical-root,
        > .text-area > :is(textarea, .clone) {
          max-height: 240px;
        }

        > .lexical-root,
        > .text-area > textarea {
          overflow: auto;
        }

        // The editor is the scroll container of nested editors now, so their sticky toolbars stick
        // to its top rather than below this editor’s toolbar
        > .lexical-root {
          --sui-text-editor-inner-toolbar-top: 0px;
        }

        // Reserve the room for the scrollbar the `<textarea>` gets once it’s capped, so the
        // highlighted clone wraps the lines at the same place
        > .text-area > :is(textarea, .clone) {
          scrollbar-gutter: stable;
        }
      }
    }

    :global {
      .sui.text-area {
        margin: 0 !important;
        width: 100% !important;
        min-width: auto;

        textarea {
          border-start-start-radius: 0 !important;
          border-start-end-radius: 0 !important;
          border-end-start-radius: var(--sui-textbox-border-radius) !important;
          border-end-end-radius: var(--sui-textbox-border-radius) !important;
          // Draw the focus ring inside the box, like the rich text editor does, as the toolbar
          // right above would cover its top edge otherwise. It’s set while not focused too, so
          // the ring doesn’t slide into place as the `<textarea>` transitions all its properties
          outline-offset: calc(var(--sui-focus-ring-width) * -1);
        }
      }
    }

    @include mixins.nestable-editor;
  }
</style>
