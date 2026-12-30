<!--
  @component
  The equivalent of the HTML `<input type="number">` element.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/number
  @see https://w3c.github.io/aria/#textbox
-->
<script>
  import { _, locale } from '@sveltia/i18n';
  import { untrack } from 'svelte';
  import { getLabelAboveText } from '../../services/label.js';
  import { hasModifier } from '../../services/navigation.js';
  import { getMaximumFractionDigits, normalizeStep } from '../../services/number.js';
  import Button from '../button/button.svelte';
  import Icon from '../icon/icon.svelte';
  import LabelAbove from '../util/label-above.svelte';
  import {
    STEP_DISABLED,
    getInputMode,
    isAtMax,
    isAtMin,
    isInvalidNumber,
    normalizeNumber,
    parseNumber,
    stepNumber,
  } from './number-input.js';
  import { keepValue } from './keep-value.svelte.js';
  import TextInput from './text-input.svelte';

  /**
   * @import { Snippet } from 'svelte';
   * @import {
   * CommonEventHandlers,
   * InputEventHandlers,
   * LabelAboveProps,
   * TextInputProps,
   * } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {number} [value] Input value.
   * @property {number} [min] Minimum allowed value.
   * @property {number} [max] Maximum allowed value.
   * @property {number} [step] Value to be added or removed when using the up/down arrow key or
   * button. Set to `-1` to hide the buttons and disable stepping with the arrow keys, for a number
   * that isn’t meant to be stepped, like an ID. Any other value that isn’t a positive number falls
   * back to `1`.
   * @property {boolean} [fractional] Whether the number can have a fraction, which brings up the
   * decimal keypad rather than the numeric one on mobile. If omitted, it’s inferred from `step`:
   * `true` for a fractional step or with stepping turned off, `false` for an integer step.
   * @property {'text' | 'decimal' | 'numeric'} [inputmode] The `inputmode` attribute on the
   * `<input>`. If omitted, it’s `text` if a negative number is allowed, as the numeric and decimal
   * keypads on iOS have no minus key, otherwise `decimal` or `numeric` depending on `fractional`.
   * @property {Snippet} [increaseIcon] Increase icon slot content.
   * @property {Snippet} [decreaseIcon] Decrease icon slot content.
   */

  /**
   * @type {LabelAboveProps & TextInputProps & CommonEventHandlers & InputEventHandlers & Props &
   * Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(),
    value: passedValue,
    invalid = $bindable(false),
    element: boundElement = $bindable(),
    flex = false,
    min = undefined,
    max = undefined,
    step = 1,
    fractional = undefined,
    inputmode = undefined,
    class: className,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    showLabelAbove = false,
    children,
    increaseIcon,
    decreaseIcon,
    onkeydown,
    oninput,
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

  /**
   * A reference to the `<input>` element. It’s kept apart from the bindable `element` prop, which
   * Svelte resets whenever the props spread onto this component change, unless the consumer binds
   * it.
   * @type {HTMLInputElement | undefined}
   */
  let element = $state.raw();

  const id = $props.id();
  /**
   * Label shown above the field with `showLabelAbove`. It’s rendered here rather than by the
   * `<TextInput>`, so the spin buttons stay on the field rather than spanning the label too.
   */
  const labelAbove = $derived(getLabelAboveText({ showLabelAbove, props: restProps }));

  let edited = $state(false);
  let inputValue = $state('');

  // `-1` turns stepping off altogether, leaving a plain text box: a spin button promises the arrow
  // keys step the value
  const stepEnabled = $derived(step !== STEP_DISABLED);
  const stepSize = $derived(normalizeStep(step));
  const isFractional = $derived(
    fractional ?? (!stepEnabled || getMaximumFractionDigits(stepSize) > 0),
  );
  // A plain text box can’t expose the range with `aria-valuemin` and `aria-valuemax`, so it’s
  // described instead, by a hidden element: `aria-description` isn’t supported everywhere
  const rangeDescription = $derived.by(() => {
    const hasMin = typeof min === 'number';
    const hasMax = typeof max === 'number';

    if (stepEnabled || (!hasMin && !hasMax)) {
      return undefined;
    }

    if (hasMin && hasMax) {
      return _('_sui.number_input.range', { values: { min, max } });
    }

    return hasMin
      ? _('_sui.number_input.min', { values: { min } })
      : _('_sui.number_input.max', { values: { max } });
  });
  const describedBy = $derived(
    [restProps['aria-describedby'], rangeDescription ? `${id}-range` : undefined]
      .filter(Boolean)
      .join(' ') || undefined,
  );
  // Accept the decimal separator of the field’s language, or that of the UI, like `,` in German
  const numberValue = $derived(normalizeNumber(inputValue, restProps.lang ?? locale.current));
  const isMin = $derived(isAtMin(numberValue, min));
  const isMax = $derived(isAtMax(numberValue, max));

  $effect(() => {
    const newValue = entered.current;

    // Only overwrite the field when it doesn’t already hold the value, so text that is still being
    // typed, like `1.` or `-`, isn’t wiped out when it parses to the same number or no number
    untrack(() => {
      if (parseNumber(numberValue) !== newValue) {
        inputValue = String(newValue ?? '');
      }
    });
  });

  $effect(() => {
    entered.current = parseNumber(numberValue);
  });

  $effect(() => {
    if (edited) {
      invalid = isInvalidNumber(numberValue, { required, min, max });
    }
  });

  /**
   * Step the number up or down, unless the field holds no number or is already at the limit.
   * @param {1 | -1} direction `1` to increase, `-1` to decrease.
   */
  const stepValue = (direction) => {
    const newInputValue = stepNumber(numberValue, { step: stepSize, direction, min, max });

    if (newInputValue === undefined) {
      return;
    }

    inputValue = newInputValue;

    if (element) {
      // Fire the `input` and `change` events, as the native `<input type="number">` does when
      // stepped, so a consumer listening for them rather than binding the value sees the change
      element.value = newInputValue;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  /**
   * Decrease the number.
   */
  const decrease = () => {
    stepValue(-1);
  };

  /**
   * Increase the number.
   */
  const increase = () => {
    stepValue(1);
  };
</script>

<div
  role="none"
  class={[
    'sui number-input',
    className,
    { flex, disabled, readonly, stepper: stepEnabled, 'has-label-above': !!labelAbove },
  ]}
  {hidden}
>
  {#if labelAbove}
    <LabelAbove label={labelAbove} for={id} />
  {/if}
  {#if stepEnabled}
    <div role="none" class="buttons">
      <Button
        iconic
        disabled={disabled || readonly || Number.isNaN(Number(numberValue)) || isMax}
        aria-label={_('_sui.number_input.increase')}
        aria-controls={id}
        onclick={() => {
          increase();
        }}
      >
        {#snippet startIcon()}
          {#if increaseIcon}
            {@render increaseIcon()}
          {:else}
            <Icon name="expand_less" />
          {/if}
        {/snippet}
      </Button>
      <Button
        iconic
        disabled={disabled || readonly || Number.isNaN(Number(numberValue)) || isMin}
        aria-label={_('_sui.number_input.decrease')}
        aria-controls={id}
        onclick={() => {
          decrease();
        }}
      >
        {#snippet startIcon()}
          {#if decreaseIcon}
            {@render decreaseIcon()}
          {:else}
            <Icon name="expand_more" />
          {/if}
        {/snippet}
      </Button>
    </div>
  {:else if rangeDescription}
    <span id="{id}-range" hidden>{rangeDescription}</span>
  {/if}
  <TextInput
    dir="ltr"
    {...restProps}
    role={stepEnabled ? 'spinbutton' : 'textbox'}
    {id}
    bind:element={
      () => element,
      (el) => {
        element = el;
        boundElement = el;
      }
    }
    bind:value={inputValue}
    spellcheck="false"
    {flex}
    {hidden}
    {disabled}
    {readonly}
    {required}
    {invalid}
    aria-valuenow={stepEnabled && Number.isFinite(entered.current) ? entered.current : undefined}
    aria-valuemin={stepEnabled ? min : undefined}
    aria-valuemax={stepEnabled ? max : undefined}
    inputmode={inputmode ?? getInputMode({ fractional: isFractional, min })}
    aria-describedby={describedBy}
    onkeydown={(event) => {
      const { key } = event;
      // A read-only field can’t be stepped, just like the spin buttons
      const canStep = stepEnabled && !disabled && !readonly && !hasModifier(event);

      if (key === 'ArrowDown' && canStep) {
        event.preventDefault();
        decrease();
      }

      if (key === 'ArrowUp' && canStep) {
        event.preventDefault();
        increase();
      }

      if (!edited) {
        edited = true;
      }

      onkeydown?.(event);
    }}
    oninput={(event) => {
      if (!edited) {
        edited = true;
      }

      oninput?.(event);
    }}
  />
</div>

<style lang="scss">
  @use '../../styles/mixins';

  .number-input {
    display: inline-flex;
    align-items: center;
    position: relative;
    margin: var(--sui-focus-ring-width);
    min-width: var(--sui-number-input-min-width);

    &.stepper {
      --sui-number-input-end-padding: 24px;
    }

    @include mixins.flex-stretch;
    @include mixins.label-above-grid;

    // The spin buttons stay on the field, below the label
    &.has-label-above .buttons {
      inset-block-start: auto;
      height: calc(var(--sui-textbox-height) - 4px);
    }

    // Maintain the border opacity
    &:not(.disabled) :global(button[aria-disabled='true']) {
      filter: grayscale(0) opacity(1);

      :global(*) {
        filter: grayscale(1) opacity(var(--sui-opacity-disabled));
      }
    }

    :global {
      // Leave room for the spin buttons overlaid on the end of the field. The input itself is
      // always LTR, so the physical sides are used
      input {
        padding-right: var(--sui-number-input-end-padding, 8px);
      }

      @include mixins.embedded-text-input;
    }
  }

  // The spin buttons are stacked inside the end of the field, like those of the native number
  // input. The input is always LTR, so the physical sides are used and flipped in RTL.
  .buttons {
    display: flex;
    flex-direction: column;
    position: absolute;
    inset-block: 2px;
    right: 2px;
    // Stay above the focused input, which has a z-index of up to 2
    z-index: 3;
    width: 18px;

    :global {
      button {
        flex: none;
        margin: 0 !important;
        border-width: 0;
        border-radius: calc(var(--sui-border-radius-md) - 1px);
        padding: 0;
        width: 100%;
        height: 50%;
        min-height: 0;

        .icon {
          font-size: 16px;
        }
      }
    }
  }

  // The input has its own direction, so align the text to the right edge in an RTL context
  .number-input:dir(rtl) {
    --sui-textbox-text-align: right;

    .buttons {
      right: auto;
      left: 2px;
    }

    :global(input) {
      padding-right: 8px;
      padding-left: var(--sui-number-input-end-padding, 8px);
    }
  }
</style>
