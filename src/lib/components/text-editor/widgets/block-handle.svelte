<!--
  @component
  Handle on the top-level block under the pointer, or where the caret is, to move the block by
  dragging it, or with the Move Up and Move Down items of the menu it opens, which is the way to do
  it on a touch screen. With the keyboard, Alt+Up and Alt+Down move the blocks in the selection. It
  works the same way as in the Lexical Playground.
  @see https://playground.lexical.dev/
-->
<script>
  import { _ } from '@sveltia/i18n';
  import {
    $getSelection as getSelection,
    HISTORY_PUSH_TAG,
    $isRangeSelection as isRangeSelection,
    SKIP_DOM_SELECTION_TAG,
    SKIP_SCROLL_INTO_VIEW_TAG,
  } from 'lexical';
  import { getContext, onMount } from 'svelte';
  import { on } from 'svelte/events';
  import Icon from '../../icon/icon.svelte';
  import MenuButton from '../../menu/menu-button.svelte';
  import MenuItem from '../../menu/menu-item.svelte';
  import Menu from '../../menu/menu.svelte';
  import {
    $getBlockKeyOf as getBlockKeyOf,
    $getBlockKeys as getBlockKeys,
    $moveBlock as moveBlock,
    getBlockIndexAt,
  } from '../editing/block-move.js';
  import { registerBlockShortcuts } from '../editing/block-shortcuts.js';
  import { mergeUnregisters } from '../utils.js';
  import { createBlockDrag } from './block-drag.svelte.js';
  import { getBlockRects, getHandlePosition, getRectIn } from './block-rects.js';

  /**
   * @import { TextEditorStore } from '#lib/typedefs.js';
   */

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  /**
   * A reference to the element positioning the handle.
   * @type {HTMLElement | undefined}
   */
  let container = $state();
  /**
   * Keys of the top-level blocks.
   * @type {string[]}
   */
  let blockKeys = $state.raw([]);
  /** Key of the block under the pointer, if any. */
  let hoveredKey = $state(/** @type {string | null} */ (null));
  /** Key of the block the caret is in, if any. */
  let caretKey = $state(/** @type {string | null} */ (null));
  /** Key of the block being dragged, or acted on with the menu or the focused handle. */
  let heldKey = $state(/** @type {string | null} */ (null));
  /** Whether the editor, or the handle, has the focus. */
  let hasFocus = $state(false);
  /**
   * Position of the handle relative to the editor wrapper.
   * @type {{ top: number, left: number, rtl: boolean } | undefined}
   */
  let position = $state.raw();
  const key = $derived(heldKey ?? hoveredKey ?? (hasFocus ? caretKey : null));
  const index = $derived(key ? blockKeys.indexOf(key) : -1);
  const show = $derived(index > -1 && !!position && editorStore.useRichText);
  const style = $derived(position ? `top: ${position.top}px; left: ${position.left}px` : undefined);

  /**
   * Get the editor wrapper, which the handle is positioned against.
   * @returns {HTMLElement | null | undefined} Wrapper.
   */
  const getWrapper = () => container?.parentElement;

  /**
   * Get the editor root.
   * @returns {HTMLElement | null | undefined} Root.
   */
  const getRootElement = () => editorStore.editor?.getRootElement();

  /**
   * Move the handle beside the first line of its block.
   */
  const reposition = () => {
    const wrapper = getWrapper();
    const root = getRootElement();
    const block = key ? editorStore.editor?.getElementByKey(key) : undefined;

    if (!wrapper || !root || !block) {
      position = undefined;

      return;
    }

    const rootStyle = getComputedStyle(root);
    const rtl = rootStyle.direction === 'rtl';

    position = getHandlePosition({
      blockRect: getRectIn(wrapper, block),
      rootRect: getRectIn(wrapper, root),
      lineHeight: Number.parseFloat(getComputedStyle(block).lineHeight) || 24,
      // Measure the button, whose height the style sheet sets. It has none while the handle is
      // hidden
      height: container?.querySelector('button')?.offsetHeight || 24,
      padding: Number.parseFloat(rtl ? rootStyle.paddingRight : rootStyle.paddingLeft),
      rtl,
    });
  };

  /**
   * Read the top-level blocks and the block the caret is in.
   */
  const readState = () => {
    editorStore.editor?.getEditorState().read(() => {
      const selection = getSelection();

      blockKeys = getBlockKeys();
      caretKey = isRangeSelection(selection) ? getBlockKeyOf(selection.anchor.getNode()) : null;
    });
  };

  /**
   * Move the block into the given gap.
   * @param {string} blockKey Node key.
   * @param {number} gap Gap index.
   */
  const move = (blockKey, gap) => {
    const { editor } = editorStore;
    const focused = document.activeElement === getRootElement();

    editor?.update(
      () => {
        moveBlock(blockKey, gap);
      },
      {
        discrete: true,
        // Make the move a step of its own to undo. Leave the DOM selection alone unless the editor
        // has the focus, or it would take the focus from the handle
        tag: [
          HISTORY_PUSH_TAG,
          SKIP_SCROLL_INTO_VIEW_TAG,
          ...(focused ? [] : [SKIP_DOM_SELECTION_TAG]),
        ],
      },
    );
  };

  /**
   * Check whether the menu opened from the handle is open.
   * @returns {boolean} Result.
   */
  const isMenuOpen = () => !!container?.querySelector('[aria-expanded="true"]');

  const drag = createBlockDrag({
    // eslint-disable-next-line jsdoc/require-jsdoc
    getEditor: () => editorStore.editor,
    getWrapper,
    // eslint-disable-next-line jsdoc/require-jsdoc
    getBlockKeys: () => blockKeys,
    // Keep the pressed block under the handle
    // eslint-disable-next-line jsdoc/require-jsdoc
    onPress: (blockKey) => {
      heldKey = blockKey;
    },
    // eslint-disable-next-line jsdoc/require-jsdoc
    onRelease: () => {
      heldKey = null;
    },
    onDrop: move,
    onScroll: reposition,
    onStop: reposition,
  });

  /**
   * Move the block under the handle one step up or down.
   * @param {-1 | 1} step `-1` to move up, `1` to move down.
   */
  const moveBy = (step) => {
    if (key) {
      const blockKey = key;

      heldKey = blockKey;
      // Moving down, the gap is the one after the next block
      move(blockKey, step < 0 ? index - 1 : index + 2);

      // In fullscreen mode, the handle is hidden along with a block moved out of view, which would
      // also drop the focus
      if (editorStore.fullscreen) {
        const block = editorStore.editor?.getElementByKey(blockKey);
        const root = getRootElement();

        if (block && root) {
          // A block taller than the view is scrolled to its start, where the handle is
          block.scrollIntoView({
            block: block.offsetHeight > root.clientHeight ? 'start' : 'nearest',
            behavior: 'instant',
          });
          reposition();
        }
      }
    }
  };

  /**
   * Show the handle on the block under the mouse pointer.
   * @param {PointerEvent} event `pointermove` event.
   */
  const onWrapperPointerMove = ({ clientY, pointerType, target }) => {
    const root = getRootElement();

    // Keep the handle where it is while the pointer is on it, or a block is dragged or has its menu
    // open
    if (
      pointerType !== 'mouse' ||
      drag.dragging ||
      isMenuOpen() ||
      !root ||
      container?.contains(/** @type {Node} */ (target))
    ) {
      return;
    }

    heldKey = null;

    const { top, bottom } = root.getBoundingClientRect();

    const blockIndex =
      clientY < top || clientY > bottom
        ? -1
        : getBlockIndexAt(getBlockRects(editorStore.editor, blockKeys), clientY);

    hoveredKey = blockKeys[blockIndex] ?? null;
    // The block may have moved without the editor resizing
    reposition();
  };

  /**
   * Timer to check the focus once it has settled.
   * @type {number | undefined}
   */
  let focusTimer;

  /**
   * Check whether the editor or the handle has the focus, once it has settled. While it moves, it’s
   * on `<body>` for a moment.
   */
  const updateFocus = () => {
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(() => {
      const { activeElement } = document;

      // Hold the block while the handle or its menu has the focus, so Tab and the menu act on it
      const onHandle =
        !!container?.contains(activeElement) ||
        isMenuOpen() ||
        activeElement
          ?.closest('[data-block-handle-menu]')
          ?.getAttribute('data-block-handle-menu') === editorStore.editorId;

      hasFocus = onHandle || activeElement === getRootElement();

      if (!drag.dragging) {
        heldKey = onHandle ? (heldKey ?? key) : null;
      }
    });
  };

  $effect(() => {
    // Follow the handle whenever it belongs to another block
    void [key, blockKeys];
    reposition();
  });

  $effect(() => {
    const { editor } = editorStore;

    // The root initializes the editor before this first runs
    /* v8 ignore next 3 */
    if (!editor) {
      return undefined;
    }

    const wrapper = /** @type {HTMLElement} */ (getWrapper());

    readState();

    return mergeUnregisters(
      registerBlockShortcuts(editor),
      editor.registerUpdateListener(() => {
        readState();
        reposition();
      }),
      editor.registerRootListener((root) => {
        if (!root) {
          return undefined;
        }

        const resizeObserver = new ResizeObserver(reposition);

        resizeObserver.observe(root);

        // Follow the block when the content is scrolled, as it is in fullscreen mode
        /**
         * Follow the content with the handle, and the drop line while a block is dragged.
         */
        const onScroll = () => {
          reposition();
          drag.update();
        };

        return mergeUnregisters(on(root, 'scroll', onScroll, { capture: true }), () => {
          resizeObserver.disconnect();
        });
      }),
      on(wrapper, 'pointermove', onWrapperPointerMove),
      on(wrapper, 'pointerleave', () => {
        hoveredKey = null;
      }),
    );
  });

  onMount(() => {
    const unregister = mergeUnregisters(
      on(window, 'resize', reposition),
      on(document, 'focusin', updateFocus),
      on(document, 'focusout', updateFocus),
    );

    return () => {
      window.clearTimeout(focusTimer);
      drag.destroy();
      unregister();
    };
  });
