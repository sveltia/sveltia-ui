<script>
  /**
   * @import { ContainerProps, WidgetStateProps } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [title] The `title` attribute on the wrapper element.
   */

  /**
   * @type {ContainerProps & WidgetStateProps & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    class: className,
    children,
    ...rest
    /* eslint-enable prefer-const */
  } = $props();
</script>

<div role="none" class="sui bottom-navigation {className}" {...rest}>
  {@render children?.()}
</div>

<style lang="scss">
  .bottom-navigation {
    height: var(--sui-bottom-navigation-height);
    border-top-width: var(--sui-bottom-navigation-border-width, 1px);
    border-top-style: solid;
    border-top-color: var(--sui-bottom-navigation-border-color, var(--sui-color-border-secondary));

    &:is([inert], [hidden]) {
      display: none;
    }

    :global {
      .buttons {
        flex: auto;
        display: flex;
        align-items: center;
        justify-content: space-evenly;
      }
    }
  }
</style>
