<!--
  @component
  Test fixture: a `<Combobox>` (or `<Select>`) with a handful of `<Option>`s.
-->
<script>
  import Option from '../listbox/option.svelte';
  import Combobox from './combobox.svelte';
  import Select from './select.svelte';

  /**
   * @type {{
   * component?: 'combobox' | 'select',
   * value?: any,
   * editable?: boolean,
   * disabled?: boolean,
   * readonly?: boolean,
   * count?: number,
   * filterThreshold?: number,
   * initiallySelected?: string,
   * disabledOptions?: string[],
   * onChange?: (event: CustomEvent) => void,
   * ariaLabel?: string,
   * [key: string]: any,
   * }}
   */
  let {
    /* eslint-disable prefer-const */
    component = 'combobox',
    value = $bindable(),
    editable = true,
    disabled = false,
    readonly = false,
    count = 3,
    filterThreshold = 5,
    initiallySelected = undefined,
    disabledOptions = [],
    onChange = undefined,
    ariaLabel = 'Fruit',
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const fruits = ['Apple', 'Banana', 'Cherry', 'Date', 'Elderberry', 'Fig', 'Grape'];
  const options = $derived(fruits.slice(0, count));
  const Component = $derived(component === 'select' ? Select : Combobox);
</script>

<Component
  {...restProps}
  bind:value
  {editable}
  {disabled}
  {readonly}
  {filterThreshold}
  {onChange}
  {ariaLabel}
>
  {#each options as label (label)}
    <Option
      {label}
      value={label.toLowerCase()}
      selected={label === initiallySelected}
      disabled={disabledOptions.includes(label)}
    />
  {/each}
</Component>
