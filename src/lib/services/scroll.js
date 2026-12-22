/**
 * Scrolling helpers shared by the composite widgets.
 */

/**
 * Scroll the given element into view if needed, by as little as possible. Falls back to the legacy
 * boolean argument on a browser that rejects the options object.
 * @internal
 * @param {HTMLElement} element Element to be scrolled into view.
 */
export const scrollIntoViewIfNeeded = (element) => {
  try {
    element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  } catch {
    element.scrollIntoView(true);
  }
};

/**
 * Bring a shown tab panel into view within its `<TabPanels>` container, which lays the panels side
 * by side and slides between them. Unlike `scrollIntoView()`, it scrolls nothing else: a panel
 * taller than the viewport would otherwise scroll the page, or any scrollable ancestor, until its
 * top reached the top of the view, hiding the tabs above it. A panel outside such a container is
 * shown in place of the others, so it needs no scrolling.
 * @internal
 * @param {HTMLElement} panel Tab panel.
 */
export const scrollPanelIntoView = (panel) => {
  const container = panel.parentElement;

  if (!container?.classList.contains('tab-panels')) {
    return;
  }

  const offset = panel.getBoundingClientRect().left - container.getBoundingClientRect().left;

  if (offset) {
    container.scrollBy({ left: offset, behavior: 'auto' });
  }
};

/**
 * Delayed scrolling of the members of a composite widget and the panels they control.
 */
export class DeferredScroll {
  /**
   * Root element of the widget the members belong to.
   * @type {HTMLElement}
   */
  #group;

  /**
   * Timer for the pending {@link schedule} call, if any.
   * @type {ReturnType<typeof setTimeout> | undefined}
   */
  #timer = undefined;

  /**
   * Listeners watching for the user turning elsewhere before the pending
   * {@link schedule} call runs, if any.
   * @type {AbortController | undefined}
   */
  #listeners = undefined;

  /**
   * Initialize a new `DeferredScroll` instance.
   * @param {HTMLElement} group Widget root element.
   */
  constructor(group) {
    this.#group = group;
  }

  /**
   * Scroll the given elements into view after a short delay, replacing any pending scroll, so a
   * key held down doesn’t queue a scroll for every member it passes and jump back to an old one. A
   * panel is only brought into view within its `<TabPanels>` container, see
   * {@link scrollPanelIntoView}. The members are left where they are once the user turns elsewhere
   * in the meantime, by scrolling, or by pressing or moving focus outside the group, as scrolling
   * them back into view would then pull the page or list away from what the user is doing, and
   * close a popup opened there.
   * @param {object} elements Elements to scroll into view.
   * @param {HTMLElement[]} [elements.members] Members of the group, scrolled into view as needed.
   * @param {HTMLElement[]} [elements.panels] Panels the members control.
   */
  schedule({ members = [], panels = [] }) {
    this.cancel();

    let scrollMembers = true;

    if (members.length) {
      const listeners = new AbortController();

      /**
       * Keep the members where they are when the user scrolls anywhere, or presses or focuses
       * something outside the group. A press on the group itself rather than a member, which is
       * on its scrollbar or between members, counts as outside.
       * @param {Event} event `wheel`, `touchmove`, `pointerdown` or `focusin` event.
       */
      const onUserAction = (event) => {
        const { type } = event;
        // The document sees an event from a shadow tree as coming from its host, so check where
        // it really comes from
        const [origin] = event.composedPath();

        if (
          type === 'wheel' ||
          type === 'touchmove' ||
          (type === 'pointerdown' && origin === this.#group) ||
          !this.#group.contains(/** @type {Node} */ (origin))
        ) {
          scrollMembers = false;
          listeners.abort();
        }
      };

      // Listen on the group’s own document, which may not be the one this script runs in
      ['wheel', 'touchmove', 'pointerdown', 'focusin'].forEach((type) => {
        this.#group.ownerDocument.addEventListener(type, onUserAction, {
          capture: true,
          passive: true,
          signal: listeners.signal,
        });
      });

      this.#listeners = listeners;
    }

    this.#timer = globalThis.setTimeout(() => {
      this.cancel();
      panels.forEach(scrollPanelIntoView);

      if (scrollMembers) {
        members.forEach(scrollIntoViewIfNeeded);
      }
    }, 300);
  }

  /**
   * Cancel the pending {@link schedule} call, if any.
   */
  cancel() {
    globalThis.clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#listeners?.abort();
    this.#listeners = undefined;
  }
}
