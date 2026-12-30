<!--
  @component
  The equivalent of the HTML `<input type="radio">` element.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/radio
  @see https://w3c.github.io/aria/#radio
  @see https://www.w3.org/WAI/ARIA/apg/patterns/radio/
-->
<script>
  import { untrack } from 'svelte';
  import { getAccessibleName, getToggleLabelAttrs } from '../../services/label.js';
  import Button from '../button/button.svelte';
  import { keepValue } from '../text-field/keep-value.svelte.js';

  /**
   * @import { ContainerProps, WidgetStateProps } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {boolean} [checked] Whether to check the widget. An alias of the `aria-checked`
   * attribute.
   * @property {string} [name] The `data-name` attribute on the `<button>` element.
   * @property {any} [value] The `data-value` attribute on the `<button>` element.
   * @property {string} [valueType] Data type of the `value`. Typically `string`, `number`,
   * `boolean` or `null`. Default: auto detect.
   * @property {string} [label] Text label displayed next to the radio button.
   * @property {string} [ariaLabel] `aria-label` attribute on the `<button>` element, for a radio
   * button without a visible label.
   * @property {any} [group] The two-way bound variable to manage the state of a group of radio
   * buttons. It works in the same way as the [`<input
   * bind:group>`](https://svelte.dev/docs/svelte/bind#input-bind:group) of Svelte: it can hold any
   * type of value, including `undefined` before a choice is made.
   * @property {(event: CustomEvent) => void} [onChange] Custom `Change` event handler.
   * @property {(event: CustomEvent) => void} [onSelect] Custom `Select` event handler.
   */

  /**
   * @type {ContainerProps & WidgetStateProps & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    checked = false,
    class: className,
    hidden = false,
    disabled = false,
    name = undefined,
    value = undefined,
    valueType = undefined,
    label = undefined,
    ariaLabel = undefined,
    group = $bindable(),
    group: passedGroup,
    children,
    onChange,
    onSelect,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const chosen = keepValue({
    /* eslint-disable jsdoc/require-jsdoc */
    passed: () => passedGroup,
    get: () => group,
    set: (newValue) => {
      group = newValue;
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });

  const id = $props.id();

  /**
   * Reference to the `<button>` element.
   * @type {HTMLButtonElement | undefined}
   */
  let buttonElement = $state();

  const labelAttrs = $derived(
    getToggleLabelAttrs({
      id,
      ariaLabel: getAccessibleName({ ariaLabel, props: restProps }),
      hasVisibleLabel: !!(children || label),
    }),
  );

  /**
   * Check if the radio button belongs to a read-only `<RadioGroup>`.
   * @returns {boolean} Result.
   */
  const isGroupReadOnly = () =>
    !!buttonElement?.closest('[role="radiogroup"]')?.matches('[aria-readonly="true"]');

  // Sync `checked` with `group` and `value`. An unbound `group` and a bound one that’s still
  // `undefined` read the same, so leave `checked` alone until there’s a choice. Only a change to
  // `group` or `value` triggers the sync, not one to `checked`: without a bound `group`, the one
  // set on a click stays local to this radio button, and must not check it again when the group
  // unchecks it as the arrow keys move.
  $effect(() => {
    const currentGroup = chosen.current;
    const isChecked = currentGroup !== undefined && currentGroup === value;

    untrack(() => {
      if (currentGroup !== undefined && checked !== isChecked) {
        checked = isChecked;
      }
    });
  });
</script>

<!--
  `restProps`, including any `aria-*` attribute, go on the `<button>`: ARIA ignores them on the
  presentational wrapper.
-->
<span
  role="none"
  class={['sui radio', className, { disabled }]}
  {hidden}
  onclick={(event) => {
    if (!(/** @type {HTMLElement} */ (event.target).matches('button'))) {
      buttonElement?.click();
    }
  }}
>
  <Button
    {...restProps}
    bind:element={buttonElement}
    role="radio"
    {id}
    {hidden}
    {disabled}
    {name}
    {value}
    {valueType}
    aria-checked={checked}
    {...labelAttrs}
    onclick={(event) => {
      event.preventDefault();

      // A read-only group turns the selection down too, but only once this handler has run, so it
      // has to be checked here as well
      if (disabled || checked || isGroupReadOnly()) {
        return;
      }

      checked = true;
      chosen.current = value;
    }}
    onChange={(/** @type {CustomEvent} */ event) => {
      // The group checks and unchecks the radio buttons by itself, as the arrow keys move, so keep
      // the state in step; otherwise a radio button unchecked that way would still think it’s
      // checked and ignore the next click
      checked = event.detail.checked;

      if (checked) {
        chosen.current = value;
      }

      onChange?.(event);
    }}
    {onSelect}
  />
  {#if children || label}
    <label id="{id}-label">
      {#if children}
        {@render children?.()}
      {:else}
        {label}
      {/if}
    </label>
  {/if}
</span>

<style lang="scss">
  @use '../../styles/mixins';

  .radio {
    @include mixins.toggle-control-wrapper;

    &:hover :global {
      button {
        background-color: var(--sui-color-background-hover);

        &[aria-checked='true'] {
          border-color: var(--sui-color-accent-border);
          color: var(--sui-color-accent-text);

          &::before {
            background-color: var(--sui-color-accent-border);
          }
        }
      }
    }

    &:active :global {
      button {
        background-color: var(--sui-color-background-active);

        &[aria-checked='true'] {
          border-color: var(--sui-color-accent-border);
          color: var(--sui-color-accent-text);
        }
      }
    }

    :global {
      button {
        flex: none;
        justify-content: center;
        overflow: hidden;
        margin: 0 !important;
        border-width: 1.5px;
        border-color: var(--sui-checkbox-border-color);
        border-radius: var(--sui-checkbox-height);
        padding: 0;
        width: var(--sui-checkbox-height);
        height: var(--sui-checkbox-height);
        background-color: var(--sui-checkbox-background-color);
        transition: all 200ms;

        &::before {
          content: '';
          border-radius: var(--sui-checkbox-height);
          width: calc(var(--sui-checkbox-height) - 7px);
          height: calc(var(--sui-checkbox-height) - 7px);
          background-color: var(--sui-color-accent-border);
          opacity: 0;
          transition: all 200ms;
          will-change: opacity;
        }

        &[aria-checked='true'] {
          border-color: var(--sui-color-accent-border);

          &::before {
            opacity: 1;
          }
        }
      }
    }

    label {
      cursor: inherit;
    }
  }

  // In a read-only group, the checked state is drawn in a neutral colour and pointing at a radio
  // button gives no feedback, so it doesn’t look editable
  :global([role='radiogroup'][aria-readonly='true']) .radio {
    cursor: default;

    &,
    &:is(:hover, :active) {
      :global(button) {
        background-color: var(--sui-checkbox-background-color);
      }

      :global(button[aria-checked='true']) {
        border-color: var(--sui-color-readonly-accent);
      }

      :global(button[aria-checked='true']::before) {
        background-color: var(--sui-color-readonly-accent);
      }
    }
  }
</style>
