/**
 * Dragging a block by its handle, with a line showing where it would land. It uses pointer events
 * rather than the HTML drag and drop API, so file drop zones and sortable lists don't react.
 */

import { on } from 'svelte/events';
import { startPointerDrag } from '../../../services/pointer-drag.js';
import { getDropGap, getGapPosition, isMovingGap } from '../editing/block-move.js';
import { getScrollParent, scrollNearEdge } from './auto-scroll.js';
import { getBlockRects, getRectIn } from './block-rects.js';

/**
 * @import { LexicalEditor } from 'lexical';
 */

/** How far the pointer has to move for a press to become a drag. */
const DRAG_THRESHOLD = 4;

/**
 * Create the drag state of a block handle. Call `destroy()` when the handle is removed.
 * @param {object} options Options.
 * @param {() => LexicalEditor | undefined} options.getEditor Get the editor.
 * @param {() => HTMLElement | null | undefined} options.getWrapper Get the element the drop line is
 * positioned against.
 * @param {() => string[]} options.getBlockKeys Get the keys of the top-level blocks.
 * @param {(key: string) => void} options.onPress Called when the handle of a block is pressed.
 * @param {() => void} options.onRelease Called when the press ends with nothing left to hold the
 * block for: after a drag, or when the press is cancelled.
 * @param {(key: string, gap: number) => void} options.onDrop Called to move the dropped block.
 * @param {() => void} options.onScroll Called after the pane is scrolled.
 * @param {() => void} options.onStop Called after the pointer is let go.
 * @returns {{ readonly dragging: boolean,
 * readonly dropLine: { top: number, left: number, width: number } | undefined,
 * press: (event: PointerEvent, key: string | null) => void, onClick: (event: MouseEvent) => void,
 * update: () => void, destroy: () => void }} Drag state.
 */
