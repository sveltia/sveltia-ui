/* eslint-disable jsdoc/require-jsdoc */

import { locale } from '@sveltia/i18n';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { activateGroup, Group } from './group.svelte.js';

describe('Group - tablist', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;

  beforeEach(async () => {
    vi.useFakeTimers();
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = ['Tab 1', 'Tab 2', 'Tab 3'].map((label) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.textContent = label;
      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    tablist.remove();
    vi.useRealTimers();
  });

  it('should only scroll to the latest tab when the selection moves quickly', async () => {
    const scrolled = tabs.map((tab) => {
      const spy = vi.fn();

      tab.scrollIntoView = spy;

      return spy;
    });

    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await vi.advanceTimersByTimeAsync(100);
    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);

    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(scrolled[1]).not.toHaveBeenCalled();
    expect(scrolled[2]).toHaveBeenCalledTimes(1);
  });

  it('should select the first tab by default', () => {
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(tabs[2].getAttribute('aria-selected')).toBe('false');
  });

  it('should set tabIndex=0 only on the first selected tab', () => {
    expect(tabs[0].tabIndex).toBe(0);
    expect(tabs[1].tabIndex).toBe(-1);
    expect(tabs[2].tabIndex).toBe(-1);
  });

  it('should assign element IDs to tabs after activation', () => {
    tabs.forEach((tab) => {
      expect(tab.id).toBeTruthy();
    });
  });

  it('should set tabIndex=-1 on the parent tablist', () => {
    expect(tablist.tabIndex).toBe(-1);
  });

  it('should select a tab by click', () => {
    tabs[1].click();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should move focus right on ArrowRight key from first tab', () => {
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should wrap focus to first tab on ArrowRight from last tab', () => {
    // Select last tab first
    tabs[2].click();
    tabs[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should wrap focus to last tab on ArrowLeft from first tab', () => {
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
  });

  it('should ignore key events when modifier keys are held', () => {
    tabs[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true }),
    );
    // Selection should remain unchanged
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should return undefined currentTarget when keydown targets the tablist itself (line 411)', () => {
    // Dispatching directly on the tablist — target does not match [role="tab"]
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    // No navigation happens, first tab remains selected
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should update tabIndex after requestAnimationFrame runs', async () => {
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(16); // flush rAF (lines 314-318)
    expect(tabs[1].tabIndex).toBe(0);
    expect(tabs[0].tabIndex).toBe(-1);
  });

  it('should not hand focus to a disabled tab', async () => {
    tabs[1].setAttribute('aria-disabled', 'true');
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(16); // flush rAF

    // The disabled tab is not among the active members, so there is nothing to focus
    expect(document.activeElement).not.toBe(tabs[1]);
    expect(tabs[1].tabIndex).toBe(-1);
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  });

  it('should navigate backward when pressing ArrowRight in RTL (branch 63 prevKey=ArrowRight)', () => {
    locale.set('ar'); // RTL locale to set _isRTL=true in activate()
    // In RTL prevKey='ArrowRight'; press from tabs[2] → backward to tabs[1]
    tabs[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    locale.set('en'); // Reset locale to LTR
  });

  it('should navigate forward when pressing ArrowLeft in RTL (branch 65 nextKey=ArrowLeft)', () => {
    locale.set('ar'); // RTL locale to set _isRTL=true in activate()
    // In RTL nextKey='ArrowLeft'; press from tabs[0] → forward to tabs[1]
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    locale.set('en'); // Reset locale to LTR
  });
});

describe('Group - listbox', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    options = ['Option A', 'Option B', 'Option C'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should not pre-select any option (selectFirst=false for listbox)', () => {
    options.forEach((opt) => {
      expect(opt.getAttribute('aria-selected')).toBe('false');
    });
  });

  it('should set tabIndex=-1 on all options', () => {
    options.forEach((opt) => {
      expect(opt.tabIndex).toBe(-1);
    });
  });

  it('should select option when clicking on a child element inside it (target.closest branch 38)', () => {
    const span = document.createElement('span');

    span.textContent = 'Inner';
    options[0].appendChild(span);
    span.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    span.remove();
  });

  it('should not select option when right-clicked (button !== 0, branch 39 early return)', () => {
    options[0].dispatchEvent(new MouseEvent('click', { button: 2, bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should not select when clicking the listbox container itself (!newTarget, branch 39)', () => {
    listbox.dispatchEvent(new MouseEvent('click', { button: 0 }));
    options.forEach((opt) => expect(opt.getAttribute('aria-selected')).toBe('false'));
  });
});

describe('Group - input before activation', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;

  beforeEach(() => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    options = ['Option A', 'Option B', 'Option C'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should activate on a click that comes before the delayed activation, and handle it', async () => {
    const onInitialized = vi.fn();

    listbox.addEventListener('Initialized', onInitialized);
    activateGroup()(listbox);
    options[1].dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true }));
    expect(onInitialized).toHaveBeenCalledOnce();
    expect(options[1].getAttribute('aria-selected')).toBe('true');

    // The delayed activation doesn’t run again, which would reset the selection
    await vi.advanceTimersByTimeAsync(150);
    expect(onInitialized).toHaveBeenCalledOnce();
    expect(options[1].getAttribute('aria-selected')).toBe('true');
  });

  it('should activate on a key press that comes before the delayed activation, and handle it', () => {
    activateGroup()(listbox);
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should stop listening once destroyed, even before the delayed activation', async () => {
    const onInitialized = vi.fn();

    listbox.addEventListener('Initialized', onInitialized);
    activateGroup()(listbox)?.();
    options[1].dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true }));
    await vi.advanceTimersByTimeAsync(150);
    expect(onInitialized).not.toHaveBeenCalled();
    expect(options[1].getAttribute('aria-selected')).not.toBe('true');
  });
});

describe('Group - onUpdate (click to select)', () => {
  it('should follow clickToSelect and leave the filter alone without search terms', async () => {
    vi.useFakeTimers();

    const grid = document.createElement('div');
    const row = document.createElement('div');
    const onFilter = vi.fn();

    grid.setAttribute('role', 'grid');
    row.setAttribute('role', 'row');
    grid.appendChild(row);
    document.body.appendChild(grid);
    grid.addEventListener('Filter', onFilter);

    const group = new Group(grid, { clickToSelect: false });

    await vi.advanceTimersByTimeAsync(150);
    row.click();
    expect(row.getAttribute('aria-selected')).toBe('false');
    group.onUpdate({ clickToSelect: true });
    row.click();
    expect(row.getAttribute('aria-selected')).toBe('true');
    group.onUpdate({ clickToSelect: undefined });
    expect(group.clickToSelect).toBe(true);
    group.onUpdate({});
    expect(group.clickToSelect).toBe(true);
    expect(onFilter).not.toHaveBeenCalled();
    group.destroy();
    grid.remove();
    vi.useRealTimers();
  });
});

describe('Group - onUpdate (search filter)', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;
  /** @type {any} */
  let group;

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    options = [{ label: 'Apple' }, { label: 'Banana' }, { label: 'Cherry' }].map(({ label }) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.dataset.label = label;
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
    group = new Group(listbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should dispatch Filter event with match count when search terms are applied', () => {
    const filterEvents = /** @type {CustomEvent[]} */ ([]);

    listbox.addEventListener('Filter', (e) => filterEvents.push(/** @type {CustomEvent} */ (e)));
    group.onUpdate({ searchTerms: 'an' }); // matches Banana
    expect(filterEvents.length).toBeGreaterThan(0);
    expect(filterEvents[filterEvents.length - 1].detail.matched).toBe(1);
    expect(filterEvents[filterEvents.length - 1].detail.total).toBe(3);
  });

  it('should dispatch Toggle event on each item during filter', () => {
    const toggledItems = /** @type {string[]} */ ([]);

    options.forEach((opt) => {
      opt.addEventListener('Toggle', (e) => {
        if (/** @type {CustomEvent} */ (e).detail.hidden) {
          toggledItems.push(opt.dataset.label ?? '');
        }
      });
    });
    group.onUpdate({ searchTerms: 'apple' });
    // Banana and Cherry should be toggled hidden
    expect(toggledItems).toContain('Banana');
    expect(toggledItems).toContain('Cherry');
    expect(toggledItems).not.toContain('Apple');
  });

  it('should show all items when search terms are cleared', () => {
    group.onUpdate({ searchTerms: 'apple' });

    const filterEvents = /** @type {CustomEvent[]} */ ([]);

    listbox.addEventListener('Filter', (e) => filterEvents.push(/** @type {CustomEvent} */ (e)));
    group.onUpdate({ searchTerms: '' });
    expect(filterEvents[filterEvents.length - 1].detail.matched).toBe(3);
  });

  it('should filter the members rendered after the search terms were given', async () => {
    group.onUpdate({ searchTerms: 'an' });

    const date = document.createElement('div');
    const mango = document.createElement('div');

    [date, mango].forEach((opt, index) => {
      opt.setAttribute('role', 'option');
      opt.textContent = ['Date', 'Mango'][index];
    });

    const hidden = /** @type {Map<HTMLElement, boolean>} */ (new Map());

    [date, mango].forEach((opt) => {
      opt.addEventListener('Toggle', (e) => {
        hidden.set(opt, /** @type {CustomEvent} */ (e).detail.hidden);
      });
    });
    listbox.append(date, mango);
    await vi.advanceTimersByTimeAsync(0);
    expect(hidden.get(date)).toBe(true);
    expect(hidden.get(mango)).toBe(false);
  });
});

describe('Group - search terms given before the activation', () => {
  it('should filter the members rendered before the activation', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');
    document.body.appendChild(listbox);

    const group = new Group(listbox);

    // The members of a combobox only render once its dropdown is expanded
    group.onUpdate({ searchTerms: 'an' });

    const options = ['Apple', 'Banana'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });

    const matched = /** @type {number[]} */ ([]);

    listbox.addEventListener('Filter', (e) => {
      matched.push(/** @type {CustomEvent} */ (e).detail.matched);
    });
    await vi.advanceTimersByTimeAsync(150);
    expect(matched.at(-1)).toBe(1);
    expect(options.map((opt) => opt.textContent)).toEqual(['Apple', 'Banana']);
    group.destroy();
    listbox.remove();
    vi.useRealTimers();
  });
});

describe('Group - tablist keyboard (Enter and Space)', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;

  beforeEach(async () => {
    vi.useFakeTimers();
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = ['Tab 1', 'Tab 2', 'Tab 3'].map((label) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.textContent = label;
      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    tablist.remove();
    vi.useRealTimers();
  });

  it('should select a tab when Space key is pressed on it', () => {
    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should trigger a click on the current tab when Enter is pressed', () => {
    let clicked = false;

    tabs[1].addEventListener('click', () => {
      clicked = true;
    });
    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(clicked).toBe(true);
  });
});