</script>

<!--
  The `mousedown` listener isn’t an interaction with the element: it only keeps the focus in the
  editor when the handle is pressed. The `click` listener drops the click that ends a drag, before
  it can open the menu.
-->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  role="none"
  class="block-handle"
  class:rtl={position?.rtl}
  class:dragging={drag.dragging}
  hidden={!show}
  {style}
  bind:this={container}
  onmousedown={(event) => {
    event.preventDefault();
  }}
  onpointerdown={(event) => {
    drag.press(event, key);
  }}
  onclickcapture={drag.onClick}
>
  <MenuButton
    iconic
    size="small"
    variant="ghost"
    popupPosition={position?.rtl ? 'bottom-right' : 'bottom-left'}
    aria-label={_('_sui.text_editor.show_block_options')}
    aria-controls={editorStore.controlId}
  >
    {#snippet endIcon()}
      <Icon name="drag_indicator" />
    {/snippet}
    {#snippet popup()}
      <div role="none" data-block-handle-menu={editorStore.editorId}>
        <Menu ariaLabel={_('_sui.text_editor.block_options')}>
          <MenuItem
            label={_('_sui.text_editor.move_up')}
            disabled={index < 1}
            onclick={() => {
              moveBy(-1);
            }}
          />
          <MenuItem
            label={_('_sui.text_editor.move_down')}
            disabled={index === -1 || index >= blockKeys.length - 1}
            onclick={() => {
              moveBy(1);
            }}
          />
        </Menu>
      </div>
    {/snippet}
  </MenuButton>
</div>
{#if drag.dropLine}
  <div
    class="block-drop-line"
    role="none"
    style="top: {drag.dropLine.top}px; left: {drag.dropLine.left}px; width: {drag.dropLine.width}px"
  ></div>
{/if}

<style lang="scss">
  .block-handle {
    position: absolute;
    z-index: 1;

    &.rtl {
      translate: -100% 0;
    }

    &[hidden] {
      display: none;
    }

    :global {
      .sui.button {
        margin: 0;
        padding: 0;
        width: 24px;
        min-width: 24px;
        height: 24px;
        color: var(--sui-color-text-tertiary);
        cursor: grab;
        // Dragging the handle must not scroll the page on a touch screen
        touch-action: none;
      }
    }

    &.dragging :global(.sui.button) {
      cursor: grabbing;
    }
  }

  .block-drop-line {
    position: absolute;
    z-index: 1;
    border-radius: 2px;
    height: 3px;
    background-color: var(--sui-color-accent);
    translate: 0 -50%;
    pointer-events: none;
  }
</style>
