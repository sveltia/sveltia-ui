<!--
  @component
  The equivalent of the HTML `<input type="search">` element. It comes with a magnifier icon and
  clear button.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/search
  @see https://w3c.github.io/aria/#search
-->

<script>
  import { _ } from '@sveltia/i18n';
  import Button from '../button/button.svelte';
  import Icon from '../icon/icon.svelte';
  import { keepValue } from './keep-value.svelte.js';
  import TextInput from './text-input.svelte';

  /**
   * @import { Snippet } from 'svelte';
   * @import { CommonEventHandlers, InputEventHandlers, TextInputProps } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [value] Input value.
   * @property {Snippet} [searchIcon] Search icon slot content.
   * @property {Snippet} [closeIcon] Close icon slot content.
   * @property {() => void} [onClear] Callback invoked when the clear button is clicked.
   */

  /**
   * @type {TextInputProps & CommonEventHandlers & InputEventHandlers & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(),
    value: passedValue,
    flex = false,
    class: className,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    // Not supported, as the search icon takes the place of a label, but kept out of `restProps` so
    // the inner `<TextInput>` doesn’t show one inside the search bar
    showLabelAbove,
    children,
    searchIcon,
    closeIcon,
    onClear,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const entered = keepValue({
    /* eslint-disable jsdoc/require-jsdoc */
    passed: () => passedValue,
    get: () => value,
    set: (newValue) => {
      value = newValue;
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });

  const id = $props.id();

  /**
   * Reference to the `<input>` element.
   * @type {HTMLInputElement | undefined}
   */
  let inputElement = $state();

  /**
   * Move focus to the `<input>` element.
   */
  export const focus = () => {
    inputElement?.focus();
  };
</script>

<div
  role={hidden ? undefined : 'none'}
  class={['sui search-bar', className, { flex, disabled, readonly }]}
  {hidden}
  aria-hidden={hidden}
>
  <span role="none">
    {#if searchIcon}
      {@render searchIcon()}
    {:else}
      <Icon name="search" />
    {/if}
  </span>
  <TextInput
    dir="auto"
    bind:element={inputElement}
    {...restProps}
    role="searchbox"
    {id}
    bind:value={entered.current}
    {flex}
    {hidden}
    {disabled}
    {readonly}
    {required}
    {invalid}
    inputmode="search"
  />
  {#if entered.current}
    <Button
      iconic
      disabled={disabled || readonly}
      aria-label={_('_sui.clear')}
      aria-controls={id}
      onclick={() => {
        entered.current = '';
        inputElement?.focus();
        onClear?.();
      }}
    >
      {#snippet startIcon()}
        {#if closeIcon}
          {@render closeIcon()}
        {:else}
          <Icon name="close" />
        {/if}
      {/snippet}
    </Button>
  {/if}
</div>

<style lang="scss">
  @use '../../styles/mixins';

  .search-bar {
    display: inline-flex;
    align-items: center;
    position: relative;
    margin: var(--sui-focus-ring-width);
    min-width: var(--sui-textbox-singleline-min-width);

    @include mixins.flex-stretch;

    & > span {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      inset-inline-end: auto;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--sui-button-md-height);
      height: var(--sui-button-md-height);
    }

    :global {
      .icon {
        font-size: calc(var(--sui-textbox-height) * 0.6);
        opacity: 0.5;
      }

      & > button {
        position: absolute;
        inset-block: 0;
        inset-inline-start: auto;
        inset-inline-end: 0;
        z-index: 2;
        margin: 0 !important;
        height: var(--sui-button-md-height);
      }

      .label {
        --sui-textbox-singleline-padding: 0 36px;
      }

      @include mixins.embedded-text-input;

      input {
        z-index: 1;
        padding: 0 var(--sui-button-md-height) !important;
        width: 100%;
      }
    }
  }

  // The input has its own direction, so align the text to the right edge in an RTL context
  .search-bar:dir(rtl) {
    --sui-textbox-text-align: right;
  }
</style>