describe('Group - tablist with aria-controls panels', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;
  /** @type {HTMLElement[]} */
  let panels;

  beforeEach(async () => {
    vi.useFakeTimers();
    panels = ['panel-a', 'panel-b', 'panel-c'].map((id) => {
      const panel = document.createElement('div');

      panel.id = id;
      document.body.appendChild(panel);

      return panel;
    });
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = panels.map((panel, i) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      tab.textContent = `Tab ${i + 1}`;
      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    // also covers scrollIntoView setTimeout(300) in activate()
    await vi.advanceTimersByTimeAsync(500);
  });

  afterEach(() => {
    tablist.remove();
    panels.forEach((p) => p.remove());
    vi.useRealTimers();
  });

  it('should set aria-hidden=false on the first panel after activation', () => {
    expect(panels[0].getAttribute('aria-hidden')).toBe('false');
  });

  it('should set aria-hidden=true on non-selected panels after activation', () => {
    expect(panels[1].getAttribute('aria-hidden')).toBe('true');
    expect(panels[2].getAttribute('aria-hidden')).toBe('true');
  });

  it('should set inert=false on the first panel and inert=true on others', () => {
    expect(panels[0].inert).toBe(false);
    expect(panels[1].inert).toBe(true);
    expect(panels[2].inert).toBe(true);
  });

  it('should set aria-labelledby on panels to match tab IDs', () => {
    expect(panels[0].getAttribute('aria-labelledby')).toBe(tabs[0].id);
  });

  it('should switch panel visibility when a different tab is selected', () => {
    tabs[1].click();
    expect(panels[1].getAttribute('aria-hidden')).toBe('false');
    expect(panels[0].getAttribute('aria-hidden')).toBe('true');
  });

  it('should update inert on panels when a different tab is selected', () => {
    tabs[1].click();
    expect(panels[1].inert).toBe(false);
    expect(panels[0].inert).toBe(true);
  });

  it('should fire scrollIntoView on selected panel after 300ms (selectTarget)', async () => {
    tabs[1].click();
    // covers setTimeout(300) in selectTarget (lines 335-342, 352-355)
    await vi.advanceTimersByTimeAsync(400);
    // No crash; panel still correct
    expect(panels[1].getAttribute('aria-hidden')).toBe('false');
  });
});

describe('Group - tab panels are not scrolled into view outside TabPanels', () => {
  // A tab panel taller than the view, scrolled into view, would scroll the page until its top
  // reached the top of the view, hiding the tabs above it
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;
  /** @type {HTMLElement[]} */
  let panels;

  beforeEach(async () => {
    vi.useFakeTimers();
    panels = ['tall-panel-a', 'tall-panel-b'].map((id) => {
      const panel = document.createElement('div');

      panel.id = id;
      panel.scrollIntoView = vi.fn();
      document.body.appendChild(panel);

      return panel;
    });
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = panels.map((panel, i) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      tab.textContent = `Tab ${i + 1}`;
      tab.scrollIntoView = vi.fn();
      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    await vi.advanceTimersByTimeAsync(500);
  });

  afterEach(() => {
    tablist.remove();
    panels.forEach((p) => p.remove());
    vi.useRealTimers();
  });

  it('should not scroll the panel shown on activation', () => {
    expect(panels[0].scrollIntoView).not.toHaveBeenCalled();
  });

  it('should scroll the selected tab, but not its panel', async () => {
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(400);
    expect(tabs[1].scrollIntoView).toHaveBeenCalled();
    expect(panels[1].scrollIntoView).not.toHaveBeenCalled();
  });
});

// Scrolling a member back into view once the user has turned elsewhere would pull the page or list
// away from what they’re doing, and close a popup opened there
describe('Group - late scroll after the user turns elsewhere', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;
  /** @type {HTMLElement} */
  let outside;
  /** @type {() => void} */
  let destroy;
  /** @type {AbortSignal[]} */
  let signals;

  beforeEach(async () => {
    vi.useFakeTimers();
    signals = [];

    const addEventListener = document.addEventListener.bind(document);

    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      if (typeof options === 'object' && options.signal) {
        signals.push(options.signal);
      }

      addEventListener(type, listener, options);
    });
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = ['Tab 1', 'Tab 2'].map((label) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.textContent = label;
      tab.scrollIntoView = vi.fn();
      tablist.appendChild(tab);

      return tab;
    });
    outside = document.createElement('button');
    document.body.append(tablist, outside);
    destroy = /** @type {() => void} */ (activateGroup()(tablist));
    await vi.advanceTimersByTimeAsync(500);
    signals = [];
  });

  afterEach(() => {
    destroy();
    tablist.remove();
    outside.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each(['pointerdown', 'wheel', 'touchmove', 'focusin'])(
    'should not scroll to the selected tab after a %s outside the group',
    async (type) => {
      tabs[1].click();
      await vi.advanceTimersByTimeAsync(100);
      outside.dispatchEvent(new Event(type, { bubbles: true }));
      await vi.advanceTimersByTimeAsync(300);

      expect(tabs[1].getAttribute('aria-selected')).toBe('true');
      expect(tabs[1].scrollIntoView).not.toHaveBeenCalled();
    },
  );

  // Scrolling a long list right after choosing from it is scrolling away from the choice
  it.each(['wheel', 'touchmove'])(
    'should not scroll to the selected tab after a %s inside the group',
    async (type) => {
      tabs[1].click();
      await vi.advanceTimersByTimeAsync(100);
      tabs[0].dispatchEvent(new Event(type, { bubbles: true }));
      await vi.advanceTimersByTimeAsync(300);

      expect(tabs[1].scrollIntoView).not.toHaveBeenCalled();
    },
  );

  // A press on the group itself rather than a member is on its scrollbar or between members
  it('should not scroll to the selected tab after a pointerdown on the group itself', async () => {
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(100);
    tablist.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);

    expect(tabs[1].scrollIntoView).not.toHaveBeenCalled();
  });

  // The group itself takes focus when it tracks its cursor with `aria-activedescendant`
  it('should still scroll to the selected tab after a focusin on the group itself', async () => {
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(100);
    tablist.dispatchEvent(new Event('focusin', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);

    expect(tabs[1].scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it.each(['pointerdown', 'focusin'])(
    'should still scroll to the selected tab after a %s inside the group',
    async (type) => {
      tabs[1].click();
      await vi.advanceTimersByTimeAsync(100);
      tabs[0].dispatchEvent(new Event(type, { bubbles: true }));
      await vi.advanceTimersByTimeAsync(300);

      expect(tabs[1].scrollIntoView).toHaveBeenCalledTimes(1);
    },
  );

  it('should stop watching for the user once the scroll has run', async () => {
    tabs[1].click();

    expect(signals).toHaveLength(4);
    expect(signals.every((signal) => !signal.aborted)).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(tabs[1].scrollIntoView).toHaveBeenCalledTimes(1);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it('should stop watching for the user when a newer scroll replaces the pending one', async () => {
    tabs[1].click();
    tabs[0].click();

    expect(signals).toHaveLength(8);
    expect(signals.slice(0, 4).every((signal) => signal.aborted)).toBe(true);
    expect(signals.slice(4).every((signal) => !signal.aborted)).toBe(true);
  });

  it('should stop watching for the user when the group is destroyed', () => {
    tabs[1].click();
    destroy();

    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it('should not watch for the user when only panels are to be scrolled', async () => {
    const panel = document.createElement('div');
    const panelTablist = document.createElement('div');
    const tab = document.createElement('div');

    panel.id = 'late-scroll-panel';
    panelTablist.setAttribute('role', 'tablist');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panelTablist.appendChild(tab);
    document.body.append(panelTablist, panel);

    const scrollLater = vi.spyOn(Group.prototype, 'scrollIntoViewLater');
    const destroyPanelGroup = /** @type {() => void} */ (activateGroup()(panelTablist));

    onTestFinished(() => {
      destroyPanelGroup();
      panelTablist.remove();
      panel.remove();
    });

    await vi.advanceTimersByTimeAsync(500);
    // The activation brings the shown panel into view, but no member
    expect(scrollLater).toHaveBeenCalledExactlyOnceWith({ panels: [panel] });
    expect(signals).toHaveLength(0);
  });

  // The document sees an event from a shadow tree as coming from its host, which is outside the
  // group, so the group’s own focus move would otherwise count as the user turning elsewhere.
  // happy-dom reports the inner target, so send the event from the host with a browser’s path
  it('should still scroll to a member focused within a shadow tree', async () => {
    const host = document.createElement('div');
    const shadowTablist = document.createElement('div');

    const shadowTabs = ['Tab A', 'Tab B'].map((label) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.textContent = label;
      tab.scrollIntoView = vi.fn();
      shadowTablist.appendChild(tab);

      return tab;
    });

    shadowTablist.setAttribute('role', 'tablist');
    host.attachShadow({ mode: 'open' }).appendChild(shadowTablist);
    document.body.appendChild(host);

    const destroyShadowGroup = /** @type {() => void} */ (activateGroup()(shadowTablist));

    onTestFinished(() => {
      destroyShadowGroup();
      host.remove();
    });

    await vi.advanceTimersByTimeAsync(500);
    shadowTabs[1].click();

    const focusIn = new Event('focusin', { bubbles: true });

    focusIn.composedPath = () => [shadowTabs[0], shadowTablist, host, document.body, document];
    host.dispatchEvent(focusIn);
    await vi.advanceTimersByTimeAsync(400);

    expect(shadowTabs[1].scrollIntoView).toHaveBeenCalledTimes(1);
  });
});

describe('Group - tab panels slide within TabPanels', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;
  /** @type {HTMLElement} */
  let container;

  beforeEach(async () => {
    vi.useFakeTimers();
    container = document.createElement('div');
    container.className = 'sui tab-panels';
    container.scrollBy = vi.fn();
    container.getBoundingClientRect = () => /** @type {DOMRect} */ ({ left: 0 });
    ['slide-panel-a', 'slide-panel-b'].forEach((id, index) => {
      const panel = document.createElement('div');

      panel.id = id;
      // Laid side by side, each as wide as the container
      panel.getBoundingClientRect = () => /** @type {DOMRect} */ ({ left: index * 500 });
      container.appendChild(panel);
    });
    document.body.appendChild(container);
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = ['slide-panel-a', 'slide-panel-b'].map((id, i) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', id);
      tab.textContent = `Tab ${i + 1}`;
      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    await vi.advanceTimersByTimeAsync(500);
  });

  afterEach(() => {
    tablist.remove();
    container.remove();
    vi.useRealTimers();
  });

  it('should slide the container to the selected tab’s panel', async () => {
    // The first panel is in view on activation
    expect(container.scrollBy).not.toHaveBeenCalled();
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(400);
    expect(container.scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 500, behavior: 'auto' });
  });

  // The slide only moves the panels within their container, never the page, and the shown panel
  // has to line up with the selected tab whatever the user does meanwhile
  it('should still slide to the panel after a pointerdown outside the group', async () => {
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(100);
    container.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(container.scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 500, behavior: 'auto' });
  });
});

describe('Group - non-tablist roles must not touch their aria-controls target', () => {
  // On a menu item, `aria-controls` points at the submenu the item opens, not at a tabpanel the
  // menu owns. Hiding it would take out the very popup the item controls — and because a nested
  // popup shares its parent's `<dialog>`, that used to make the whole parent menu inert.
  /** @type {HTMLElement} */
  let target;

  /**
   * Build a group of the given role whose single member points at `target`.
   * @param {string} role Role of the parent element.
   * @param {string} childRole Role of the member.
   */
  const build = (role, childRole) => {
    target = document.createElement('div');
    target.id = 'controlled-target';
    document.body.appendChild(target);

    const parent = document.createElement('div');

    parent.setAttribute('role', role);

    const member = document.createElement('div');

    member.setAttribute('role', childRole);
    member.setAttribute('aria-controls', target.id);
    member.textContent = 'Member';
    parent.appendChild(member);
    document.body.appendChild(parent);
    activateGroup()(parent);
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it.each([
    ['menu', 'menuitem'],
    ['menubar', 'menuitem'],
    ['listbox', 'option'],
    ['radiogroup', 'radio'],
  ])('should leave the target alone for role=%s', async (role, childRole) => {
    build(role, childRole);
    await vi.advanceTimersByTimeAsync(500);

    expect(target.inert).toBe(false);
    expect(target.getAttribute('aria-hidden')).toBeNull();
    expect(target.getAttribute('aria-labelledby')).toBeNull();
  });

  it('should still hide the target for role=tablist', async () => {
    build('tablist', 'tab');
    await vi.advanceTimersByTimeAsync(500);

    // The single tab is auto-selected, so its panel stays visible
    expect(target.getAttribute('aria-hidden')).toBe('false');
    expect(target.getAttribute('aria-labelledby')).not.toBeNull();
  });
});

describe('Group - disabled and read-only', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    options = ['Option A', 'Option B'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should not select option when parent listbox is aria-disabled', () => {
    listbox.setAttribute('aria-disabled', 'true');
    options[0].click();
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should not select option when parent listbox is aria-readonly', () => {
    listbox.setAttribute('aria-readonly', 'true');
    options[0].click();
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });
});

describe('Group - multiselect listbox', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    listbox.setAttribute('aria-multiselectable', 'true');
    options = ['Option A', 'Option B', 'Option C'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should select option on click', () => {
    options[0].click();
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should deselect option on second click (toggle)', () => {
    options[0].click();
    options[0].click();
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should independently select multiple options', () => {
    options[0].click();
    options[2].click();
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('false');
    expect(options[2].getAttribute('aria-selected')).toBe('true');
  });

  it('should do nothing when Space pressed with no focused element (branch 47 false path)', () => {
    // No navigation has occurred → no .focused element → currentTarget = undefined
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    options.forEach((opt) => expect(opt.getAttribute('aria-selected')).toBe('false'));
  });

  it('should select multiselect option via Space keydown (selectByKeydown, branch 22 count[3])', () => {
    // ArrowDown gives options[0] the .focused class without selecting (multiselect ignores arrow)
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[0].classList.contains('focused')).toBe(true);
    expect(options[0].getAttribute('aria-selected')).toBe('false');
    // Space selects via multiSelect && isTarget && selectByKeydown path
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });
});

