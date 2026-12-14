<!--
  @component
  A multi-line text field based on the HTML `<textarea>` element, providing the auto-resize support.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/textarea
  @see https://w3c.github.io/aria/#textbox
  @see https://css-tricks.com/the-cleanest-trick-for-autogrowing-textareas/
-->
<script>
  import { getLabelAboveText, getWidgetStateAttrs } from '../../services/label.js';
  import LabelAbove from '../util/label-above.svelte';
  import EmojiAutocomplete from './emoji-autocomplete.svelte';
  import { getHighlightedTokens } from './text-area.js';

  /**
   * @import {
   * CommonEventHandlers,
   * ContainerProps,
   * FormFieldStateProps,
   * HighlightedToken,
   * InputEventHandlers,
   * LabelAboveProps,
   * WidgetStateProps,
   * } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [value] Input value.
   * @property {HTMLTextAreaElement} [element] A reference to the `<textarea>` element.
   * @property {boolean} [flex] Make the text input container flexible.
   * @property {'ltr' | 'rtl' | 'auto'} [dir] The `dir` attribute on the `<textarea>` element.
   * @property {string} [name] The `name` attribute on the `<textarea>` element.
   * @property {boolean} [autoResize] Whether to automatically resize the `<textarea>` based on the
   * content.
   * @property {boolean} [useEmojiAutocomplete] Whether to autocomplete emojis when the user
   * types a shortcode, like `:smi`.
   * @property {(value: string) => HighlightedToken[][] | undefined} [highlight] Function to
   * tokenize the value for syntax highlighting, returning one array of tokens per line, or
   * `undefined` to show the text as is, for example while a grammar is still loading. The tokens
   * are painted behind the text, which is made transparent, so the `<textarea>` keeps working as
   * usual. Only styles that keep the text width can be applied, so the glyphs stay aligned.
   */

  /**
   * @type {LabelAboveProps & CommonEventHandlers & InputEventHandlers & ContainerProps &
   * WidgetStateProps & FormFieldStateProps & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(''),
    element: boundElement = $bindable(),
    flex = false,
    dir = undefined,
    name = undefined,
    autoResize = false,
    useEmojiAutocomplete = false,
    highlight = undefined,
    class: className,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    showLabelAbove = false,
    children,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * A reference to the `<textarea>` element. It’s kept apart from the bindable `element` prop,
   * which Svelte resets whenever the props spread onto this component change, unless the consumer
   * binds it.
   * @type {HTMLTextAreaElement | undefined}
   */
  let element = $state.raw();

  const uid = $props.id();
  /** ID of the `<textarea>` element, which the label above it points to. */
  const textareaId = $derived(restProps.id ?? `${uid}-textarea`);
  /** Label shown above the field with `showLabelAbove`. */
  const labelAbove = $derived(getLabelAboveText({ showLabelAbove, props: restProps }));

  /**
   * Placeholder shown while the value is empty, which the auto-resized height has to fit as well,
   * so a long or multi-line one isn’t cut off.
   * @type {string | undefined}
   */
  const placeholder = $derived(restProps.placeholder);
  /**
   * Content for the clone element used to measure the auto-resized height: the value, or the
   * placeholder while the value is empty. A trailing line break is added because browsers don’t
   * render the last empty line, which would otherwise make the clone one line shorter than the
   * `<textarea>`.
   * @type {string}
   */
  const cloneValue = $derived(`${value || placeholder || ''}\n`);
  /**
   * Syntax-highlighted tokens of the value, flattened with line breaks in between, plus a trailing
   * one like {@link cloneValue}. They’re only used when they add up to the value exactly, since
   * stale tokens would show text different from what’s being edited. An empty value has nothing to
   * highlight, so an auto-resized `<textarea>` showing a placeholder is measured with the plain
   * clone, which holds the placeholder.
   * @type {HighlightedToken[] | undefined}
   */
  const highlightedTokens = $derived(
    autoResize && !value && placeholder ? undefined : getHighlightedTokens(value, highlight),
  );
  /** A reference to the clone element. */
  let cloneElement = $state();

  $effect(() => {
    // Keep the highlighted text scrolled along with the `<textarea>`, which can also scroll when
    // it’s auto-resized, if its height is capped with `max-height`
    if (!element || !cloneElement) {
      return undefined;
    }

    const textarea = element;
    const clone = cloneElement;

    /**
     * Sync the scroll position.
     */
    const onScroll = () => {
      clone.scrollTop = textarea.scrollTop;
      clone.scrollLeft = textarea.scrollLeft;
    };

    onScroll();
    textarea.addEventListener('scroll', onScroll);

    return () => {
      textarea.removeEventListener('scroll', onScroll);
    };
  });
