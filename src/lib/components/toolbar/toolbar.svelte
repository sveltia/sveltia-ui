<!--
  @component
  A toolbar layout that can contain `<Button>`, `<Select>` and other widgets.
  @see https://w3c.github.io/aria/#toolbar
  @see https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/
-->
<script>
  import { getAccessibleName } from '../../services/label.js';

  /**
   * @import { Snippet } from 'svelte';
   * @import { ContainerProps, WidgetStateProps } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {'horizontal' | 'vertical'} [orientation] Orientation of the widget. An alias of the
   * `aria-orientation` attribute.
   * @property {'primary' | 'secondary'} [variant] The style variant of the toolbar.
   * @property {boolean} [wrap] Whether to move the widgets that don’t fit to another line, or
   * another column for a vertical toolbar, rather than let them overflow. The toolbar then grows to
   * hold them.
   * @property {string} [ariaLabel] The `aria-label` attribute on the wrapper element.
   * @property {Snippet} [trailingContent] Content placed after the primary content, which stays
   * usable while the toolbar is disabled.
   */

  /**
   * @type {ContainerProps & WidgetStateProps & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    class: className,
    hidden = false,
    disabled = false,
    orientation = 'horizontal',
    variant = undefined,
    wrap = false,
    ariaLabel = undefined,
    children,
    trailingContent,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();
</script>

<div
  {...restProps}
  role="toolbar"
  class={['sui', 'toolbar', orientation, variant, { wrap }, className]}
  {hidden}
  aria-hidden={hidden}
  aria-disabled={disabled}
  aria-orientation={orientation}
  aria-label={getAccessibleName({ ariaLabel, props: restProps })}
>
  <div role="none" class="inner" inert={disabled}>
    {@render children?.()}
  </div>
  {@render trailingContent?.()}
</div>

<style lang="scss">
  [role='toolbar'] {
    --toolbar-size: var(--sui-toolbar-secondary-size);
    flex: none !important;
    display: flex;
    align-items: center;
    padding-inline: 8px;
    background-color: var(--toolbar-background-color, transparent);

    &.primary {
      --toolbar-size: var(--sui-toolbar-primary-size);
    }

    &.secondary {
      @media (width < 768px) {
        padding-inline: 0;
      }
    }

    &[aria-orientation='horizontal'] {
      height: var(--toolbar-size);

      &.wrap {
        flex-wrap: wrap;
        height: auto;
        min-height: var(--toolbar-size);
      }
    }

    &[aria-orientation='vertical'] {
      flex-direction: column;
      width: var(--toolbar-size);

      &.wrap {
        flex-wrap: wrap;
        width: auto;
        min-width: var(--toolbar-size);
      }
    }

    // The global style of a disabled element dims it as a whole and turns off the pointer on its
    // descendants. Dim the widgets in the inert container one by one instead, so the background
    // stays opaque, e.g. for a sticky toolbar, and the trailing content stays usable. A filter on
    // the container would have no effect: with `display: contents`, it has no box of its own
    &[aria-disabled='true'] {
      filter: none;

      & > .inner > :global(*) {
        filter: grayscale(1) opacity(var(--sui-opacity-disabled));
      }

      & > :global(:not(.inner, :disabled, [aria-disabled='true'])) {
        cursor: pointer;
        pointer-events: auto;
      }

      // Let a tooltip tell why the toolbar is disabled. The widgets still don’t take the pointer
      &[title] {
        pointer-events: auto;
      }
    }

    :global {
      button[role='button']:is([aria-pressed='true'], [aria-checked='true']) {
        background-color: var(--sui-color-background-selected);

        // The text colour of these is for the accent colour, which the background above replaces
        &:is(.primary, .secondary) {
          color: inherit;
        }
      }

      h2 {
        flex: auto;
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        padding-inline-end: 12px;
        min-width: 0;
        font-size: var(--sui-font-size-xl);

        &:first-child {
          padding-inline-start: 12px;
        }

        span:not(.sui.truncated-text) {
          font-size: var(--sui-font-size-sm);
          font-weight: var(--sui-font-weight-normal);
          opacity: 0.8;
        }
      }

      .divider {
        &[aria-orientation='horizontal'] {
          margin: 0 4px;
          width: calc(100% - 8px);
        }

        &[aria-orientation='vertical'] {
          margin: 4px 0;
          height: calc(100% - 8px);
        }
      }
    }
  }

  .inner {
    display: contents;
  }
</style>
