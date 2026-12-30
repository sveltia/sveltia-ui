<!--
  @component
  A color swatch button that opens the browser’s color picker. The equivalent of the HTML
  `<input type="color">` element, styled like the other controls.
  @todo Replace the native `<input>` with a custom component.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/color
-->
<script>
  import { getAccessibleName } from '../../services/label.js';
  import { keepValue } from './keep-value.svelte.js';

  /**
   * @import { CommonEventHandlers, InputEventHandlers } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [value] Input value, a lowercase hex color in the `#rrggbb` format. The
   * swatch shows black if no value is given.
   * @property {HTMLInputElement} [element] Reference to the `<input>` element.
   * @property {string} [class] The `class` attribute on the `<input>` element.
   * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
   * attribute.
   * @property {boolean} [readonly] Whether to make the widget read-only. An alias of the
   * `aria-readonly` attribute. A native color input doesn’t support the `readonly` attribute, so
   * the picker is kept from opening instead, while the input stays focusable, so the current color
   * can still be reached and read by keyboard and assistive technology users, unlike with
   * `disabled`.
   * @property {boolean} [required] Whether to mark the widget required. An alias of the
   * `aria-required` attribute.
   * @property {boolean} [invalid] Whether to mark the widget invalid. An alias of the
   * `aria-invalid` attribute.
   * @property {string} [ariaLabel] `aria-label` attribute.
   */

  /**
   * @type {CommonEventHandlers & InputEventHandlers & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(),
    value: passedValue,
    element = $bindable(),
    class: className,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    ariaLabel = undefined,
    onclick,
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
   * Handle the `click` event. Prevent the picker from opening while read-only; the keyboard
   * activation with the Enter or Space key also fires a `click` event.
   * @param {MouseEvent} event The `click` event object.
   */
  const handleClick = (event) => {
    if (readonly) {
      event.preventDefault();
    }

    onclick?.(event);
  };

  /**
   * Update the `value` and call the `oninput` callback.
   * @param {Event} event The `input` event object.
   */
  const handleInput = (event) => {
    entered.current = /** @type {HTMLInputElement} */ (event.currentTarget).value;
    oninput?.(event);
  };
</script>

<input
  bind:this={element}
  {...restProps}
  value={entered.current ?? ''}
  type="color"
  class="sui color-input {className}"
  disabled={disabled || undefined}
  aria-label={getAccessibleName({ ariaLabel, props: restProps })}
  aria-disabled={disabled}
  aria-readonly={readonly}
  aria-required={required}
  aria-invalid={invalid}
  onclick={handleClick}
  oninput={handleInput}
/>

<style lang="scss">
  .color-input {
    display: inline-block;
    margin: var(--sui-focus-ring-width);
    border-width: 1px;
    border-color: var(--sui-control-border-color);
    border-radius: var(--sui-button-md-border-radius);
    padding: 3px;
    width: calc(var(--sui-button-md-height) * 1.5);
    height: var(--sui-button-md-height);
    color: inherit;
    background-color: var(--sui-textbox-background-color);
    font-family: var(--sui-textbox-font-family);
    cursor: pointer;
    transition: all 200ms;

    &:is(:hover, :focus-visible) {
      background-color: var(--sui-color-background-hover);
    }

    &:active {
      background-color: var(--sui-color-background-active);
    }

    &[aria-readonly='true'] {
      cursor: default;
      background-color: var(--sui-color-background-disabled);
    }

    &[aria-invalid='true'] {
      border-color: var(--sui-color-error-border);
    }

    &::-webkit-color-swatch-wrapper {
      padding: 0;
    }

    // The browser may draw the swatch in the light colour scheme whatever the theme is, which the
    // border colour would then be resolved for
    &::-webkit-color-swatch {
      color-scheme: inherit;
      border: 1px solid var(--sui-color-border-secondary);
      border-radius: calc(var(--sui-button-md-border-radius) / 2);
    }

    &::-moz-color-swatch {
      color-scheme: inherit;
      border: 1px solid var(--sui-color-border-secondary);
      border-radius: calc(var(--sui-button-md-border-radius) / 2);
    }
  }
</style>
