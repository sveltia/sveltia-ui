<!--
  @component
  The equivalent of the HTML `<input type="checkbox">` element.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/checkbox
  @see https://w3c.github.io/aria/#checkbox
  @see https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/
-->
<script>
  import { getAccessibleName, getToggleLabelAttrs } from '../../services/label.js';
  import Button from '../button/button.svelte';
  import Icon from '../icon/icon.svelte';
  import { keepValue } from '../text-field/keep-value.svelte.js';

  /**
   * @import { Snippet } from 'svelte';
   * @import { ButtonProps, CommonEventHandlers } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [class] The `class` attribute on the wrapper element.
   * @property {boolean} [required] Whether to mark the widget required. An alias of the
   * `aria-required` attribute.
   * @property {boolean} [invalid] Whether to mark the widget invalid. An alias of the
   * `aria-invalid` attribute.
   * @property {boolean | 'mixed'} [checked] Whether to check the widget. An alias of the
   * `aria-checked` attribute.
   * @property {string} [label] Text label displayed next to the checkbox.
   * @property {string} [ariaLabel] `aria-label` attribute.
   * @property {Snippet} [checkIcon] Check icon slot content.
   * @property {string[]} [group] The two-way bound variable to manage the state of a group of
   * checkboxes. It works in the same way as the [`<input
   * bind:group>`](https://svelte.dev/docs/svelte/bind#input-bind:group) of Svelte.
   */

  /**
   * @type {ButtonProps & CommonEventHandlers & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    checked = $bindable(false),
    class: className,
    name = undefined,
    value = undefined,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    label = undefined,
    ariaLabel = undefined,
    group = $bindable(),
    group: passedGroup,
    onChange,
    children,
    checkIcon,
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

  const hasVisibleLabel = $derived(!!(children || label));
  const labelAttrs = $derived(
    getToggleLabelAttrs({
      id,
      ariaLabel: getAccessibleName({ ariaLabel, props: restProps }),
      hasVisibleLabel,
    }),
  );
  const indeterminate = $derived(checked === 'mixed');

  // Sync `checked` with `group` and `value`
  $effect(() => {
    if (Array.isArray(chosen.current)) {
      if (chosen.current.includes(value)) {
        if (checked !== true) {
          checked = true;
        }
      } else if (checked !== false) {
        checked = false;
      }
    }
  });
</script>

<div
  role="none"
  class={['sui checkbox', className, { checked, indeterminate, disabled, readonly }]}
  {hidden}
  onclick={(event) => {
    event.preventDefault();
    event.stopPropagation();

    // The button handles its own clicks, and doesn’t let them reach here
    /* v8 ignore else */
    if (!(/** @type {HTMLElement} */ (event.target).matches('button'))) {
      buttonElement?.click();
    }
  }}
>
  <div role="none" class="inner" inert={disabled}>
    <Button
      {...restProps}
      bind:element={buttonElement}
      role="checkbox"
      {id}
      {name}
      {value}
      {hidden}
      {disabled}
      {readonly}
      aria-required={required}
      aria-invalid={invalid}
      aria-checked={checked}
      {...labelAttrs}
      onclick={(event) => {
        event.preventDefault();
        event.stopPropagation();

        if (disabled || readonly) {
          return;
        }

        checked = indeterminate ? true : !checked;

        // The effect above keeps `checked` in step with the group, so a newly checked box is never
        // in the group already, and a newly unchecked one is never missing from it
        if (Array.isArray(chosen.current)) {
          if (checked) {
            /* v8 ignore else */
            if (!chosen.current.includes(value)) {
              chosen.current = [...chosen.current, value];
            }
          } else /* v8 ignore else */ if (chosen.current.includes(value)) {
            chosen.current = chosen.current.filter((v) => v !== value);
          }
        }

        onChange?.(new CustomEvent('Change', { detail: { checked } }));
      }}
    >
      {#snippet startIcon()}
        {#if checkIcon}
          {@render checkIcon()}
        {:else if indeterminate}
          <Icon name="remove" />
        {:else if checked}
          <Icon name="check" />
        {/if}
      {/snippet}
    </Button>
    {#if hasVisibleLabel}
      <label id="{id}-label">
        {#if children}
          {@render children()}
        {:else}
          {label}
        {/if}
      </label>
    {/if}
  </div>
</div>

<style lang="scss">
  @use '../../styles/mixins';

  .checkbox {
    @include mixins.toggle-control-wrapper;

    &:hover {
      :global {
        button {
          background-color: var(--sui-color-background-hover);

          &[aria-checked='true'] {
            background-color: var(--sui-color-accent-hover);
          }
        }
      }
    }

    &:active {
      :global {
        button {
          background-color: var(--sui-color-background-active);

          &[aria-checked='true'] {
            background-color: var(--sui-color-accent-active);
          }
        }
      }
    }

    :global {
      button {
        flex: none;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        margin: 0 !important;
        border-width: 1.5px;
        border-color: var(--sui-checkbox-border-color);
        border-radius: var(--sui-checkbox-border-radius);
        padding: 0;
        width: var(--sui-checkbox-height);
        height: var(--sui-checkbox-height);
        background-color: var(--sui-checkbox-background-color);
        transition: all 200ms;

        &[aria-checked='true'] {
          border-color: var(--sui-checkbox-border-color-checked, var(--sui-color-accent-border));
          color: var(--sui-color-on-accent);
          background-color: var(--sui-checkbox-background-color-checked, var(--sui-color-accent));
        }

        &[aria-invalid='true'] {
          border-color: var(--sui-color-error-border);
          color: var(--sui-color-error-text);
        }

        &[aria-checked='true'][aria-invalid='true'] {
          background-color: var(--sui-checkbox-background-color);
        }

        .icon {
          font-size: calc(var(--sui-checkbox-height) - 2px);
        }
      }
    }

    label {
      cursor: inherit;
    }

    // The checked state is drawn in a neutral colour and pointing at a read-only checkbox gives no
    // feedback, so it doesn’t look editable
    &.readonly {
      cursor: default;

      &,
      &:is(:hover, :active) {
        :global(button) {
          background-color: var(--sui-checkbox-background-color);
        }

        // An error still shows in its own colour
        :global(button[aria-checked='true']:not([aria-invalid='true'])) {
          border-color: var(--sui-color-readonly-accent);
          color: var(--sui-color-on-readonly-accent);
          background-color: var(--sui-color-readonly-accent);
        }
      }
    }
  }

  .inner {
    display: contents;
  }
</style>