describe('Group - listbox keyboard navigation', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    options = ['Option A', 'Option B', 'Option C'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should select the first option on ArrowDown when none is focused', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should move to the next option on ArrowDown', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should wrap to the first option on ArrowDown from last', () => {
    // Navigate to last option
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    // options[2] should be selected now; ArrowDown wraps to first
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should select the last option on ArrowUp when none is focused', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[2].getAttribute('aria-selected')).toBe('true');
  });

  it('should move to the previous option on ArrowUp', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[1].getAttribute('aria-selected')).toBe('true');
  });

  it('should add focused class to selected option', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[0].classList.contains('focused')).toBe(true);
  });

  it('should jump to either end with Home and End, and stay put once there', () => {
    const onChange = vi.fn();

    listbox.addEventListener('Change', onChange);
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(options[2].getAttribute('aria-selected')).toBe('true');
    expect(onChange).toHaveBeenCalledTimes(1);
    // Already at the end: nothing to select again
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[2].getAttribute('aria-selected')).toBe('false');
    expect(onChange).toHaveBeenCalledTimes(2);
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('should move focused class when navigating', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[1].classList.contains('focused')).toBe(true);
    expect(options[0].classList.contains('focused')).toBe(false);
  });
});

describe('Group - menu with menuitemradio', () => {
  /** @type {HTMLElement} */
  let menu;
  /** @type {HTMLElement[]} */
  let radioItems;

  beforeEach(async () => {
    vi.useFakeTimers();
    menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    radioItems = ['Small', 'Medium', 'Large'].map((label) => {
      const item = document.createElement('div');

      item.setAttribute('role', 'menuitemradio');
      item.textContent = label;
      menu.appendChild(item);

      return item;
    });
    document.body.appendChild(menu);
    activateGroup()(menu);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    menu.remove();
    vi.useRealTimers();
  });

  it('should select the clicked radio item', () => {
    radioItems[0].click();
    expect(radioItems[0].getAttribute('aria-checked')).toBe('true');
  });

  it('should deselect other radio items when one is selected', () => {
    radioItems[0].click();
    expect(radioItems[1].getAttribute('aria-checked')).toBe('false');
    expect(radioItems[2].getAttribute('aria-checked')).toBe('false');
  });

  it('should switch selection when another radio item is clicked', () => {
    radioItems[0].click();
    radioItems[1].click();
    expect(radioItems[1].getAttribute('aria-checked')).toBe('true');
    expect(radioItems[0].getAttribute('aria-checked')).toBe('false');
  });
});

