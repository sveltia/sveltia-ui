<!--
  @component
  A tab list widget.
  @see https://w3c.github.io/aria/#tablist
  @see https://www.w3.org/WAI/ARIA/apg/patterns/tabs/
-->
<script>
  import { onMount } from 'svelte';
  import { activateGroup } from '../../services/group.svelte.js';
  import { getAccessibleName } from '../../services/label.js';
  import { getIndicatorStyle } from './tab-list.js';

  /**
   * @import { ContainerProps, WidgetStateProps } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {'horizontal' | 'vertical'} [orientation] Orientation of the widget. An alias of the
   * `aria-orientation` attribute.
   * @property {string} [name] The `data-name` attribute on the wrapper element.
   * @property {string} [ariaLabel] The `aria-label` attribute on the wrapper element.
   * @property {(event: CustomEvent) => void} [onChange] Custom `Change` event handler.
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
    name = undefined,
    ariaLabel = undefined,
    children,
    onChange,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * A reference to the wrapper element.
   * @type {HTMLElement | undefined}
   */
  let wrapper = $state();
  /**
   * The indicator’s CSS style.
   * @type {string | undefined}
   */
  let indicatorStyle = $state();

  /**
   * Update the indicator position.
   */
  const updateIndicator = () => {
    globalThis.requestAnimationFrame(() => {
      const selected = /** @type {HTMLElement | null} */ (
        wrapper?.querySelector('[role="tab"][aria-selected="true"]')
      );

      indicatorStyle = selected ? getIndicatorStyle(selected) : undefined;
    });
  };

  onMount(() => {
    const observer = new ResizeObserver(() => {
      updateIndicator();
    });

    /**
     * Watch the size of each tab, which can change, moving the others, while the list’s doesn’t.
     * Observing an element again does nothing.
     */
    const observeTabs = () => {
      wrapper?.querySelectorAll('[role="tab"]').forEach((tab) => {
        observer.observe(tab);
      });
    };

    // A tab can also be selected from code through its `selected` prop, which doesn’t go through
    // the `Change` event below. Tabs can be added and removed too.
    const mutationObserver = new MutationObserver((records) => {
      if (records.some(({ type }) => type === 'childList')) {
        observeTabs();
      }

      updateIndicator();
    });

    observer.observe(/** @type {HTMLElement} */ (wrapper));
    observeTabs();
    mutationObserver.observe(/** @type {HTMLElement} */ (wrapper), {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected'],
    });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
    };
  });
</script>

<div
  bind:this={wrapper}
  {...restProps}
  role="tablist"
  class="sui tab-list {className}"
  {hidden}
  aria-hidden={hidden}
  aria-disabled={disabled}
  aria-orientation={orientation}
  aria-label={getAccessibleName({ ariaLabel, props: restProps })}
  data-name={name || undefined}
  onInitialized={() => {
    updateIndicator();
  }}
  onChange={(/** @type {CustomEvent} */ event) => {
    updateIndicator();
    onChange?.(event);
  }}
  {@attach activateGroup()}
>
  <div role="none" class="inner" inert={disabled}>
    {@render children?.()}
  </div>
  <div role="none" class="indicator" style={indicatorStyle}></div>
</div>

<style lang="scss">
  .tab-list {
    flex: none;
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: var(--sui-tab-list-margin, var(--sui-focus-ring-width));
    border-color: var(--sui-control-border-color);
    border-radius: var(--sui-tab-list-border-radius, 0);
    background-color: var(--sui-tab-list-background-color, transparent);

    &[aria-orientation='horizontal'] {
      margin-block: 0 32px;
      margin-inline: 0;
      border-block-width: 0 1px;
      border-inline-width: 0 0;
      padding: var(--sui-tab-list-padding, 0 16px);

      :global {
        button {
          width: var(--sui-tab-width, auto);
          height: var(--sui-tab-height);
          justify-content: center;
        }
      }

      .indicator {
        border-block-width: 0 2px;
        border-inline-width: 0 0;
      }
    }

    &[aria-orientation='vertical'] {
      flex-direction: column;
      margin-block: 0;
      margin-inline: 0 32px;
      border-block-width: 0 0;
      border-inline-width: 0 1px;
      padding: var(--sui-tab-list-padding, 8px 0);

      :global {
        button {
          justify-content: flex-start;
          padding-inline-end: 32px;
          width: var(--sui-tab-width, 100%);
          height: var(--sui-tab-height);
        }
      }

      .indicator {
        border-block-width: 0 0;
        border-inline-width: 0 2px;
      }
    }

    :global {
      button {
        position: relative;
        z-index: 1;
        border-color: transparent;
        margin: 0 !important;
        border-radius: 0;
        font-family: var(--sui-control-font-family);
        font-size: var(--sui-control-font-size);
        font-weight: var(--sui-tab-font-weight, var(--sui-font-weight-normal));
      }
    }
  }

  .inner {
    display: contents;
  }

  .indicator {
    position: absolute;
    z-index: 0;
    inset: auto;
    border-radius: var(--sui-tab-list-indicator-border-radius, 0);
    border-color: var(--sui-color-accent-border);
    background-color: var(--sui-tab-list-indicator-background-color, transparent);
    box-shadow: var(--sui-tab-list-indicator-box-shadow, none);
    pointer-events: none;
    transition: all 200ms;
  }
</style>
