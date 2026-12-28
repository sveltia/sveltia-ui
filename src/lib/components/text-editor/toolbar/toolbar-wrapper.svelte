<script>
  import { getContext } from 'svelte';
  import Toolbar from '../../toolbar/toolbar.svelte';

  /**
   * @import { Snippet } from 'svelte';
   * @import { TextEditorStore } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
   * attribute.
   * @property {Snippet} [children] Primary slot content.
   * @property {Snippet} [trailingContent] Content that stays usable while the toolbar is disabled.
   */

  /**
   * @type {Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    disabled = false,
    children,
    trailingContent = undefined,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  /**
   * Keep the toolbar height in the store, so the sticky toolbars of nested editors can be placed
   * below this one.
   * @param {HTMLElement} toolbar Toolbar element.
   * @returns {() => void} Cleanup function.
   */
  const observeHeight = (toolbar) => {
    const observer = new ResizeObserver(([entry]) => {
      editorStore.toolbarHeight = entry.borderBoxSize[0].blockSize;
    });

    observer.observe(toolbar);

    return () => {
      observer.disconnect();
      editorStore.toolbarHeight = 0;
    };
  };
</script>

<div role="none" class="wrapper">
  <Toolbar {...restProps} {disabled} {trailingContent} {@attach observeHeight}>
    {@render children?.()}
  </Toolbar>
</div>

<style lang="scss">
  .wrapper {
    display: contents;

    :global {
      [role='toolbar'] {
        position: sticky;
        top: var(--sui-text-editor-toolbar-top, 0px);
        z-index: var(--sui-text-editor-toolbar-z-index, 100);
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        border-width: 1px 1px 0;
        border-style: solid;
        border-color: var(--sui-textbox-border-color);
        border-start-start-radius: var(--sui-textbox-border-radius);
        border-start-end-radius: var(--sui-textbox-border-radius);
        border-end-start-radius: 0;
        border-end-end-radius: 0;
        padding: 0 4px;
        height: auto;
        min-height: 40px;
        background-color: var(--sui-color-background-tertiary);

        // Fill the space outside the rounded corners with the color of the surface the editor is
        // on, so the content scrolled under the sticky toolbar, including its side borders, doesn’t
        // show through. A shadow follows the curve of the corners, and everything beyond the box is
        // clipped; it paints nothing where the corners are square
        &::before {
          position: absolute;
          inset: -1px -1px 0;
          border-radius: inherit;
          box-shadow: 0 0 0 var(--sui-textbox-border-radius)
            var(--sui-text-editor-surface-color, var(--sui-color-background));
          clip-path: inset(0);
          content: '';
          pointer-events: none;
        }

        // Keep the background opaque, so the content scrolled under the sticky toolbar doesn’t show
        // through; the buttons are dimmed with their `inert` container instead, whose filter the
        // global disabled style resets for any descendant of a disabled element
        &[aria-disabled='true'] {
          filter: none;

          & > [inert] {
            filter: grayscale(1) opacity(var(--sui-opacity-disabled));
          }
        }
      }

      .sui.menu-button {
        padding: 0 4px;
      }

      .sui.button {
        flex: none;
        margin: 0 !important;
      }

      // Usable while the rest of the toolbar is disabled, which the global styles of a disabled
      // element’s descendants would otherwise prevent
      [role='toolbar'] > .sui.button.fullscreen-toggle:not(:disabled, [aria-disabled='true']) {
        cursor: pointer;
        pointer-events: auto;
      }

      .sui.button-group {
        gap: 4px;
      }
    }
  }
</style>