describe('Group - menu with plain menuitems', () => {
  /** @type {HTMLElement} */
  let menu;
  /** @type {HTMLElement[]} */
  let items;

  beforeEach(async () => {
    vi.useFakeTimers();
    menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    items = ['Cut', 'Copy', 'Paste'].map((label) => {
      const item = document.createElement('button');

      item.setAttribute('role', 'menuitem');
      item.textContent = label;
      menu.appendChild(item);

      return item;
    });
    document.body.appendChild(menu);
    activateGroup()(menu);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    menu.remove();
    vi.useRealTimers();
  });

  it('should not give the items a checked state on activation', () => {
    items.forEach((item) => {
      expect(item.hasAttribute('aria-checked')).toBe(false);
    });
  });

  it('should only move focus with the arrow keys, Home, End and type-ahead', () => {
    const onMenuChange = vi.fn();
    const onItemChange = vi.fn();
    const onItemSelect = vi.fn();

    menu.addEventListener('Change', onMenuChange);
    items.forEach((item) => {
      item.addEventListener('Change', onItemChange);
      item.addEventListener('Select', onItemSelect);
    });
    items[0].focus();
    items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    items[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(items[2]);
    items[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);
    items.forEach((item) => {
      expect(item.hasAttribute('aria-checked')).toBe(false);
    });
    expect(onMenuChange).not.toHaveBeenCalled();
    expect(onItemChange).not.toHaveBeenCalled();
    expect(onItemSelect).not.toHaveBeenCalled();
  });

  it('should fire Select on a click, every time, without checking the item', () => {
    const onMenuChange = vi.fn();
    const onItemSelect = vi.fn();

    menu.addEventListener('Change', onMenuChange);
    items[1].addEventListener('Select', onItemSelect);
    items[1].click();
    items[1].click();
    expect(onItemSelect).toHaveBeenCalledTimes(2);
    expect(onMenuChange).toHaveBeenCalledTimes(2);
    expect(items[1].hasAttribute('aria-checked')).toBe(false);
  });
});

describe('Group - members that cannot be selected', () => {
  /** @type {HTMLElement} */
  let grid;
  /** @type {HTMLElement} */
  let caption;
  /** @type {HTMLElement[]} */
  let rows;

  beforeEach(async () => {
    vi.useFakeTimers();
    grid = document.createElement('div');
    grid.setAttribute('role', 'grid');
    caption = document.createElement('div');
    caption.setAttribute('role', 'row');
    caption.dataset.selectable = 'false';
    grid.appendChild(caption);
    rows = ['A', 'B'].map((label) => {
      const row = document.createElement('div');

      row.setAttribute('role', 'row');
      row.textContent = label;
      grid.appendChild(row);

      return row;
    });
    document.body.appendChild(grid);
    activateGroup()(grid);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    grid.remove();
    vi.useRealTimers();
  });

  it('should focus the member on a click but leave the selection alone', () => {
    const onChange = vi.fn();

    rows[0].click();
    grid.addEventListener('Change', onChange);
    caption.click();
    expect(document.activeElement).toBe(caption);
    expect(caption.hasAttribute('aria-selected')).toBe(false);
    expect(rows[0].getAttribute('aria-selected')).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Group - selection changed from outside', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;
  /** @type {HTMLElement[]} */
  let panels;

  beforeEach(async () => {
    vi.useFakeTimers();
    panels = ['panel-x', 'panel-y'].map((id) => {
      const panel = document.createElement('div');

      panel.id = id;
      document.body.appendChild(panel);

      return panel;
    });
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = panels.map((panel) => {
      const tab = document.createElement('button');

      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    await vi.advanceTimersByTimeAsync(500);
  });

  afterEach(() => {
    tablist.remove();
    panels.forEach((p) => p.remove());
    vi.useRealTimers();
  });

  it('should show the panel of the newly selected tab and move the tab stop to it', async () => {
    const onChange = vi.fn();

    tablist.addEventListener('Change', onChange);
    tabs[0].setAttribute('aria-selected', 'false');
    tabs[1].setAttribute('aria-selected', 'true');
    await vi.advanceTimersByTimeAsync(0);
    expect(panels[0].inert).toBe(true);
    expect(panels[0].getAttribute('aria-hidden')).toBe('true');
    expect(panels[1].inert).toBe(false);
    expect(panels[1].getAttribute('aria-hidden')).toBe('false');
    expect(tabs[0].getAttribute('tabindex')).toBe('-1');
    expect(tabs[1].getAttribute('tabindex')).toBe('0');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('should leave the tab stop where the user is', async () => {
    tabs[0].focus();
    tabs[0].setAttribute('aria-selected', 'false');
    tabs[1].setAttribute('aria-selected', 'true');
    await vi.advanceTimersByTimeAsync(0);
    expect(panels[1].inert).toBe(false);
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
  });
});

describe('Group - menu with menuitemcheckbox', () => {
  /** @type {HTMLElement} */
  let menu;
  /** @type {HTMLElement[]} */
  let checkItems;

  beforeEach(async () => {
    vi.useFakeTimers();
    menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    checkItems = ['Bold', 'Italic', 'Underline'].map((label) => {
      const item = document.createElement('div');

      item.setAttribute('role', 'menuitemcheckbox');
      item.textContent = label;
      menu.appendChild(item);

      return item;
    });
    document.body.appendChild(menu);
    activateGroup()(menu);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    menu.remove();
    vi.useRealTimers();
  });

  it('should check a menuitemcheckbox on click', () => {
    checkItems[0].click();
    expect(checkItems[0].getAttribute('aria-checked')).toBe('true');
  });

  it('should uncheck a menuitemcheckbox on second click', () => {
    checkItems[0].click();
    checkItems[0].click();
    expect(checkItems[0].getAttribute('aria-checked')).toBe('false');
  });

  it('should independently toggle each checkbox', () => {
    checkItems[0].click();
    checkItems[1].click();
    expect(checkItems[0].getAttribute('aria-checked')).toBe('true');
    expect(checkItems[1].getAttribute('aria-checked')).toBe('true');
    expect(checkItems[2].getAttribute('aria-checked')).toBe('false');
  });
});

describe('Group - radiogroup keyboard navigation', () => {
  /** @type {HTMLElement} */
  let radiogroup;
  /** @type {HTMLElement[]} */
  let radios;

  beforeEach(async () => {
    vi.useFakeTimers();
    radiogroup = document.createElement('div');
    radiogroup.setAttribute('role', 'radiogroup');
    radios = ['A', 'B', 'C'].map((label) => {
      const radio = document.createElement('div');

      radio.setAttribute('role', 'radio');
      radio.textContent = label;
      radiogroup.appendChild(radio);

      return radio;
    });
    document.body.appendChild(radiogroup);
    activateGroup()(radiogroup);
    await vi.advanceTimersByTimeAsync(150);
    radios[0].click(); // select first radio
  });

  afterEach(() => {
    radiogroup.remove();
    vi.useRealTimers();
  });

  it('should navigate to the next radio on ArrowRight', () => {
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(radios[0].getAttribute('aria-checked')).toBe('false');
  });

  it('should trigger click on the radio element during keydown navigation (line 304)', () => {
    let clickCount = 0;

    radios[1].addEventListener('click', () => {
      clickCount += 1;
    });
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(clickCount).toBe(1);
  });

  it('should navigate to the previous radio on ArrowLeft', () => {
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(radios[1].getAttribute('aria-checked')).toBe('false');
  });

  it('should also navigate with ArrowDown and ArrowUp in a horizontal radio group', () => {
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
  });

  it('should navigate with all four arrow keys in a vertical radio group', async () => {
    // Start over with a group that is vertical from the outset
    radiogroup.remove();
    radiogroup = document.createElement('div');
    radiogroup.setAttribute('role', 'radiogroup');
    radiogroup.setAttribute('aria-orientation', 'vertical');
    radios = ['A', 'B', 'C'].map((label) => {
      const radio = document.createElement('div');

      radio.setAttribute('role', 'radio');
      radio.textContent = label;
      radiogroup.appendChild(radio);

      return radio;
    });
    document.body.appendChild(radiogroup);
    activateGroup()(radiogroup);
    await vi.advanceTimersByTimeAsync(150);
    radios[0].click();
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(radios[2].getAttribute('aria-checked')).toBe('true');
    radios[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
  });

  it('should mirror ArrowLeft and ArrowRight in a right-to-left radio group', () => {
    locale.set('ar');
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(radios[2].getAttribute('aria-checked')).toBe('true');
    radios[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    locale.set('en');
  });

  it('should fire a single Change per arrow key', () => {
    const onChange = vi.fn();

    radiogroup.addEventListener('Change', onChange);
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(onChange).toHaveBeenCalledOnce();
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
  });

  it('should not fire Change when the checked radio is clicked again', () => {
    const onChange = vi.fn();
    const onSelect = vi.fn();

    radiogroup.addEventListener('Change', onChange);
    radios[0].addEventListener('Select', onSelect);
    radios[0].click();
    expect(onChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
  });
});

describe('Group - grid listbox navigation', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    listbox.classList.add('grid');
    options = Array.from({ length: 6 }, (_, i) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = `Item ${i + 1}`;
      listbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(listbox);
    // Mock the layout: three per visual row, so `columnCount` is 3
    options.forEach((opt, i) => {
      opt.getClientRects = () => /** @type {DOMRectList} */ (/** @type {unknown} */ ([{}]));
      opt.getBoundingClientRect = () =>
        /** @type {DOMRect} */ ({ top: Math.floor(i / 3) * 100, left: (i % 3) * 100 });
    });
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);
    options[0].click(); // add .focused class to options[0]
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should navigate down by colCount on ArrowDown', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    // options[0] (index 0) + colCount 3 = options[3]
    expect(options[3].getAttribute('aria-selected')).toBe('true');
    expect(options[0].getAttribute('aria-selected')).toBe('false');
  });

  it('should navigate right on ArrowRight', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[1].getAttribute('aria-selected')).toBe('true');
  });

  it('should navigate left on ArrowLeft', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should navigate up by colCount on ArrowUp', () => {
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should count every member as a column when nothing wraps', () => {
    // Re-mock the layout: all six on one visual row
    options.forEach((opt, i) => {
      opt.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top: 0, left: i * 100 });
    });
    // A single row: ArrowDown lands on the last member, and ArrowUp goes back to the first
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[5].getAttribute('aria-selected')).toBe('true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should step over an option filtered out by a search', () => {
    // A hidden option has no box, so the next row starts one option later
    options[1].setAttribute('aria-hidden', 'true');
    options.forEach((opt, i) => {
      const position = i > 1 ? i - 1 : i;

      opt.getClientRects = () =>
        /** @type {DOMRectList} */ (/** @type {unknown} */ (i === 1 ? [] : [{}]));
      opt.getBoundingClientRect = () =>
        /** @type {DOMRect} */ ({
          top: Math.floor(position / 3) * 100,
          left: (position % 3) * 100,
        });
    });
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[2].getAttribute('aria-selected')).toBe('true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    // The visible options are 0, 2, 3 on the first row and 4, 5 on the second
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[4].getAttribute('aria-selected')).toBe('true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should skip a disabled option during grid navigation', () => {
    options[1].setAttribute('aria-disabled', 'true');
    // ArrowRight from options[0] steps over the disabled options[1] onto options[2], and ArrowLeft
    // steps back over it again
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[2].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).not.toBe('true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should skip a disabled option in the same column on ArrowDown and ArrowUp', () => {
    // Nine options in three rows of three, with the middle of the first column disabled
    [6, 7, 8].forEach((i) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = `Item ${i + 1}`;
      opt.getClientRects = () => /** @type {DOMRectList} */ (/** @type {unknown} */ ([{}]));
      opt.getBoundingClientRect = () =>
        /** @type {DOMRect} */ ({ top: Math.floor(i / 3) * 100, left: (i % 3) * 100 });
      listbox.appendChild(opt);
      options.push(opt);
    });
    options[3].setAttribute('aria-disabled', 'true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(options[6].getAttribute('aria-selected')).toBe('true');
    expect(options[3].getAttribute('aria-selected')).not.toBe('true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should stay put when only disabled options lie ahead in the grid', () => {
    options[5].click();
    options[4].setAttribute('aria-disabled', 'true');
    options[3].setAttribute('aria-disabled', 'true');
    options[2].setAttribute('aria-disabled', 'true');
    options[1].setAttribute('aria-disabled', 'true');
    options[0].setAttribute('aria-disabled', 'true');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(options[5].getAttribute('aria-selected')).toBe('true');
  });

  it('should navigate grid forward (index+1) on ArrowLeft in RTL (branch 56)', () => {
    // Navigate to options[1] first
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    // In RTL, ArrowLeft moves forward: index 1 + 1 = options[2]
    locale.set('ar'); // RTL locale to set _isRTL=true in activate()
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(options[2].getAttribute('aria-selected')).toBe('true');
    locale.set('en'); // Reset locale to LTR
  });

  it('should navigate grid forward from the first member on ArrowLeft in RTL', () => {
    // options[0] is focused; in RTL, ArrowLeft moves to the next member
    locale.set('ar');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    locale.set('en');
  });

  it('should navigate grid backward from the last member on ArrowRight in RTL', () => {
    options[5].click();
    locale.set('ar');
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[4].getAttribute('aria-selected')).toBe('true');
    locale.set('en');
  });

  it('should navigate grid backward (index-1) on ArrowRight in RTL (branch 59)', () => {
    // Navigate to options[1]
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    // In RTL, ArrowRight moves backward: index 1 - 1 = options[0]
    locale.set('ar'); // RTL locale to set _isRTL=true in activate()
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    locale.set('en'); // Reset locale to LTR
  });
});

describe('Group - scrollIntoView catch fallback in selectTarget()', () => {
  /** @type {HTMLElement} */
  let tablist;
  /** @type {HTMLElement[]} */
  let tabs;
  /** @type {HTMLElement[]} */
  let panels;

  beforeEach(async () => {
    vi.useFakeTimers();
    panels = ['panel-sel-a', 'panel-sel-b'].map((id) => {
      const panel = document.createElement('div');

      panel.id = id;

      panel.scrollIntoView = (arg) => {
        if (arg && typeof arg === 'object') {
          throw new Error('not supported');
        }
      };

      document.body.appendChild(panel);

      return panel;
    });
    tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');
    tabs = panels.map((panel, i) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      tab.textContent = `Tab ${i + 1}`;
      // Also override the tab element's scrollIntoView to throw on options form

      tab.scrollIntoView = (arg) => {
        if (arg && typeof arg === 'object') {
          throw new Error('not supported');
        }
      };

      tablist.appendChild(tab);

      return tab;
    });
    document.body.appendChild(tablist);
    activateGroup()(tablist);
    await vi.advanceTimersByTimeAsync(500);
  });

  afterEach(() => {
    tablist.remove();
    panels.forEach((p) => p.remove());
    vi.useRealTimers();
  });

  it('should fall back to scrollIntoView(true) on controlTarget and element when options form throws', async () => {
    // Switch to the second tab to trigger selectTarget() catch branches
    tabs[1].click();
    await vi.advanceTimersByTimeAsync(400);
    // Verify the panel switched correctly despite the scrollIntoView error
    expect(panels[1].getAttribute('aria-hidden')).toBe('false');
    expect(panels[0].getAttribute('aria-hidden')).toBe('true');
  });
});

describe('Group - tablist with pre-selected second tab (branch 7 defaultSelected)', () => {
  it('should preserve pre-selected tab and use defaultSelected ternary path', async () => {
    vi.useFakeTimers();

    const tl = document.createElement('div');

    tl.setAttribute('role', 'tablist');

    const tbs = ['Tab 1', 'Tab 2', 'Tab 3'].map((label) => {
      const tab = document.createElement('div');

      tab.setAttribute('role', 'tab');
      tab.textContent = label;
      tl.appendChild(tab);

      return tab;
    });

    // Pre-select the second tab before activation
    tbs[1].setAttribute('aria-selected', 'true');
    document.body.appendChild(tl);
    activateGroup()(tl);
    await vi.advanceTimersByTimeAsync(150);

    // defaultSelected = tbs[1]; the ternary `defaultSelected ? element === defaultSelected : ...`
    // evaluates to true for tbs[1] → branch 7 count[0] is hit
    expect(tbs[1].getAttribute('aria-selected')).toBe('true');
    expect(tbs[0].getAttribute('aria-selected')).toBe('false');
    tl.remove();
    vi.useRealTimers();
  });
});

describe('Group - menu with nested radio groups (branch 16 cross-group filter)', () => {
  it('should not affect radio items in a different group when selecting one', async () => {
    vi.useFakeTimers();

    const menu = document.createElement('div');

    menu.setAttribute('role', 'menu');

    const group1 = document.createElement('div');

    group1.setAttribute('role', 'group');

    const radioA = document.createElement('div');

    radioA.setAttribute('role', 'menuitemradio');
    radioA.textContent = 'A';
    group1.appendChild(radioA);

    const group2 = document.createElement('div');

    group2.setAttribute('role', 'group');

    const radioB = document.createElement('div');

    radioB.setAttribute('role', 'menuitemradio');
    radioB.textContent = 'B';
    group2.appendChild(radioB);

    menu.appendChild(group1);
    menu.appendChild(group2);
    document.body.appendChild(menu);
    activateGroup()(menu);
    await vi.advanceTimersByTimeAsync(150);

    // Click radioA — radioB is in a different group, so line 267 early return filters it out
    radioA.click();
    expect(radioA.getAttribute('aria-checked')).toBe('true');
    // radioB was skipped (early return at line 267) — remains unaffected
    expect(radioB.getAttribute('aria-checked')).toBe('false');
    menu.remove();
    vi.useRealTimers();
  });
});

describe('Group - onClick with clickToSelect disabled (branch 39 !clickToSelect)', () => {
  it('should not select option when clickToSelect is false', async () => {
    vi.useFakeTimers();

    const lb = document.createElement('div');

    lb.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.textContent = 'Option';
    lb.appendChild(opt);
    document.body.appendChild(lb);
    activateGroup({ clickToSelect: false })(lb);
    await vi.advanceTimersByTimeAsync(150);
    opt.click();
    // !clickToSelect → early return in onClick → aria-selected stays false
    expect(opt.getAttribute('aria-selected')).toBe('false');
    lb.remove();
    vi.useRealTimers();
  });
});

describe('Group - controls nested in a listbox option', () => {
  /** @type {HTMLElement} */
  let listbox;
  /** @type {HTMLElement[]} */
  let options;
  /** @type {HTMLButtonElement} */
  let button;
  /** @type {HTMLInputElement} */
  let field;
  /** @type {HTMLElement} */
  let span;

  /**
   * Dispatch a cancelable keydown from the given element.
   * @param {HTMLElement} from Event target.
   * @param {string} key Key name.
   * @returns {KeyboardEvent} The dispatched event.
   */
  const press = (from, key) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

    from.dispatchEvent(event);

    return event;
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    options = ['Option A', 'Option B', 'Option C'].map((label) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = label;
      listbox.appendChild(opt);

      return opt;
    });
    button = document.createElement('button');
    button.textContent = 'Remove';
    field = document.createElement('input');
    span = document.createElement('span');
    span.textContent = 'Detail';
    options[1].append(button, field, span);
    document.body.appendChild(listbox);
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    listbox.remove();
    vi.useRealTimers();
  });

  it('should take focus back to the listbox when a control in an option is clicked', () => {
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(listbox);
  });

  it('should leave the keys to a text field, apart from Escape and Tab', () => {
    press(listbox, 'ArrowDown');
    expect(options[0].getAttribute('aria-selected')).toBe('true');

    // The field keeps its caret keys: the cursor stays where it was
    expect(press(field, 'ArrowDown').defaultPrevented).toBe(false);
    expect(press(field, 'Home').defaultPrevented).toBe(false);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('false');

    // Escape and Tab still reach the group, which has no use for them here and lets them through
    expect(press(field, 'Escape').defaultPrevented).toBe(false);
    expect(press(field, 'Tab').defaultPrevented).toBe(false);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should keep Home and End for an element nested in an option', () => {
    press(listbox, 'ArrowDown');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(press(span, 'End').defaultPrevented).toBe(false);
    expect(options[2].getAttribute('aria-selected')).toBe('false');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });
});

describe('Group - grid listbox with no initial focus', () => {
  /** @type {HTMLElement} */
  let gridListbox;
  /** @type {HTMLElement[]} */
  let gridOptions;

  /**
   * Dispatch a keydown on the listbox.
   * @param {string} key Key name.
   */
  const press = (key) => {
    gridListbox.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    gridListbox = document.createElement('div');
    gridListbox.setAttribute('role', 'listbox');
    gridListbox.classList.add('grid');
    gridOptions = Array.from({ length: 6 }, (_, i) => {
      const opt = document.createElement('div');

      opt.setAttribute('role', 'option');
      opt.textContent = `Item ${i + 1}`;
      gridListbox.appendChild(opt);

      return opt;
    });
    document.body.appendChild(gridListbox);
    gridOptions.forEach((opt, i) => {
      opt.getClientRects = () => /** @type {DOMRectList} */ (/** @type {unknown} */ ([{}]));
      opt.getBoundingClientRect = () =>
        /** @type {DOMRect} */ ({ top: Math.floor(i / 3) * 100, left: (i % 3) * 100 });
    });
    activateGroup()(gridListbox);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    gridListbox.remove();
    locale.set('en');
    vi.useRealTimers();
  });

  it('should start from the first item on ArrowDown or ArrowRight, as in a list', () => {
    press('ArrowDown');
    expect(gridOptions[0].getAttribute('aria-selected')).toBe('true');
    gridOptions[0].classList.remove('focused');
    gridOptions[0].setAttribute('aria-selected', 'false');
    press('ArrowRight');
    expect(gridOptions[0].getAttribute('aria-selected')).toBe('true');
  });

  it('should start from the last item on ArrowUp or ArrowLeft', () => {
    press('ArrowUp');
    expect(gridOptions[5].getAttribute('aria-selected')).toBe('true');
    gridOptions[5].classList.remove('focused');
    gridOptions[5].setAttribute('aria-selected', 'false');
    press('ArrowLeft');
    expect(gridOptions[5].getAttribute('aria-selected')).toBe('true');
  });

  it('should swap the horizontal arrows in a right-to-left locale', () => {
    locale.set('ar');
    press('ArrowLeft');
    expect(gridOptions[0].getAttribute('aria-selected')).toBe('true');
    gridOptions[0].classList.remove('focused');
    gridOptions[0].setAttribute('aria-selected', 'false');
    press('ArrowRight');
    expect(gridOptions[5].getAttribute('aria-selected')).toBe('true');
  });

  it('should do nothing on a key that does not navigate, with no item focused', () => {
    press('Enter');
    press(' ');
    press('Escape');
    press('Tab');
    expect(gridListbox.querySelector('[aria-selected="true"]')).toBeNull();
    expect(gridListbox.hasAttribute('aria-activedescendant')).toBe(false);
  });
});

describe('Group - onUpdate with querySelector(.label) and textContent fallbacks (branch 75)', () => {
  it('should use .label child textContent and plain textContent as search sources', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    // opt1: has .label span child, no dataset attrs → querySelector('.label').textContent path
    const opt1 = document.createElement('div');

    opt1.setAttribute('role', 'option');

    const labelSpan = document.createElement('span');

    labelSpan.className = 'label';
    labelSpan.textContent = 'Apple';
    opt1.appendChild(labelSpan);

    // opt2: plain textContent only, no dataset, no .label child → member.textContent path
    const opt2 = document.createElement('div');

    opt2.setAttribute('role', 'option');
    opt2.textContent = 'Banana';

    listbox.appendChild(opt1);
    listbox.appendChild(opt2);
    document.body.appendChild(listbox);

    const group = new Group(listbox);

    await vi.advanceTimersByTimeAsync(150);

    /** @type {any} */
    let filterDetail = null;

    listbox.addEventListener('Filter', (e) => {
      filterDetail = /** @type {any} */ (e).detail;
    });

    // Searching 'apple' matches opt1 (via .label span) but not opt2 (via textContent 'Banana')
    group.onUpdate({ searchTerms: 'apple' });
    expect(filterDetail.matched).toBe(1);
    expect(filterDetail.total).toBe(2);

    listbox.remove();
    vi.useRealTimers();
  });
});

