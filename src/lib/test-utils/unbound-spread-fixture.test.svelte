<!--
  @component
  Test fixture: a component rendered with its props spread onto it and nothing bound, unlike
  `spread-props-fixture.test.svelte`. Replacing `attrs` with a new object makes Svelte read every
  prop of the component again, including the ones it has written to.
-->
<script>
  import Option from '../components/listbox/option.svelte';

  /**
   * @import { Component } from 'svelte';
   */

  /**
   * @type {{ component: Component<any>, attrs: Record<string, any>, options?: string[] }}
   */
  const { component: Target, attrs, options = [] } = $props();
</script>

<Target {...attrs}>
  {#each options as option (option)}
    <Option label={option} value={option} />
  {/each}
</Target>
