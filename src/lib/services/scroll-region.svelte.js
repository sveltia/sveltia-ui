/**
 * Keyboard access to a scrollable area, such as the body of a `<Dialog>`. An area that holds a
 * control can be scrolled from there, but one that only holds text has to take the focus itself.
 * Chrome and Firefox make such an area a tab stop on their own; Safari doesn’t, and none of them
 * gives it a role or name.
 */

import { createAttachmentKey } from 'svelte/attachments';
import { hasTabStop } from './focus.js';

/**
 * @import { Attachment } from 'svelte/attachments';
 */

/**
 * Attributes that can turn an element within the area into a tab stop, or the other way around,
 * including those that can show or hide it without changing the size of anything observed.
 */
const TAB_STOP_ATTRIBUTES = [
  'aria-disabled',
  'class',
  'contenteditable',
  'controls',
  'disabled',
  'hidden',
  'href',
  'inert',
  'open',
  'style',
  'tabindex',
];

/**
 * Check whether the content of the given element overflows it and can be scrolled by the user.
 * @param {HTMLElement} element Element.
 * @returns {boolean} Result.
 */
const isScrollable = (element) => {
  const { overflowX, overflowY } = getComputedStyle(element);
  const { scrollWidth, clientWidth, scrollHeight, clientHeight } = element;

  // These sizes are rounded, so a difference of a pixel doesn’t mean there’s anything to scroll
  return (
    (['auto', 'scroll'].includes(overflowY) && scrollHeight - clientHeight > 1) ||
    (['auto', 'scroll'].includes(overflowX) && scrollWidth - clientWidth > 1)
  );
};

/**
 * Get the topmost elements within the given one that have a box of their own, whose size can be
 * observed, looking through any wrapper with `display: contents`.
 * @param {Element} element Element.
 * @returns {Element[]} Elements.
 */
const getContentBoxes = (element) =>
  [...element.children].flatMap((child) =>
    getComputedStyle(child).display === 'contents' ? getContentBoxes(child) : [child],
  );

/**
 * Create an attachment that tells whether a scrollable area has to be focusable: its content
 * overflows, and holds nothing that can be reached with the Tab key. This is checked again whenever
 * the size or the content changes. An area that has the focus stays focusable until it loses it, so
 * the focus isn’t dropped out of the dialog.
 * @internal
 * @param {(focusable: boolean) => void} onCheck Function called with the result of each check.
 * @returns {Attachment<HTMLElement>} Attachment.
 */
export const watchScrollRegion = (onCheck) => (element) => {
  let focusable = false;
  /** Whether the elements in the area have changed since their sizes were last observed. */
  let contentChanged = false;
  /** @type {number | undefined} */
  let frame;
  /** @type {ResizeObserver} */
  let resizeObserver;

  /**
   * Observe the size of the area and its content, which can grow without the area doing so.
   */
  const observeSizes = () => {
    resizeObserver.disconnect();
    [element, ...getContentBoxes(element)].forEach((box) => {
      resizeObserver.observe(box);
    });
  };

  /**
   * Check whether the area has the focus. Unlike `:focus`, this holds while the window is inactive.
   * @returns {boolean} Result.
   */
  const hasFocus = () =>
    /** @type {Document | ShadowRoot} */ (element.getRootNode()).activeElement === element;

  /**
   * Check the area now.
   */
  const check = () => {
    focusable = (focusable && hasFocus()) || (isScrollable(element) && !hasTabStop(element));
    onCheck(focusable);
  };

  /**
   * Check the area before the next paint, once for all the changes made until then.
   */
  const scheduleCheck = () => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;

      if (contentChanged) {
        contentChanged = false;
        observeSizes();
      }

      check();
    });
  };

  const mutationObserver = new MutationObserver((mutations) => {
    contentChanged ||= mutations.some(({ type }) => type === 'childList');
    scheduleCheck();
  });

  // Don’t leave the first check to the observer, which waits for the browser to render a frame
  check();
  resizeObserver = new ResizeObserver(scheduleCheck);
  observeSizes();
  mutationObserver.observe(element, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: TAB_STOP_ATTRIBUTES,
  });
  element.addEventListener('blur', scheduleCheck);
  // Text placed directly in the area has no element whose size could be observed
  document.fonts.addEventListener('loadingdone', scheduleCheck);

  return () => {
    resizeObserver.disconnect();
    mutationObserver.disconnect();
    element.removeEventListener('blur', scheduleCheck);
    document.fonts.removeEventListener('loadingdone', scheduleCheck);

    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
  };
};

/**
 * Make a scrollable area in a `<Dialog>` or `<Drawer>` focusable while it has to be; see
 * {@link watchScrollRegion}. In that state, it’s a group named after the dialog, so a screen reader
 * has something to announce. It isn’t a `region` because that would add a landmark duplicating the
 * dialog itself.
 * @internal
 * @param {() => {
 * 'aria-label': string | undefined,
 * 'aria-labelledby': string | undefined,
 * }} getLabelAttrs Function to get the labelling attributes of the dialog.
 * @returns {{ readonly attrs: Record<string | symbol, any> }} Reactive attributes to spread onto
 * the area, including the attachment that watches it.
 */
export const createScrollRegion = (getLabelAttrs) => {
  let focusable = $state(false);
  const attachmentKey = createAttachmentKey();

  const watch = watchScrollRegion((result) => {
    focusable = result;
  });

  return {
    /**
     * Attributes of the area.
     * @returns {Record<string | symbol, any>} Attributes.
     */
    get attrs() {
      return {
        ...(focusable ? { role: 'group', tabindex: 0, ...getLabelAttrs() } : { role: 'none' }),
        [attachmentKey]: watch,
      };
    },
  };
};