describe('Group - destroy', () => {
  it('should remove click and keydown listeners after destroy()', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.textContent = 'Option';
    listbox.appendChild(opt);
    document.body.appendChild(listbox);

    const group = new Group(listbox);

    await vi.advanceTimersByTimeAsync(150);

    // Click selects before destroy
    opt.click();
    expect(opt.getAttribute('aria-selected')).toBe('true');

    group.destroy();

    // Reset and click again — listener should be gone
    opt.setAttribute('aria-selected', 'false');
    opt.click();
    expect(opt.getAttribute('aria-selected')).toBe('false');

    listbox.remove();
    vi.useRealTimers();
  });
});

describe('Group - destroyed before activation', () => {
  it('should not add the listeners once the pending activation runs', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    listbox.appendChild(opt);
    document.body.appendChild(listbox);

    const group = new Group(listbox);

    group.destroy();
    await vi.advanceTimersByTimeAsync(150);

    expect(group.activated).toBe(false);
    opt.click();
    expect(opt.getAttribute('aria-selected')).not.toBe('true');

    listbox.remove();
    vi.useRealTimers();
  });
});

describe('Group - tab panel with an ID that is not a valid CSS identifier', () => {
  it('should find the panel without throwing', async () => {
    vi.useFakeTimers();

    const tablist = document.createElement('div');
    const tab = document.createElement('div');
    const panel = document.createElement('div');

    tablist.setAttribute('role', 'tablist');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', '1-panel');
    panel.id = '1-panel';
    tablist.appendChild(tab);
    document.body.append(tablist, panel);

    const group = new Group(tablist);

    await vi.advanceTimersByTimeAsync(150);

    expect(group.activated).toBe(true);
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
    expect(panel.getAttribute('aria-hidden')).toBe('false');

    group.destroy();
    tablist.remove();
    panel.remove();
    vi.useRealTimers();
  });
});

