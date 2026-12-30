<!--
  @component
  Similar to `PasswordInput`, but it doesn’t use `type="password"` to hide the input value. Instead,
  it relies on CSS to visually conceal the input to prevent password managers from prompting to save
  the password.
  @see https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/-webkit-text-security
-->
<script>
  import MaskedInput from './masked-input.svelte';
  import { keepValue } from './keep-value.svelte.js';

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
   * @property {string} [value] Input value.
   * @property {Snippet} [visibilityIcon] Visibility icon slot content.
   */

  /**
   * @type {LabelAboveProps & TextInputProps & CommonEventHandlers & InputEventHandlers & Props &
   * Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(),
    value: passedValue,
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
</script>

<MaskedInput bind:value={entered.current} {...restProps} mask="css" />
