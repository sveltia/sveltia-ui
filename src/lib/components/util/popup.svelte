<!--
  @component
  Generic popup helper.
-->
<script>
  import { sleep } from '@sveltia/utils/misc';
  import { onMount, tick, untrack } from 'svelte';
  import { activatePopup } from '../../services/popup.svelte.js';
  import Modal from './modal.svelte';

  /**
   * @import { Snippet } from 'svelte';
   * @import { ModalProps, PopupPosition } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [class] The `class` attribute on the content element.
   * @property {boolean} [open] Whether to open the popup.
   * @property {boolean} [hovered] Whether the content is hovered.
   * @property {HTMLElement} [anchor] A reference to the anchor element that opens the popup.
   * Typically a `<button>`.
   * @property {HTMLElement} [content] A reference to the content element.
   * @property {PopupPosition} [position] Where to show the popup.
   * @property {HTMLElement} [positionBaseElement] The base element of {@link position}. If omitted,
   * this will be {@link anchor}.
   * @property {HTMLDialogElement} [parentDialogElement] A reference to a dialog element that is
   * already displayed. This should be provided for a nested popup.
   * @property {boolean} [touchOptimized] Whether to show the popup at the center of the screen on
   * mobile/tablet and ignore the defined dropdown `position`.
   * @property {boolean} [keepFocus] Whether to leave the focus on the anchor when the popup opens,
   * rather than moving it into the content. The popup is then shown as a non-modal dialog, so the
   * anchor, such as the text field of an editable `<Combobox>`, stays usable. Clicks outside the
   * content go to the page then, so the consumer closes the popup as the anchor loses focus.
   * @property {Snippet} [children] Primary slot content.
   * @property {Snippet} [extraContent] Extra slot content.
   * @property {(event: CustomEvent) => void} [onOpen] Custom `Open` event handler.
   */

  /**
   * @type {ModalProps & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    open = $bindable(false),
    hovered = $bindable(false),
    content: boundContent = $bindable(),
    class: className,
    showBackdrop = undefined,
    anchor,
    position = 'bottom-left',
    positionBaseElement = undefined,
    parentDialogElement = undefined,
    touchOptimized = false,
    keepFocus = false,
    children,
    onOpen,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * A reference to the content element. It’s kept apart from the bindable `content` prop, which
   * Svelte resets whenever the props spread onto this component change, unless the consumer binds
   * it.
   * @type {HTMLElement | undefined}
   */
  let content = $state.raw();

  /**
   * A reference to the `<dialog>` element. This is only available while the popup is open, because
   * the element is mounted on demand.
   * @type {HTMLDialogElement | undefined}
   */
  let dialogElement = $state();
  /**
   * Whether the touch is enabled on the user device.
   * @type {boolean}
   */
  let touchEnabled = $state(false);
  /**
   * The type of the content displayed in the popup, defined with the `aria-haspopup` attribute on
   * the anchor element.
   * @type {string | undefined}
   * @see https://w3c.github.io/aria/#aria-haspopup
   */
  let contentType = $state();
  /**
   * @type {ReturnType<typeof activatePopup> | undefined}
   */
  let popupInstance = $state();
  let hoveredTimeout = 0;

  /**
   * Move the focus into the content. A composite widget keeps exactly one of its items in the tab
   * order and takes its own root out of it, so the item is what should receive focus. Falling back
   * to any focusable element covers the popups that hold plain content.
   * @param {object} [options] Options.
   * @param {boolean} [options.tabStopOnly] Whether to only focus an element in the tab order,
   * without falling back to any other element.
   * @returns {boolean} Whether an element has taken the focus.
   */
  const focusContent = ({ tabStopOnly = false } = {}) => {
    /* v8 ignore next 3 -- the callers check the content first */
    if (!content) {
      return false;
    }

    const candidates = /** @type {HTMLElement[]} */ ([
      ...content.querySelectorAll('[tabindex="0"]:not([aria-disabled="true"])'),
      ...(tabStopOnly ? [] : content.querySelectorAll('[tabindex]:not([aria-disabled="true"])')),
    ]);

    // Skip an element that can’t take the focus, e.g. a hidden one
    const focused = candidates.some((element) => {
      element.focus();

      return document.activeElement === element;
    });

    if (!focused && !tabStopOnly) {
      content.tabIndex = -1;
      content.focus();
    }

    return focused;
  };

  // Keep the `open` prop and the instance in sync both ways. The instance opens the popup when
  // the anchor is activated, and closes it when the backdrop or an item is clicked, or Escape is
  // pressed; the prop is what a consumer such as `<Combobox>` or `<MenuItem>` toggles from its own
  // controls. The instance has to follow the prop as well, because it’s the instance that handles
  // the dismissal, and it ignores a popup it doesn’t know to be open.
  $effect(() => {
    if (popupInstance) {
      open = popupInstance.open;
    }
  });

  $effect(() => {
    if (popupInstance) {
      popupInstance.restoreFocus = !keepFocus;
    }
  });

  $effect(() => {
    if (popupInstance && popupInstance.open !== open) {
      popupInstance.open = open;
    }
  });

  $effect(() => {
    if (parentDialogElement && !dialogElement && content) {
      dialogElement = parentDialogElement;
      dialogElement.append(content);
    }
  });

  // The instance must be created as soon as the anchor is available, without waiting for the
  // `<dialog>` element, because it’s the instance that listens to the anchor and opens the popup —
  // and therefore causes the element to be mounted in the first place
  $effect(() => {
    if (anchor && !popupInstance) {
      popupInstance = activatePopup(anchor, undefined, position, positionBaseElement);
      contentType = anchor.getAttribute('aria-haspopup') ?? undefined;
    }
  });

  // The base element is often bound with `bind:this`, so it’s still undefined when the instance is
  // created, and either prop can change later
  $effect(() => {
    const instance = popupInstance;
    const newPosition = position;
    const newBaseElement = positionBaseElement;

    // Positioning reads and writes the instance’s own state, which must not re-run this
    untrack(() => instance?.setPosition(newPosition, newBaseElement));
  });

  // Cancel the close scheduled when the pointer left a nested popup once the popup is closed or
  // opened some other way. It would otherwise close a submenu that has just been reopened
  $effect(() => {
    void open;

    return () => {
      window.clearTimeout(hoveredTimeout);
    };
  });

  // Attach the `<dialog>` element to the instance whenever it’s mounted, and detach it when it’s
  // unmounted, which happens on every close. The content element is passed alongside it, because
  // a nested popup shares the `<dialog>` with its parent and only the content is its own.
  $effect(() => {
    if (popupInstance && dialogElement && content) {
      popupInstance.attachPopupElement(dialogElement, content, {
        nested: !!parentDialogElement,
        // With `keepFocus`, the page can still be scrolled while the popup is open, and the content
        // can change as the user types in the anchor, e.g. a list of search results
        followAnchor: keepFocus,
      });

      return () => {
        popupInstance?.detachPopupElement();
      };
    }

    return undefined;
  });

  // The position can only be calculated once the content is in the DOM tree, so it has to be
  // (re)checked here rather than in the instance’s `open` setter, which runs before the mount
  $effect(() => {
    if (open && dialogElement) {
      popupInstance?.checkPosition();
    }
  });

  const touch = $derived(touchOptimized && touchEnabled);

  /**
   * The `popover` attribute on the content. With {@link keepFocus}, the `<dialog>` is not in the
   * top layer. If the anchor is in a popover, which is, like the URL field of the floating link
   * editor, the content has to be a popover as well, or it would be shown behind that one.
   * @type {'manual' | undefined}
   */
  const popover = $derived(
    open && keepFocus && anchor?.closest(':popover-open') ? 'manual' : undefined,
  );

  onMount(() => {
    touchEnabled = globalThis.matchMedia('(pointer: coarse)').matches;

    return () => {
      popupInstance?.destroy?.();
      globalThis.clearTimeout(hoveredTimeout);
    };
  });