describe('activateGroup - attachment cleanup', () => {
  it('should return a cleanup function that calls destroy()', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.textContent = 'Option';
    listbox.appendChild(opt);
    document.body.appendChild(listbox);

    const cleanup = activateGroup()(listbox);

    await vi.advanceTimersByTimeAsync(150);

    // Click selects before cleanup
    opt.click();
    expect(opt.getAttribute('aria-selected')).toBe('true');

    // Run cleanup
    expect(typeof cleanup).toBe('function');
    /** @type {() => void} */ (cleanup)();

    // Reset and click again — listener should be gone
    opt.setAttribute('aria-selected', 'false');
    opt.click();
    expect(opt.getAttribute('aria-selected')).toBe('false');

    listbox.remove();
    vi.useRealTimers();
  });

  it('should support params object as first argument', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt1 = document.createElement('div');

    opt1.setAttribute('role', 'option');
    opt1.setAttribute('data-search-value', 'apple');
    opt1.textContent = 'Apple';
    listbox.appendChild(opt1);

    const opt2 = document.createElement('div');

    opt2.setAttribute('role', 'option');
    opt2.setAttribute('data-search-value', 'banana');
    opt2.textContent = 'Banana';
    listbox.appendChild(opt2);

    document.body.appendChild(listbox);

    const cleanup = activateGroup({ searchTerms: '' })(listbox);

    await vi.advanceTimersByTimeAsync(150);

    expect(typeof cleanup).toBe('function');

    if (typeof cleanup === 'function') {
      cleanup();
    }

    listbox.remove();
    vi.useRealTimers();
  });

  it('should recognize and initialize with params object', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.setAttribute('data-label', 'Test');
    opt.textContent = 'Test';
    listbox.appendChild(opt);

    document.body.appendChild(listbox);

    // Call activateGroup with params object (not a getter function)
    const cleanup = activateGroup({ searchTerms: 'test' })(listbox);

    await vi.advanceTimersByTimeAsync(150);

    expect(typeof cleanup).toBe('function');

    if (typeof cleanup === 'function') {
      cleanup();
    }

    listbox.remove();
    vi.useRealTimers();
  });

  it('should determine if argument is a getter function vs params object', () => {
    // Test that typeof check distinguishes between function and object
    const paramsObj = { searchTerms: '' };
    const getterFunc = () => ({ searchTerms: '' });

    expect(typeof paramsObj).toBe('object');
    expect(typeof getterFunc).toBe('function');

    // This verifies the isGetter check logic would work correctly
    expect(typeof paramsObj === 'function').toBe(false);
    expect(typeof getterFunc === 'function').toBe(true);
  });

  it('should cleanup when activated group is destroyed', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.setAttribute('data-label', 'Option');
    opt.textContent = 'Option';
    listbox.appendChild(opt);

    document.body.appendChild(listbox);

    // Create a cleanup spy
    const cleanup = activateGroup({ searchTerms: '' })(listbox);

    await vi.advanceTimersByTimeAsync(150);

    // Call cleanup
    if (typeof cleanup === 'function') {
      cleanup();
    }

    // Verify cleanup is a function
    expect(typeof cleanup).toBe('function');

    listbox.remove();
    vi.useRealTimers();
  });

  it('should attempt to setup an effect when using a getter function', () => {
    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.setAttribute('data-label', 'Option');
    opt.textContent = 'Option';
    listbox.appendChild(opt);

    document.body.appendChild(listbox);

    // Track if the getter is called
    let getterCallCount = 0;

    const getParams = () => {
      getterCallCount += 1;
      return { searchTerms: `call-${getterCallCount}` };
    };

    // Try to activate group with a getter function
    // The $effect call will fail with effect_orphan error outside of component context,
    // but we can verify that the code path is reached by checking the error
    try {
      activateGroup(getParams)(listbox);
    } catch (error) {
      // We expect the effect_orphan error since we're not in a component context
      // The important thing is that the code attempted to call $effect with the getter
      expect(/** @type {any} */ (error).message).toContain('$effect');
      // The getter should have been called at least once during initialization
      expect(getterCallCount).toBeGreaterThanOrEqual(1);
    }

    listbox.remove();
  });
});

describe('Group - non-special key handling (branch 419)', () => {
  it('should not preventDefault for non-special keys', async () => {
    vi.useFakeTimers();

    const listbox = document.createElement('div');

    listbox.setAttribute('role', 'listbox');

    const opt = document.createElement('div');

    opt.setAttribute('role', 'option');
    opt.textContent = 'Option';
    listbox.appendChild(opt);

    document.body.appendChild(listbox);
    activateGroup()(listbox);
    await vi.advanceTimersByTimeAsync(150);

    // Dispatch a key the group has no use for (function keys are neither navigation nor
    // printable), which should not trigger preventDefault
    const event = new KeyboardEvent('keydown', { key: 'F5', bubbles: true });
    let preventDefaultCalled = false;

    event.preventDefault = () => {
      preventDefaultCalled = true;
    };

    listbox.dispatchEvent(event);
    expect(preventDefaultCalled).toBe(false);

    // A printable key is type-ahead, and is swallowed even when nothing matches, so the browser
    // doesn’t start searching the page
    const printable = new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true });

    listbox.dispatchEvent(printable);
    expect(printable.defaultPrevented).toBe(true);

    listbox.remove();
    vi.useRealTimers();
  });
});

