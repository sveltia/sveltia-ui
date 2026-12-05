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
