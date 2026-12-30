<!--
  @component
  A select-only variant of `<Combobox>`. The equivalent of the HTML `<select>` element.
  @see https://developer.mozilla.org/en-US/docs/Web/HTML/Element/select
  @see https://w3c.github.io/aria/#combobox
  @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/
-->
<script>
  import Combobox from './combobox.svelte';
  import { keepValue } from '../text-field/keep-value.svelte.js';

  /**
   * @import { ComboboxProps, LabelAboveProps } from '#lib/typedefs.js';
   */

  /**
   * @type {LabelAboveProps & ComboboxProps & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(),
    value: passedValue,
    class: className,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const selected = keepValue({
    /* eslint-disable jsdoc/require-jsdoc */
    passed: () => passedValue,
    get: () => value,
    set: (newValue) => {
      value = newValue;
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });
</script>

<Combobox
  {...restProps}
  bind:value={selected.current}
  class="sui select {className}"
  editable={false}
/>