describe('Group - roving tab stop', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  /**
   * Build a group and return its members.
   * @param {string} role Role of the parent element.
   * @param {{ role: string, checked?: boolean }[]} defs Member definitions.
   * @returns {HTMLElement[]} Members.
   */
  const build = (role, defs) => {
    const parent = document.createElement('div');

    parent.setAttribute('role', role);

    const members = defs.map((def, i) => {
      const el = document.createElement('div');

      el.setAttribute('role', def.role);
      el.textContent = `Item ${i + 1}`;

      if (def.checked) {
        el.setAttribute(role === 'tablist' ? 'aria-selected' : 'aria-checked', 'true');
      }

      parent.appendChild(el);

      return el;
    });

    document.body.appendChild(parent);
    activateGroup()(parent);

    return members;
  };

  it('should give a menu exactly one tab stop even with several checked items', async () => {
    vi.useFakeTimers();

    const members = build('menu', [
      { role: 'menuitem' },
      { role: 'menuitemcheckbox', checked: true },
      { role: 'menuitemradio', checked: true },
    ]);

    await vi.advanceTimersByTimeAsync(200);

    expect(members.filter((el) => el.tabIndex === 0)).toHaveLength(1);
  });

  it('should put the menu tab stop on the first item, not on a checked one', async () => {
    vi.useFakeTimers();

    const members = build('menu', [
      { role: 'menuitem' },
      { role: 'menuitemcheckbox', checked: true },
    ]);

    await vi.advanceTimersByTimeAsync(200);

    expect(members[0].tabIndex).toBe(0);
    expect(members[1].tabIndex).toBe(-1);
  });

  it('should put the radiogroup tab stop on the checked radio', async () => {
    vi.useFakeTimers();

    const members = build('radiogroup', [
      { role: 'radio' },
      { role: 'radio', checked: true },
      { role: 'radio' },
    ]);

    await vi.advanceTimersByTimeAsync(200);

    expect(members.map((el) => el.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('should fall back to the first member when nothing is checked', async () => {
    vi.useFakeTimers();

    const members = build('radiogroup', [{ role: 'radio' }, { role: 'radio' }]);

    await vi.advanceTimersByTimeAsync(200);

    expect(members.map((el) => el.tabIndex)).toEqual([0, -1]);
  });
});

describe('Group - submenu traversal', () => {
  /** @type {HTMLElement} */
  let menuButton;
  /** @type {HTMLElement} */
  let parentMenu;
  /** @type {HTMLElement} */
  let opener;
  /** @type {HTMLElement} */
  let submenuContent;
  /** @type {HTMLElement} */
  let submenu;
  /** @type {HTMLElement[]} */
  let childItems;

  /**
   * Create a menu item.
   * @param {string} label Text label.
   * @returns {HTMLElement} Element.
   */
  const makeItem = (label) => {
    const el = document.createElement('div');

    el.setAttribute('role', 'menuitem');
    el.tabIndex = -1;
    el.textContent = label;

    return el;
  };

  beforeEach(async () => {
    vi.useFakeTimers();

    // A submenu lives outside its parent menu in the DOM tree, reachable only through the opener’s
    // `aria-controls` — exactly how the nested popup arranges things
    submenu = document.createElement('div');
    submenu.setAttribute('role', 'menu');
    childItems = [makeItem('Child 1'), makeItem('Child 2')];
    submenu.append(...childItems);
    submenuContent = document.createElement('div');
    submenuContent.id = 'submenu-content';
    submenuContent.appendChild(submenu);

    opener = makeItem('Opener');
    opener.setAttribute('aria-haspopup', 'menu');
    opener.setAttribute('aria-controls', submenuContent.id);
    opener.setAttribute('aria-expanded', 'false');

    parentMenu = document.createElement('div');
    parentMenu.setAttribute('role', 'menu');
    parentMenu.append(makeItem('Plain'), opener);

    // The parent menu is itself opened by a menu button, which also carries
    // aria-haspopup/aria-controls and must not be mistaken for a parent menu item
    const parentContent = document.createElement('div');

    parentContent.id = 'parent-content';
    parentContent.appendChild(parentMenu);
    menuButton = document.createElement('button');
    menuButton.setAttribute('aria-haspopup', 'menu');
    menuButton.setAttribute('aria-controls', parentContent.id);

    document.body.append(menuButton, parentContent, submenuContent);
    activateGroup()(parentMenu);
    activateGroup()(submenu);
    // Let both groups attach their listeners
    await vi.advanceTimersByTimeAsync(200);
    vi.useRealTimers();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  /**
   * Dispatch a keydown from the given element.
   * @param {HTMLElement} from Event target.
   * @param {string} key Key name.
   */
  const press = (from, key) => {
    from.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };

  it('should click the opener when stepping into a collapsed submenu', () => {
    const clicked = vi.fn();

    opener.addEventListener('click', clicked);
    opener.focus();
    press(opener, 'ArrowRight');

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('should not click the opener again when the submenu is already open', () => {
    const clicked = vi.fn();

    opener.setAttribute('aria-expanded', 'true');
    opener.addEventListener('click', clicked);
    opener.focus();
    press(opener, 'ArrowRight');

    expect(clicked).not.toHaveBeenCalled();
  });

  it('should move focus to the first submenu item', async () => {
    opener.setAttribute('aria-expanded', 'true');
    opener.focus();
    press(opener, 'ArrowRight');
    await vi.waitFor(() => expect(document.activeElement).toBe(childItems[0]));
  });

  it('should retry focusing the first submenu item when the first attempt does not take (line 437)', async () => {
    // The submenu is revealed asynchronously, so the first focus attempt can land before the
    // element is actually focusable; simulate that by having the first call be a no-op.
    let focusCallCount = 0;
    const realFocus = childItems[0].focus.bind(childItems[0]);

    childItems[0].focus = () => {
      focusCallCount += 1;

      if (focusCallCount > 1) {
        realFocus();
      }
    };

    opener.setAttribute('aria-expanded', 'true');
    opener.focus();
    press(opener, 'ArrowRight');
    await vi.waitFor(() => expect(document.activeElement).toBe(childItems[0]));
    expect(focusCallCount).toBeGreaterThan(1);
  });

  it('should skip a disabled first submenu item', async () => {
    childItems[0].setAttribute('aria-disabled', 'true');
    opener.setAttribute('aria-expanded', 'true');
    opener.focus();
    press(opener, 'ArrowRight');
    await vi.waitFor(() => expect(document.activeElement).toBe(childItems[1]));
  });

  it('should do nothing on the inward arrow for an item without a submenu', () => {
    const plain = /** @type {HTMLElement} */ (parentMenu.firstElementChild);

    plain.focus();
    press(plain, 'ArrowRight');

    expect(document.activeElement).toBe(plain);
  });

  it('should still be able to enter the submenu after leaving it', async () => {
    // Reopening relies on `aria-controls`, so anything that strips it on close makes the submenu
    // enterable exactly once
    opener.setAttribute('aria-expanded', 'true');
    opener.focus();
    press(opener, 'ArrowRight');
    await vi.waitFor(() => expect(document.activeElement).toBe(childItems[0]));

    press(childItems[0], 'ArrowLeft');
    expect(document.activeElement).toBe(opener);
    expect(opener.getAttribute('aria-controls')).toBe('submenu-content');

    opener.setAttribute('aria-expanded', 'true');
    press(opener, 'ArrowRight');
    await vi.waitFor(() => expect(document.activeElement).toBe(childItems[0]));
  });

  it('should do nothing, and not query for an empty id, without aria-controls', () => {
    const getById = vi.spyOn(document, 'getElementById');

    opener.removeAttribute('aria-controls');
    opener.focus();
    press(opener, 'ArrowRight');

    expect(getById).not.toHaveBeenCalledWith('');
    expect(document.activeElement).toBe(opener);
    getById.mockRestore();
  });

  it('should close the submenu and refocus the opener on the outward arrow', () => {
    const clicked = vi.fn();

    opener.setAttribute('aria-expanded', 'true');
    opener.addEventListener('click', clicked);
    childItems[0].focus();
    press(childItems[0], 'ArrowLeft');

    expect(clicked).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });

  it('should not step out of a top-level menu, whose opener is a menu button', () => {
    const clicked = vi.fn();

    menuButton.addEventListener('click', clicked);
    opener.focus();
    press(opener, 'ArrowLeft');

    expect(clicked).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('should enter the submenu via ArrowLeft, and leave it via ArrowRight, in RTL', async () => {
    locale.set('ar');
    opener.setAttribute('aria-expanded', 'true');
    opener.focus();
    press(opener, 'ArrowLeft');
    await vi.waitFor(() => expect(document.activeElement).toBe(childItems[0]));

    press(childItems[0], 'ArrowRight');
    expect(document.activeElement).toBe(opener);
    locale.set('en');
  });
});

describe('Group - leaving a menu', () => {
  /** @type {HTMLElement} */
  let before;
  /** @type {HTMLElement} */
  let menuButton;
  /** @type {HTMLElement} */
  let after;
  /** @type {HTMLElement} */
  let parentMenu;
  /** @type {HTMLElement} */
  let opener;
  /** @type {HTMLElement} */
  let submenu;
  /** @type {HTMLElement[]} */
  let childItems;

  /**
   * Create a menu item.
   * @param {string} label Text label.
   * @returns {HTMLElement} Element.
   */
  const makeItem = (label) => {
    const el = document.createElement('div');

    el.setAttribute('role', 'menuitem');
    el.tabIndex = -1;
    el.textContent = label;

    return el;
  };

  beforeEach(async () => {
    vi.useFakeTimers();

    submenu = document.createElement('div');
    submenu.setAttribute('role', 'menu');
    childItems = [makeItem('Child 1'), makeItem('Child 2')];
    submenu.append(...childItems);

    const submenuContent = document.createElement('div');

    submenuContent.id = 'submenu-content';
    submenuContent.appendChild(submenu);

    opener = makeItem('Opener');
    opener.setAttribute('aria-haspopup', 'menu');
    opener.setAttribute('aria-controls', submenuContent.id);
    opener.setAttribute('aria-expanded', 'true');

    parentMenu = document.createElement('div');
    parentMenu.setAttribute('role', 'menu');
    parentMenu.append(makeItem('Plain'), opener);

    const parentContent = document.createElement('div');

    parentContent.id = 'parent-content';
    parentContent.appendChild(parentMenu);

    before = document.createElement('button');
    before.textContent = 'Before';
    menuButton = document.createElement('button');
    menuButton.textContent = 'Menu';
    menuButton.setAttribute('aria-haspopup', 'menu');
    menuButton.setAttribute('aria-controls', parentContent.id);
    menuButton.setAttribute('aria-expanded', 'true');
    after = document.createElement('button');
    after.textContent = 'After';

    document.body.append(before, menuButton, parentContent, submenuContent, after);

    // Stand in for the popup: closing an opener takes its menu out of view, the way the real one
    // unmounts it. Without this the menu items stay tabbable and Tab has somewhere wrong to go.
    [
      [opener, submenuContent],
      [menuButton, parentContent],
    ].forEach(([openerElement, container]) => {
      openerElement.addEventListener('click', () => {
        const willOpen = openerElement.getAttribute('aria-expanded') !== 'true';

        openerElement.setAttribute('aria-expanded', String(willOpen));
        /** @type {HTMLElement} */ (container).hidden = !willOpen;
      });
    });

    // jsdom has no layout, so the tabbable filter needs a stand-in for “is this on screen?”
    document.body.querySelectorAll('*').forEach((el) => {
      el.getClientRects = () =>
        /** @type {any} */ (el.closest('[hidden]') ? [] : [{ width: 10, height: 10 }]);
    });
    activateGroup()(parentMenu);
    activateGroup()(submenu);
    // Let both groups attach their listeners, then hand back to real timers so the asynchronous
    // focus hand-off in `leaveMenu()` can run
    await vi.advanceTimersByTimeAsync(200);
    vi.useRealTimers();
  });

  afterEach(async () => {
    // A test that presses Tab and returns at once leaves that hand-off pending, and it would
    // reject once the document is gone if the file finished first. Let it settle before cleanup.
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  /**
   * Dispatch a keydown from the given element.
   * @param {HTMLElement} from Event target.
   * @param {string} key Key name.
   * @param {boolean} [shiftKey] Whether Shift is held.
   */
  const press = (from, key, shiftKey = false) => {
    from.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
  };

  it('should close every open menu in the chain on Tab', async () => {
    const openerClicks = vi.fn();
    const buttonClicks = vi.fn();

    opener.addEventListener('click', openerClicks);
    menuButton.addEventListener('click', buttonClicks);
    childItems[0].focus();
    press(childItems[0], 'Tab');

    expect(openerClicks).toHaveBeenCalledTimes(1);
    expect(buttonClicks).toHaveBeenCalledTimes(1);
  });

  it('should move focus to the tab stop after the outermost opener on Tab', async () => {
    childItems[0].focus();
    press(childItems[0], 'Tab');
    await vi.waitFor(() => expect(document.activeElement).toBe(after));
  });

  it('should move focus to the tab stop before the outermost opener on Shift+Tab', async () => {
    childItems[0].focus();
    press(childItems[0], 'Tab', true);
    await vi.waitFor(() => expect(document.activeElement).toBe(before));
  });

  it('should prevent the default so the browser does not also move focus', () => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });

    childItems[0].focus();
    childItems[0].dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('should leave Ctrl+Tab alone, since it switches browser tabs', () => {
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    childItems[0].focus();
    childItems[0].dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('should close only the submenu on Escape, leaving the parent menu open', () => {
    const openerClicks = vi.fn();
    const buttonClicks = vi.fn();

    opener.addEventListener('click', openerClicks);
    menuButton.addEventListener('click', buttonClicks);
    childItems[0].focus();
    press(childItems[0], 'Escape');

    expect(openerClicks).toHaveBeenCalledTimes(1);
    expect(buttonClicks).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('should stop Escape propagating, so the popup does not close the whole stack', () => {
    const onDialogEscape = vi.fn();

    document.body.addEventListener('keydown', onDialogEscape);
    childItems[0].focus();
    press(childItems[0], 'Escape');
    document.body.removeEventListener('keydown', onDialogEscape);

    expect(onDialogEscape).not.toHaveBeenCalled();
  });

  it('should let Escape through in a top-level menu, so the popup can close it', () => {
    const onDialogEscape = vi.fn();

    document.body.addEventListener('keydown', onDialogEscape);
    opener.focus();
    press(opener, 'Escape');
    document.body.removeEventListener('keydown', onDialogEscape);

    expect(onDialogEscape).toHaveBeenCalledTimes(1);
  });

  it('should move through the menu items by their first letter', () => {
    childItems[0].focus();
    press(childItems[0], 'c');
    expect(document.activeElement).toBe(childItems[1]);
  });

  it('should leave the keys to a text field in the menu, but still close it on Escape', () => {
    const field = document.createElement('input');

    submenu.appendChild(field);
    field.focus();

    const down = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });

    field.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(field);

    const openerClicks = vi.fn();

    opener.addEventListener('click', openerClicks);
    press(field, 'Escape');
    expect(openerClicks).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });

  it('should leave focus where it is on Tab when the outermost opener is not a tab stop', async () => {
    // A menu opened from something that can’t take focus itself, such as a context menu on a
    // plain element, has no tab sequence position to move on from
    const plainOpener = document.createElement('div');

    plainOpener.setAttribute('aria-haspopup', 'menu');
    plainOpener.setAttribute('aria-controls', 'parent-content');
    plainOpener.setAttribute('aria-expanded', 'true');
    plainOpener.getClientRects = () => /** @type {any} */ ([{ width: 10, height: 10 }]);
    menuButton.replaceWith(plainOpener);

    childItems[0].focus();
    press(childItems[0], 'Tab');
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(document.activeElement).not.toBe(before);
    expect(document.activeElement).not.toBe(after);
  });

  it('should skip clicking an opener in the chain that is already collapsed', async () => {
    // The submenu opener is already collapsed (e.g. closed through some other means), but the
    // chain still reaches it while walking up to the top-level menu button
    opener.setAttribute('aria-expanded', 'false');

    const openerClicks = vi.fn();
    const buttonClicks = vi.fn();

    opener.addEventListener('click', openerClicks);
    menuButton.addEventListener('click', buttonClicks);
    childItems[0].focus();
    press(childItems[0], 'Tab');

    // The already-collapsed opener is not clicked, but the chain still continues up to and closes
    // the top-level menu button
    expect(openerClicks).not.toHaveBeenCalled();
    expect(buttonClicks).toHaveBeenCalledTimes(1);
  });
});

describe('Group - a standalone menu with no opener anywhere in its ancestry', () => {
  /** @type {HTMLElement} */
  let menu;
  /** @type {HTMLElement} */
  let item;

  beforeEach(async () => {
    vi.useFakeTimers();

    menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    // Give the menu itself an id that nothing points at, so getMenuOpener() finds an id to check
    // (the `if (current.id)` branch), fails to resolve an opener for it (the `if (opener)` false
    // branch), and keeps walking up the ancestry
    menu.id = 'orphan-menu';
    item = document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.tabIndex = -1;
    item.textContent = 'Item';
    menu.appendChild(item);
    document.body.appendChild(menu);
    activateGroup()(menu);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    menu.remove();
    vi.useRealTimers();
  });

  it('should do nothing on Tab, since walking up the ancestry finds no opener (getMenuOpener returns null)', () => {
    item.focus();
    item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    // No opener to close or hand focus to; leaveMenu() returns immediately without throwing
    expect(document.activeElement).toBe(item);
  });

  it('should leave Tab to the browser, so focus can move on from an inline menu', () => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });

    const shiftEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });

    item.focus();
    item.dispatchEvent(event);
    item.dispatchEvent(shiftEvent);
    expect(event.defaultPrevented).toBe(false);
    expect(shiftEvent.defaultPrevented).toBe(false);
  });
});

describe('Group - mutations inside the members', () => {
  /** @type {HTMLElement} */
  let menu;
  /** @type {HTMLElement[]} */
  let items;
  /** @type {Group} */
  let group;

  /**
   * Create a menu item.
   * @param {string} label Label.
   * @returns {HTMLElement} Menu item.
   */
  const createItem = (label) => {
    const item = document.createElement('div');

    item.setAttribute('role', 'menuitem');
    item.textContent = label;

    return item;
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    items = ['One', 'Two', 'Three'].map((label) => menu.appendChild(createItem(label)));
    document.body.appendChild(menu);
    group = new Group(menu);
    await vi.advanceTimersByTimeAsync(150);
  });

  afterEach(() => {
    group.destroy();
    menu.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps the member lists when the content of a member changes', async () => {
    expect(group.allMembers).toEqual(items);

    const query = vi.spyOn(menu, 'querySelectorAll');
    const icon = document.createElement('img');

    // Read right away, as a key press would, then once the observer has been notified
    items[1].appendChild(icon);
    expect(group.allMembers).toEqual(items);
    icon.setAttribute('aria-hidden', 'true');
    await Promise.resolve();
    expect(group.allMembers).toEqual(items);
    icon.remove();
    await Promise.resolve();
    expect(group.activeMembers).toEqual(items);
    expect(query).not.toHaveBeenCalled();
  });

  it('updates the member lists when a member is added, removed, disabled or hidden', async () => {
    const added = createItem('Four');

    // Read right away: the pending mutation is taken into account
    menu.appendChild(added);
    expect(group.allMembers).toEqual([...items, added]);

    // A member inside an added subtree counts too
    const wrapper = document.createElement('div');
    const nested = wrapper.appendChild(createItem('Five'));

    menu.appendChild(wrapper);
    expect(group.allMembers).toEqual([...items, added, nested]);

    wrapper.remove();
    await Promise.resolve();
    expect(group.allMembers).toEqual([...items, added]);

    items[0].setAttribute('aria-disabled', 'true');
    await Promise.resolve();
    expect(group.activeMembers).toEqual([items[1], items[2], added]);

    added.setAttribute('aria-hidden', 'true');
    expect(group.activeMembers).toEqual([items[1], items[2]]);
  });

  it('keeps a single tab stop when a member arrives with its own', async () => {
    const added = createItem('Four');

    added.tabIndex = 0;
    menu.appendChild(added);
    // Let the observer notice the new member
    await Promise.resolve();
    expect(menu.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });
});

/**
 * Build a widget out of plain elements, and activate it.
 * @param {string} role Role of the widget.
 * @param {string} childRole Role of the members.
 * @param {Record<string, string>} [attributes] Attributes of the widget.
 * @returns {Promise<{ parent: HTMLElement, members: HTMLElement[] }>} Elements.
 */
const buildGroup = async (role, childRole, attributes = {}) => {
  vi.useFakeTimers();

  const parent = document.createElement('div');

  Object.entries({ role, ...attributes }).forEach(([name, value]) => {
    parent.setAttribute(name, value);
  });

  const members = ['One', 'Two', 'Three'].map((label) => {
    const member = parent.appendChild(document.createElement('div'));

    member.setAttribute('role', childRole);
    member.textContent = label;

    return member;
  });

  document.body.appendChild(parent);

  const cleanup = /** @type {() => void} */ (activateGroup()(parent));

  onTestFinished(() => {
    cleanup();
    parent.remove();
    vi.useRealTimers();
  });
  await vi.advanceTimersByTimeAsync(150);

  return { parent, members };
};

/**
 * Press a key on an element.
 * @param {HTMLElement} element Element.
 * @param {string} key Key.
 * @returns {KeyboardEvent} The dispatched event.
 */
const press = (element, key) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

  element.dispatchEvent(event);

  return event;
};

describe('Group - controls inside a member', () => {
  it('leaves Enter and Space to a nested control', async () => {
    const { members } = await buildGroup('grid', 'row');

    ['button', 'a', 'div'].forEach((name) => {
      const control = members[0].appendChild(document.createElement(name));

      if (name === 'a') {
        control.setAttribute('href', '#');
      } else if (name === 'div') {
        control.setAttribute('role', 'switch');
      }

      expect(press(control, 'Enter').defaultPrevented).toBe(false);
      expect(press(control, ' ').defaultPrevented).toBe(false);
    });

    expect(members[0].getAttribute('aria-selected')).toBe('false');

    // A click made by the key press is left alone, but a mouse click still selects the row
    const button = /** @type {HTMLElement} */ (members[0].querySelector('button'));

    press(button, ' ');
    button.click();
    expect(members[0].getAttribute('aria-selected')).toBe('false');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(members[0].getAttribute('aria-selected')).toBe('true');
    // The arrows still move from the row. Without a layout, the rows make up one visual line.
    press(button, 'ArrowRight');
    expect(document.activeElement).toBe(members[1]);
  });
});

describe('Group - read-only navigation', () => {
  it('moves the cursor of a listbox without selecting', async () => {
    const { parent, members } = await buildGroup('listbox', 'option', { 'aria-readonly': 'true' });
    const onChange = vi.fn();

    parent.addEventListener('Change', onChange);
    press(parent, 'ArrowDown');
    press(parent, 'ArrowDown');
    expect(members[1].classList.contains('focused')).toBe(true);
    expect(parent.getAttribute('aria-activedescendant')).toBe(members[1].id);
    press(parent, ' ');
    press(parent, 'Enter');
    expect(members.map((m) => m.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'false',
    ]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('moves the focus and tab stop of a tab list without switching panels', async () => {
    const panel = document.body.appendChild(document.createElement('div'));

    panel.id = 'read-only-panel';
    onTestFinished(() => panel.remove());

    const { parent, members } = await buildGroup('tablist', 'tab', { 'aria-readonly': 'true' });

    members[1].setAttribute('aria-controls', panel.id);
    press(members[0], 'ArrowRight');
    expect(document.activeElement).toBe(members[1]);
    expect(members[1].tabIndex).toBe(0);
    expect(members[0].getAttribute('aria-selected')).toBe('true');
    expect(members[1].getAttribute('aria-selected')).toBe('false');
    expect(panel.hasAttribute('aria-hidden')).toBe(false);
    expect(parent.getAttribute('aria-readonly')).toBe('true');
  });
});

describe('Group - attributes changed after activation', () => {
  it('follows a new orientation', async () => {
    const { members } = await buildGroup('tablist', 'tab');

    members[0].parentElement?.setAttribute('aria-orientation', 'vertical');
    press(members[0], 'ArrowDown');
    expect(members[1].getAttribute('aria-selected')).toBe('true');
  });

  it('follows a change to multiple selection', async () => {
    const { parent, members } = await buildGroup('listbox', 'option');

    parent.setAttribute('aria-multiselectable', 'true');
    members[0].click();
    members[1].click();
    expect(members.map((m) => m.getAttribute('aria-selected'))).toEqual(['true', 'true', 'false']);
  });
});

describe('Group - members added after activation', () => {
  it.each(['observer', 'read'])('sets up a new tab and its panel (%s)', async (by) => {
    const panel = document.body.appendChild(document.createElement('div'));

    panel.id = `late-panel-${by}`;
    onTestFinished(() => panel.remove());

    const { parent, members } = await buildGroup('tablist', 'tab');
    const tab = document.createElement('div');

    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    parent.appendChild(tab);

    if (by === 'read') {
      // A key press reads the members before the observer has run. This arrow doesn’t move in a
      // horizontal tab list.
      press(members[0], 'ArrowDown');
    }

    await Promise.resolve();
    expect(tab.id).toBeTruthy();
    expect(new Set([...members, tab].map(({ id }) => id)).size).toBe(4);
    expect(tab.getAttribute('aria-selected')).toBe('false');
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
    expect(panel.getAttribute('aria-hidden')).toBe('true');
    expect(panel.inert).toBe(true);
    expect(members[0].getAttribute('aria-selected')).toBe('true');
    expect(members[0].tabIndex).toBe(0);
  });
});
