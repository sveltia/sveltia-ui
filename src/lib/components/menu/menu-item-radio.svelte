<!--
  @component
  A menu item widget with a radio. Only one item can be selected within the parent `<Menu>` or
  `<MenuItemGroup>` component.
  @see https://w3c.github.io/aria/#menuitemradio
-->
<script>
  import MenuItemCheckable from './menu-item-checkable.svelte';
  import { keepValue } from '../text-field/keep-value.svelte.js';

  /**
   * @import { ButtonProps, CommonEventHandlers, MenuItemProps } from '#lib/typedefs.js';
   */

  /**
   * @type {ButtonProps & MenuItemProps & CommonEventHandlers & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    checked = $bindable(),
    checked: passedChecked,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const entered = keepValue({
    /* eslint-disable jsdoc/require-jsdoc */
    passed: () => passedChecked,
    get: () => checked,
    set: (newValue) => {
      checked = newValue;
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });
</script>

<MenuItemCheckable {...restProps} bind:checked={entered.current} role="menuitemradio" />