export const createBlockDrag = ({
  getEditor,
  getWrapper,
  getBlockKeys,
  onPress,
  onRelease,
  onDrop,
  onScroll,
  onStop,
}) => {
  /** Whether a block is being dragged. */
  let dragging = $state(false);
  /**
   * Position of the line showing where a dragged block would land, relative to the wrapper.
   * @type {{ top: number, left: number, width: number } | undefined}
   */
  let dropLine = $state.raw();
  /**
   * The pressed block, and the position of the pointer when it was pressed and since.
   * @type {{ key: string, startX: number, startY: number, y: number } | undefined}
   */
  let pointer;
  /**
   * Gap the dragged block would be dropped in.
   * @type {number | undefined}
   */
  let dropGap;
  /**
   * Element scrolling the editor, found when the drag starts.
   * @type {Element | undefined}
   */
  let scroller;
  /** @type {(() => void) | undefined} */
  let stopDrag;
  /** @type {(() => void) | undefined} */
  let removeKeyListener;
  /** @type {number | undefined} */
  let scrollFrame;
  /** Whether to ignore the `click` event fired at the end of a drag. */
  let suppressClick = false;

  /**
   * Update the drop line for the pointer position.
   */
  const updateDropLine = () => {
    const wrapper = getWrapper();
    const root = getEditor()?.getRootElement();

    if (!pointer || !wrapper || !root) {
      return;
    }

    const keys = getBlockKeys();
    const rects = getBlockRects(getEditor(), keys);
    const from = keys.indexOf(pointer.key);
    const gap = getDropGap(rects, pointer.y);

    if (from === -1 || !isMovingGap(from, gap)) {
      dropGap = undefined;
      dropLine = undefined;

      return;
    }

    const rootRect = getRectIn(wrapper, root);

    dropGap = gap;
    dropLine = {
      top: getGapPosition(rects, gap) - wrapper.getBoundingClientRect().top,
      left: rootRect.left + 8,
      width: rootRect.width - 16,
    };
  };

  /**
   * Scroll the pane while the dragged block is near its top or bottom edge.
   */
  const autoScroll = () => {
    if (!pointer || !scroller) {
      return;
    }

    if (scrollNearEdge(scroller, pointer.y)) {
      updateDropLine();
      onScroll();
    }

    scrollFrame = requestAnimationFrame(autoScroll);
  };

  /**
   * Cancel the drag with the Escape key, which would close the dialog the editor is in otherwise.
   * @param {KeyboardEvent} event `keydown` event.
   */
  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      // eslint-disable-next-line no-use-before-define
      reset();
    }
  };

  /**
   * End the drag, without moving the block.
   */
  const reset = () => {
    stopDrag?.();
    stopDrag = undefined;
    cancelAnimationFrame(scrollFrame ?? 0);
    removeKeyListener?.();
    removeKeyListener = undefined;
    pointer = undefined;
    scroller = undefined;
    dropGap = undefined;
    dropLine = undefined;

    if (dragging) {
      dragging = false;
      // A press without a drag keeps the block held, for the menu the click opens
      onRelease();
      // The pointer may still be down, e.g. after the Escape key, so it stays until the next press
      suppressClick = true;
    }

    onStop();
  };

  return {
    /**
     * Whether a block is being dragged.
     * @returns {boolean} Value.
     */
    get dragging() {
      return dragging;
    },
    /**
     * Position of the drop line, if it's shown.
     * @returns {{ top: number, left: number, width: number } | undefined} Value.
     */
    get dropLine() {
      return dropLine;
    },
    /**
     * Start following the pointer pressed on the handle.
     * @param {PointerEvent} event `pointerdown` event.
     * @param {string | null} key Key of the block the handle belongs to.
     */
    press: (event, key) => {
      const button = /** @type {HTMLElement} */ (event.target).closest('button');

      suppressClick = false;

      if (!button || event.button !== 0 || !key) {
        return;
      }

      // Another pointer, like a second finger, takes over, dropping what the first one was doing
      if (stopDrag) {
        reset();
        suppressClick = false;
      }

      onPress(key);
      pointer = { key, startX: event.clientX, startY: event.clientY, y: event.clientY };
      stopDrag = startPointerDrag(button, event, {
        /**
         * Drag the block once the pointer has moved far enough.
         * @param {PointerEvent} moveEvent `pointermove` event.
         */
        onMove: ({ clientX, clientY }) => {
          /* v8 ignore next 3 -- the drag is stopped along with the pointer */
          if (!pointer) {
            return;
          }

          pointer.y = clientY;

          if (!dragging) {
            if (Math.hypot(clientX - pointer.startX, clientY - pointer.startY) < DRAG_THRESHOLD) {
              return;
            }

            dragging = true;
            removeKeyListener = on(document, 'keydown', onKeyDown, { capture: true });
            scroller = getScrollParent(getEditor()?.getRootElement());
            scrollFrame = requestAnimationFrame(autoScroll);
          }

          updateDropLine();
        },
        /**
         * Drop the block when the pointer is released.
         * @param {PointerEvent} endEvent Event ending the drag.
         */
        onEnd: ({ type }) => {
          const blockKey = pointer?.key;
          const gap = dropGap;

          stopDrag = undefined;

          // A cancelled press opens no menu, so there is nothing to keep the block held for
          if (type !== 'pointerup') {
            onRelease();
          }

          reset();

          if (type === 'pointerup' && blockKey && gap !== undefined) {
            onDrop(blockKey, gap);
          }
        },
      });
    },
    /**
     * Drop the `click` event that ends a drag, before it can open the menu.
     * @param {MouseEvent} event `click` event.
     */
    onClick: (event) => {
      // A click from the keyboard or a script, with no `detail`, doesn't end a drag
      if (suppressClick && event.detail) {
        suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
    /** Move the drop line, if a block is being dragged, as the content has moved under it. */
    update: () => {
      if (dragging) {
        updateDropLine();
      }
    },
    /** Stop listening and following the pointer. */
    destroy: () => {
      stopDrag?.();
      cancelAnimationFrame(scrollFrame ?? 0);
      removeKeyListener?.();
    },
  };
};
