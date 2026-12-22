/* eslint-disable jsdoc/require-jsdoc */

import { describe, expect, it, vi } from 'vitest';

import { DeferredScroll, scrollIntoViewIfNeeded, scrollPanelIntoView } from './scroll.js';

/**
 * Create a tab panel, optionally inside a `<TabPanels>` container, at the given horizontal offset
 * from the container.
 * @param {object} [options] Options.
 * @param {boolean} [options.inTabPanels] Whether to put the panel in a `.tab-panels` container.
 * @param {number} [options.offset] Horizontal offset of the panel from the container.
 * @returns {{ panel: HTMLElement, container: HTMLElement }} Elements.
 */
const createPanel = ({ inTabPanels = true, offset = 0 } = {}) => {
  const container = document.createElement('div');
  const panel = document.createElement('div');

  if (inTabPanels) {
    container.className = 'sui tab-panels';
  }

  container.append(panel);
  container.getBoundingClientRect = () => /** @type {DOMRect} */ ({ left: 100 });
  panel.getBoundingClientRect = () => /** @type {DOMRect} */ ({ left: 100 + offset });
  container.scrollBy = vi.fn();
  panel.scrollIntoView = vi.fn();

  return { panel, container };
};

describe('scrollPanelIntoView()', () => {
  it('should slide the TabPanels container to the panel, scrolling nothing else', () => {
    const { panel, container } = createPanel({ offset: 640 });

    scrollPanelIntoView(panel);
    expect(container.scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 640, behavior: 'auto' });
    expect(panel.scrollIntoView).not.toHaveBeenCalled();
  });

  it('should leave a panel already in view as it is', () => {
    const { panel, container } = createPanel();

    scrollPanelIntoView(panel);
    expect(container.scrollBy).not.toHaveBeenCalled();
  });

  it('should not scroll a panel outside a TabPanels container, e.g. a tall one in a page', () => {
    const { panel, container } = createPanel({ inTabPanels: false, offset: 640 });

    scrollPanelIntoView(panel);
    expect(container.scrollBy).not.toHaveBeenCalled();
    expect(panel.scrollIntoView).not.toHaveBeenCalled();

    // Nor one without a parent
    expect(() => scrollPanelIntoView(document.createElement('div'))).not.toThrow();
  });
});

describe('scrollIntoViewIfNeeded()', () => {
  it('should scroll the element into view by as little as possible', () => {
    const element = document.createElement('div');

    element.scrollIntoView = vi.fn();
    scrollIntoViewIfNeeded(element);
    expect(element.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'auto',
    });
  });
});

describe('DeferredScroll', () => {
  const createGroup = () => {
    const group = document.createElement('div');
    const member = document.createElement('div');

    member.scrollIntoView = vi.fn();
    group.append(member);
    document.body.append(group);

    return { group, member };
  };

  it('should scroll after a delay, and only for the latest call', () => {
    vi.useFakeTimers();

    const { group, member } = createGroup();
    const other = document.createElement('div');
    const scroll = new DeferredScroll(group);

    other.scrollIntoView = vi.fn();
    group.append(other);
    scroll.schedule({ members: [member] });
    scroll.schedule({ members: [other] });
    vi.advanceTimersByTime(299);
    expect(other.scrollIntoView).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(other.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(member.scrollIntoView).not.toHaveBeenCalled();
    group.remove();
    vi.useRealTimers();
  });

  it('should not scroll once canceled, or after the user turns elsewhere', () => {
    vi.useFakeTimers();

    const { group, member } = createGroup();
    const scroll = new DeferredScroll(group);

    scroll.schedule({ members: [member] });
    scroll.cancel();
    vi.advanceTimersByTime(300);
    scroll.schedule({ members: [member] });
    document.dispatchEvent(new Event('wheel'));
    vi.advanceTimersByTime(300);
    expect(member.scrollIntoView).not.toHaveBeenCalled();
    group.remove();
    vi.useRealTimers();
  });
});