</script>

<div
  role="none"
  class="sui text-area {className}"
  class:flex
  class:disabled
  class:readonly
  class:highlighted={!!highlightedTokens}
  class:has-label-above={!!labelAbove}
  {hidden}
>
  {#if labelAbove}
    <LabelAbove label={labelAbove} for={textareaId} />
  {/if}
  <textarea
    bind:this={
      () => element,
      (el) => {
        element = el;
        boundElement = el;
      }
    }
    {...restProps}
    id={textareaId}
    {dir}
    {name}
    bind:value
    disabled={disabled || undefined}
    readonly={readonly || undefined}
    {...getWidgetStateAttrs({ hidden, disabled, readonly, required, invalid })}
    class:auto-resize={autoResize}></textarea>
  {#if highlightedTokens}
    <!-- Line breaks are only allowed within tags, as any whitespace would end up in the text -->
    <!-- prettier-ignore -->
    <div
      bind:this={cloneElement}
      class="clone"
      class:auto-resize={autoResize}
      aria-hidden="true"
      {dir}
    >{#each highlightedTokens as token, index (index)}<span
          style:color={token.color}
          class:bold={token.bold}
          class:underline={token.underline}
          class:strikethrough={token.strikethrough}
        >{token.content}</span
      >{/each}</div>
  {:else if autoResize}
    <div class="clone auto-resize" aria-hidden="true" {dir}>{cloneValue}</div>
  {/if}
  {#if useEmojiAutocomplete && !disabled && !readonly}
    <EmojiAutocomplete {element} />
  {/if}
</div>

<style lang="scss">
  @use '../../styles/mixins';

  .text-area {
    position: relative;
    display: inline-grid;
    margin: var(--sui-focus-ring-width);
    min-width: var(--sui-textbox-multiline-min-width);

    &[hidden] {
      display: none;
    }

    @include mixins.flex-stretch(inline-grid);

    // The field and its clone move down a row, below the label
    &.has-label-above :is(textarea, .clone) {
      grid-row: 2;
    }
  }

  :is(textarea, .clone) {
    grid-area: 1 / 1 / 2 / 2;
    display: block;
    margin: 0;
    width: 100%;
    min-height: 8em;

    @include mixins.textbox(multiline);

    &.resizing {
      transition-duration: 0ms;
    }

    // `:read-only` also matches the clone `<div>`
    &:is(:disabled, :read-only):not(.clone) {
      background-color: var(--sui-disabled-background-color);
    }
  }

  textarea {
    resize: vertical;

    &.auto-resize {
      overflow: hidden;
      resize: none;
    }
  }

  .clone {
    overflow: hidden;
    visibility: hidden;
    // Follow the `<textarea>` immediately, even if smooth scrolling is enabled
    scroll-behavior: auto;

    &:not(.auto-resize) {
      position: absolute;
      inset: 0;
      min-height: 0;
    }
  }

  // Paint the highlighted clone behind the `<textarea>`, whose own text becomes transparent but
  // still takes the caret and the selection
  .highlighted {
    textarea {
      z-index: 1;
      caret-color: var(--sui-textbox-foreground-color);

      // Override the base styles, including the focused and disabled ones
      color: transparent !important;
      background-color: transparent !important;

      &:not(.auto-resize) {
        scrollbar-gutter: stable;
      }

      &::placeholder {
        color: var(--sui-textbox-placeholder-foreground-color, var(--sui-textbox-foreground-color));
        opacity: var(--sui-textbox-placeholder-opacity, 1);
      }
    }

    .clone {
      visibility: visible;
      pointer-events: none;

      .bold {
        -webkit-text-stroke: 0.03em currentColor;
      }

      .underline {
        text-decoration-line: underline;
      }

      .strikethrough {
        text-decoration-line: line-through;
      }

      .underline.strikethrough {
        text-decoration-line: underline line-through;
      }

      &:not(.auto-resize) {
        scrollbar-gutter: stable;
      }
    }

    &:focus-within .clone {
      color: var(--sui-textbox-foreground-color-focus, var(--sui-textbox-foreground-color));
      background-color: var(
        --sui-textbox-background-color-focus,
        var(--sui-textbox-background-color)
      );
    }

    &:is(.disabled, .readonly) .clone {
      background-color: var(--sui-disabled-background-color);
    }
  }

  textarea,
  .clone {
    white-space: pre-wrap;
    word-break: normal;
    overflow-wrap: anywhere;
  }
</style>
