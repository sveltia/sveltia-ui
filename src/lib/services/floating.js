/**
 * Helpers for a small panel floating next to some text or an element, rendered in the top layer
 * with the Popover API, such as the emoji suggestions, the link editor and a tooltip. A popup
 * opened from a button or a field is a `<Popup>` instead.
 */

import { isRTL } from '@sveltia/i18n';
import { on } from 'svelte/events';

/**
 * @import { AnchorRect } from '#lib/typedefs.js';
 */

/**
 * Gap between the panel and its anchor.
 */
const ANCHOR_GAP = 4;

/**
 * Minimum margin between the panel and the viewport edges.
 */
export const VIEWPORT_MARGIN = 8;

/**
 * @typedef {object} FloatingPosition
 * @property {string | undefined} top CSS `top`, when the panel hangs below the anchor.
 * @property {string | undefined} bottom CSS `bottom`, when the panel is flipped above the anchor.
 * @property {string} left CSS `left`.
 * @property {string} maxHeight CSS `max-height`.
 */

/**
 * Work out where to place a panel: below the anchor by default, flipped above it when there is more
 * room there and not enough below, and clamped to the viewport horizontally.
 *
 * The panel grows away from the start of the line, so it follows the reading direction rather than
 * reaching back across the text: in a right-to-left layout it hangs from the anchor’s right edge
 * and extends leftwards, mirroring what `activatePopup()` does for anchored popups.
 * @param {object} options Options.
 * @param {AnchorRect} options.anchorRect Viewport-relative bounds of the anchor.
 * @param {number} options.width Width of the panel in pixels.
 * @param {number} options.maxHeight The height the panel would like to have, in pixels.
 * @param {{ width: number, height: number }} [options.viewport] Size of the viewport in pixels. The
 * window’s by default.
 * @param {boolean} [options.rtl] Whether the layout is right-to-left. The app’s by default.
 * @returns {FloatingPosition} Position.
 */
export const getFloatingPosition = ({
  anchorRect,
  width,
  maxHeight,
  viewport = { width: window.innerWidth, height: window.innerHeight },
  rtl = isRTL(),
}) => {
  const spaceBelow = viewport.height - anchorRect.bottom;
  const spaceAbove = anchorRect.top;
  const flipped = spaceBelow < maxHeight + VIEWPORT_MARGIN && spaceAbove > spaceBelow;
  const anchorLeft = rtl ? anchorRect.right - width : anchorRect.left;

  return {
    top: flipped ? undefined : `${Math.round(anchorRect.bottom + ANCHOR_GAP)}px`,
    bottom: flipped ? `${Math.round(viewport.height - anchorRect.top + ANCHOR_GAP)}px` : undefined,
    left: `${Math.round(
      Math.max(VIEWPORT_MARGIN, Math.min(anchorLeft, viewport.width - width - VIEWPORT_MARGIN)),
    )}px`,
    maxHeight: `${Math.round(
      Math.min(maxHeight, (flipped ? spaceAbove : spaceBelow) - ANCHOR_GAP - VIEWPORT_MARGIN),
    )}px`,
  };
};

/**
 * Call the given function whenever the anchor of a panel may have moved: when the page or anything
 * in it is scrolled, or the window is resized.
 * @param {() => void} reposition Function to place the panel again.
 * @returns {() => void} Function to stop listening.
 */
export const onAnchorMove = (reposition) => {
  const removeListeners = [
    on(window, 'scroll', reposition, { capture: true, passive: true }),
    on(window, 'resize', reposition, { passive: true }),
  ];

  return () => {
    removeListeners.forEach((removeListener) => removeListener());
  };
};

/**
 * Show a `popover` element, if it’s not shown yet, in the top layer, where nothing around it can
 * clip it. It isn’t rendered until then, so it can only be measured afterwards.
 * @param {HTMLElement} element Element with the `popover` attribute.
 */
export const showInTopLayer = (element) => {
  if (!element.matches(':popover-open')) {
    element.showPopover();
  }
};