</script>

{#snippet contentWrapper()}
  <div
    bind:this={
      () => content,
      (el) => {
        content = el;
        boundContent = el;
      }
    }
    hidden={!open}
    role="none"
    {popover}
    class={['content', className, contentType, { touch, nested: !!parentDialogElement }]}
    style:inset={popupInstance?.style.inset}
    style:z-index={popupInstance?.style.zIndex}
    style:min-width={popupInstance?.style.minWidth}
    style:max-width={popupInstance?.style.maxWidth}
    style:max-height={popupInstance?.style.height}
    style:visibility={popupInstance?.style.inset ? undefined : 'hidden'}
    onmousedown={(event) => {
      // The anchor keeps the focus while the content, including its padding, is pressed
      if (keepFocus) {
        event.preventDefault();
      }
    }}
    onmouseenter={() => {
      hovered = true;

      if (parentDialogElement) {
        window.clearTimeout(hoveredTimeout);
      }
    }}
    onmouseleave={() => {
      hovered = false;

      if (parentDialogElement) {
        hoveredTimeout = window.setTimeout(() => {
          // The pointer may have moved back to the item the submenu belongs to
          if (!anchor?.matches(':hover')) {
            open = false;
          }
        }, 200);
      }
    }}
  >
    {@render children?.()}
  </div>
{/snippet}

{#if parentDialogElement}
  {@render contentWrapper()}
{:else}
  <Modal
    {...restProps}
    bind:dialog={dialogElement}
    role="none"
    class="popup"
    bind:open
    showBackdrop={showBackdrop ?? touch}
    lightDismiss={true}
    modal={!keepFocus}
    {keepFocus}
    onOpen={async (event) => {
      onOpen?.(event);

      if (keepFocus) {
        // The `<dialog>` is in its place by now. Moving it later would hide the popover
        if (popover) {
          content?.showPopover();
          // The content had no size to position it with until now
          popupInstance?.checkPosition();
        }

        return;
      }

      // Move the focus into the content as soon as it’s rendered, if it holds a control that’s
      // already in the tab order, like the search box of a dropdown list: a key typed right after
      // the popup opens would otherwise be lost
      await tick();

      if (!content || focusContent({ tabStopOnly: true })) {
        return;
      }

      // Otherwise wait for a composite widget, such as a menu, to put one of its items in the tab
      // order, which it does a moment later
      await sleep(100);

      // Leave the focus alone if the user has already moved it within the content
      if (content && !content.contains(document.activeElement)) {
        focusContent();
      }
    }}
  >
    {@render contentWrapper()}
  </Modal>
{/if}

<style lang="scss">
  @use '../../styles/mixins';

  .content {
    position: absolute;
    overflow-y: auto;
    outline-width: 0 !important;
    width: auto;
    transition-property: opacity, transform;

    @include mixins.popup-surface;

    // Undo the default styles of a popover, which is placed in the middle of the viewport
    &[popover] {
      position: fixed;
      margin: 0;
      padding: 0;
    }

    // Move the border and padding of the widget inside to the popup itself
    @each $widget in menu, listbox, tree {
      &.#{$widget} {
        @include mixins.popup-border($widget);

        padding: var(--sui-#{$widget}-padding, 4px);

        :global {
          .sui.#{$widget} {
            @if $widget == tree {
              margin: 0;
            }

            border-width: 0;
            border-radius: 0;
            padding: 0;
            background-color: transparent;
          }
        }
      }
    }

    // Hand the scrolling down to the option list rather than doing it here. The popup is capped at
    // the space available around the anchor, and scrolling it as a whole would carry the combobox’s
    // filter out of the dropdown along with the options it filters.
    &.combobox {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    &.touch {
      position: static;
      border-width: 0 !important;
      border-radius: var(--sui-border-radius-md) !important;
      padding: 8px;
      min-width: 320px !important;
      max-width: calc(100dvw - 32px) !important;
      max-height: calc(100dvh - 32px) !important;

      :global(dialog.open) & {
        transform: scale(100%) !important;
      }

      :global(dialog:where(.modal):not(.open)) & {
        transform: scale(90%);
      }

      &.combobox {
        :global {
          .sui.listbox {
            gap: 4px;
            padding: 8px 4px !important;
          }
        }
      }
    }

    :global(dialog.open) & {
      transition-duration: 50ms;
      opacity: 1;
      transform: translateY(2px);
    }

    :global(dialog:where(.modal):not(.open)) & {
      transition-duration: 300ms;
      opacity: 0;
      transform: translateY(-8px);
    }

    // A submenu opens beside its parent item, so move it up (or down, when it’s aligned with the
    // item’s bottom instead) by its own border and padding to line up its first (or last) item with
    // the parent item, and leave out the small drop that a dropdown makes as it opens
    &.nested.menu {
      margin-block: calc(-1 * (var(--sui-menu-border-width, 1px) + var(--sui-menu-padding, 4px)));

      :global(dialog.open) & {
        transform: none;
      }
    }
  }
</style>
