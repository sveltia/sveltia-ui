import { isRTL } from '@sveltia/i18n';
import { generateElementId } from '@sveltia/utils/element';
import { CompositeWidget, createWidgetAttachment } from './composite-widget.svelte.js';
import { EDITABLE_SELECTOR, isDisabled } from './navigation.js';
import { scrollIntoViewIfNeeded } from './scroll.js';
import { getItemLabel } from './text.js';
import { getTreeKeyAction } from './tree-keys.js';
import { isPrintableKey } from './type-ahead.js';

/**
 * CSS selector to retrieve the tree items.
 */
const ITEM_SELECTOR = '[role="treeitem"]';

/**
 * Implement keyboard and mouse interactions for the `tree` composite widget, following the ARIA
 * Tree View pattern. Unlike the other composite widgets handled by the `Group` class, a tree
 * manages the focus (roving `tabindex`) and the selection separately, and it also supports
 * expanding and collapsing parent nodes.
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
 */
export class Tree extends CompositeWidget {
  /**
   * Initialize a new `Tree` instance.
   * @param {HTMLElement} parent Parent element.
   * @param {object} [options] Options.
   * @param {boolean} [options.clickToSelect] Whether to select an item by clicking on it.
   * @param {boolean} [options.selectionFollowsFocus] Whether to select an item as soon as it
   * receives focus. Default: `true` on a single-select tree, `false` on a multi-select tree.
   * @param {boolean} [options.expandOnSelect] Whether to expand or collapse a parent item when the
   * item itself, rather than its chevron, is clicked or activated.
   */
  constructor(parent, options = {}) {
    super(parent);

    this.id = generateElementId('tree');

    /**
     * Whether to select an item by clicking on it.
     * @type {boolean}
     */
    this.clickToSelect = true;

    /**
     * Whether to expand or collapse a parent item when the item itself is clicked or activated.
     * @type {boolean}
     */
    this.expandOnSelect = true;

    /**
     * Whether the selection follows the focus. `undefined` means auto detect.
     * @type {boolean | undefined}
     */
    this.selectionFollowsFocusOption = undefined;

    this.onUpdate(options);

    /**
     * Item used as the starting point of a range selection.
     * @type {HTMLElement | undefined}
     */
    this.anchor = undefined;

    // The items can be added or removed at any time, e.g. when a subtree is lazily rendered, and
    // collapsed, hidden or disabled from outside, e.g. with a “collapse all” button, which can take
    // the tab stop out of reach
    this.observer = new globalThis.MutationObserver(() => {
      this.update();
    });

    // The widget root itself is never part of the tab order; one of the items always is
    this.parent.tabIndex = -1;

    // Listen right away: a click, a key press or a focus that comes before the activation below
    // activates the items first, rather than being lost
    this.listen('click', (event) => this.onClick(event));
    this.listen('keydown', (event) => this.onKeyDown(event));
    this.listen('focusin', (event) => this.onFocusIn(event));
  }

  /**
   * Set up the items on activation. The observer is only connected here, rather than in the
   * constructor, so a widget unmounted before its activation leaves nothing to disconnect.
   * @override
   */
  setUp() {
    this.update();
    this.observer.observe(this.parent, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', 'aria-hidden', 'aria-disabled', 'aria-expanded'],
    });
  }

  /**
   * Called whenever the params are updated, as well as on creation. Apply the options.
   * @override
   * @param {object} params Updated params.
   * @param {boolean} [params.clickToSelect] Whether to select an item by clicking on it.
   * @param {boolean} [params.selectionFollowsFocus] Whether to select an item as soon as it
   * receives focus. Default: `true` on a single-select tree, `false` on a multi-select tree.
   * @param {boolean} [params.expandOnSelect] Whether to expand or collapse a parent item when the
   * item itself, rather than its chevron, is clicked or activated.
   */
  onUpdate({ clickToSelect = true, selectionFollowsFocus, expandOnSelect = true }) {
    this.clickToSelect = clickToSelect;
    this.selectionFollowsFocusOption = selectionFollowsFocus;
    this.expandOnSelect = expandOnSelect;
  }

  /**
   * Whether more than one item can be selected.
   * @type {boolean}
   */
  get multi() {
    return this.parent.getAttribute('aria-multiselectable') === 'true';
  }

  /**
   * Whether an item is selected as soon as it receives focus.
   * @type {boolean}
   */
  get selectionFollowsFocus() {
    return this.selectionFollowsFocusOption ?? !this.multi;
  }

  /**
   * CSS selector to retrieve the items.
   * @type {string}
   * @override
   */
  get selector() {
    return ITEM_SELECTOR;
  }

  /**
   * List of all the items, including the ones within a collapsed parent, in document order.
   * @type {HTMLElement[]}
   */
  get allItems() {
    return /** @type {HTMLElement[]} */ ([...this.parent.querySelectorAll(ITEM_SELECTOR)]);
  }

  /**
   * List of the items that are not hidden, either explicitly or by a collapsed ancestor.
   * @type {HTMLElement[]}
   */
  get visibleItems() {
    /** @type {HTMLElement[]} */
    const items = [];

    /**
     * Collect the items below the given node in document order, descending only into the parents
     * that are actually expanded. Pruning the collapsed subtrees outright is what keeps this
     * proportional to the number of displayed items; testing each item in the tree for a collapsed
     * ancestor instead costs a walk back up per item.
     * @param {Element} node Node whose children to scan.
     */
    const collect = (node) => {
      [...node.children].forEach((child) => {
        if (child.getAttribute('role') !== 'treeitem') {
          // Anything else is a wrapper to see through — including a group that no item owns, whose
          // items sit at the level of the group itself
          collect(child);

          return;
        }

        const item = /** @type {HTMLElement} */ (child);

        // A hidden item hides everything below it, and so does a collapsed parent, so there is
        // nothing to descend into
        if (item.matches('[hidden], [aria-hidden="true"]')) {
          return;
        }

        items.push(item);

        if (this.isParent(item) && !this.isExpanded(item)) {
          return;
        }

        const group = this.getGroup(item);

        if (group) {
          collect(group);
        }
      });
    };

    collect(this.parent);

    return items;
  }

  /**
   * List of the items that can receive focus.
   * @type {HTMLElement[]}
   */
  get activeItems() {
    return this.visibleItems.filter((item) => !isDisabled(item));
  }

  /**
   * List of the selected items.
   * @type {HTMLElement[]}
   */
  get selectedItems() {
    return /** @type {HTMLElement[]} */ ([
      ...this.parent.querySelectorAll(`${ITEM_SELECTOR}[aria-selected="true"]`),
    ]);
  }

  /**
   * Item that is currently in the tab order, which is the item that has or last had focus.
   * @type {HTMLElement | undefined}
   */
  get currentItem() {
    return this.allItems.find((item) => item.tabIndex === 0);
  }

  /**
   * Get the group element that contains the child items of the given item.
   * @param {HTMLElement} item Parent item.
   * @returns {HTMLElement | undefined} Group element, if the item has one.
   */
  getGroup(item) {
    return /** @type {HTMLElement | undefined} */ (
      [...item.children].find((child) => child.getAttribute('role') === 'group')
    );
  }

  /**
   * Get the child items of the given item.
   * @param {HTMLElement} item Parent item.
   * @returns {HTMLElement[]} Child items. Empty if the item is a leaf node.
   */
  getChildItems(item) {
    const group = this.getGroup(item);

    return group ? this.getItemsInGroup(group) : [];
  }

  /**
   * Get the items directly owned by the given group, ignoring any deeper descendants.
   * @param {HTMLElement} group Group element or the widget root.
   * @returns {HTMLElement[]} Child items.
   */
  getItemsInGroup(group) {
    /** @type {HTMLElement[]} */
    const items = [];

    /**
     * Scan the children of the given node, descending through plain wrapper elements but never into
     * an item or a nested group — whatever lies below those belongs to the item that owns them.
     * Querying the whole subtree and then discarding the deeper items with a `closest()` call each
     * costs `update()`, which runs this once per group, quadratic time overall.
     * @param {Element} node Node whose children to scan.
     */
    const walk = (node) => {
      [...node.children].forEach((child) => {
        const role = child.getAttribute('role');

        if (role === 'treeitem') {
          items.push(/** @type {HTMLElement} */ (child));
        } else if (role !== 'group' && role !== 'tree') {
          walk(child);
        }
      });
    };

    walk(group);

    return items;
  }

  /**
   * Get the parent item of the given item.
   * @param {HTMLElement} item Item.
   * @returns {HTMLElement | undefined} Parent item, if the item is not at the root level.
   */
  getParentItem(item) {
    return /** @type {HTMLElement | undefined} */ (
      item.parentElement?.closest(ITEM_SELECTOR) ?? undefined
    );
  }

  /**
   * Whether the given item is a parent node that can be expanded and collapsed.
   * @param {HTMLElement} item Item.
   * @returns {boolean} Result.
   */
  isParent(item) {
    return item.hasAttribute('aria-expanded');
  }

  /**
   * Whether the given parent item is expanded.
   * @param {HTMLElement} item Item.
   * @returns {boolean} Result.
   */
  isExpanded(item) {
    return item.getAttribute('aria-expanded') === 'true';
  }

  /**
   * Get the text label of the given item, which is used for the type-ahead search.
   * @param {HTMLElement} item Item.
   * @returns {string} Label.
   */
  getLabel(item) {
    return getItemLabel(item, { textFallback: false });
  }

  /**
   * Assign the element IDs, positional attributes and roving `tabindex` to the items. Called
   * whenever the items are added or removed.
   */
  update() {
    const { allItems, activeItems } = this;

    allItems.forEach((item, index) => {
      item.id ||= `${this.id}-item-${index + 1}`;

      if (!item.hasAttribute('aria-selected')) {
        item.setAttribute('aria-selected', 'false');
      }
    });

    const groups = /** @type {HTMLElement[]} */ ([
      this.parent,
      ...this.parent.querySelectorAll('[role="group"]'),
    ]);

    groups.forEach((group) => {
      const items = this.getItemsInGroup(group);

      items.forEach((item, index) => {
        item.setAttribute('aria-posinset', String(index + 1));
        item.setAttribute('aria-setsize', String(items.length));
      });
    });

    // Keep exactly one item in the tab order, preferring the focused, current or selected one
    this.setTabStop(
      this.pickTabStop(activeItems, () =>
        activeItems.find((item) => item.getAttribute('aria-selected') === 'true'),
      ),
    );
  }

  /**
   * Move focus to the given item.
   * @param {HTMLElement} item Item to be focused.
   * @param {object} [options] Options.
   * @param {boolean} [options.select] Whether to also select the item. Default: depends on the
   * `selectionFollowsFocus` option.
   */
  focusItem(item, { select = this.selectionFollowsFocus } = {}) {
    this.setTabStop(item);
    item.focus();
    item.dispatchEvent(new CustomEvent('Focus'));
    scrollIntoViewIfNeeded(item);

    if (select) {
      this.selectItem(item);
    }
  }

  /**
   * Update the selection state of the given item, and notify the change if needed.
   * @param {HTMLElement} item Item.
   * @param {boolean} selected Whether to select the item.
   */
  setSelected(item, selected) {
    if ((item.getAttribute('aria-selected') === 'true') === selected) {
      return;
    }

    this.setMemberSelected(item, 'aria-selected', selected);
  }

  /**
   * Select the given item.
   * @param {HTMLElement} item Item to be selected.
   * @param {object} [options] Options.
   * @param {boolean} [options.additive] Whether to toggle the item without deselecting the other
   * items. Multi-select only.
   * @param {boolean} [options.range] Whether to select all the items between the anchor and the
   * given item. Multi-select only.
   */
  selectItem(item, { additive = false, range = false } = {}) {
    if (this.isDisabled || this.isReadOnly) {
      return;
    }

    const { multi, anchor } = this;
    const items = multi && range && anchor && anchor !== item ? this.visibleItems : [];
    const anchorIndex = items.indexOf(/** @type {HTMLElement} */ (anchor));

    // An anchor that has been hidden in a collapsed parent, or removed, can’t start a range, so
    // the item is selected on its own instead, becoming the new anchor
    if (anchorIndex !== -1) {
      const indexes = [anchorIndex, items.indexOf(item)].sort((a, b) => a - b);

      items.forEach((element, index) => {
        this.setSelected(
          element,
          index >= indexes[0] && index <= indexes[1] && !isDisabled(element),
        );
      });
    } else if (multi && additive) {
      this.setSelected(item, item.getAttribute('aria-selected') !== 'true');
      this.anchor = item;
    } else {
      // Only the items that are actually selected need clearing; running every item in the tree
      // through `setSelected()` would leave all but one of them untouched anyway
      this.selectedItems.forEach((element) => {
        if (element !== item) {
          this.setSelected(element, false);
        }
      });

      this.setSelected(item, true);
      this.anchor = item;
    }

    this.dispatchChange(item);
  }

  /**
   * Select all the items that are currently displayed. Multi-select only.
   * @param {HTMLElement} item Item that triggered the action.
   */
  selectAll(item) {
    if (this.isDisabled || this.isReadOnly || !this.multi) {
      return;
    }

    this.activeItems.forEach((element) => {
      this.setSelected(element, true);
    });

    this.dispatchChange(item);
  }

  /**
   * Expand or collapse the given parent item.
   * @param {HTMLElement} item Item to be expanded or collapsed.
   * @param {boolean} expanded Whether to expand the item.
   */
  expandItem(item, expanded) {
    if (this.isDisabled || !this.isParent(item) || this.isExpanded(item) === expanded) {
      return;
    }

    const group = this.getGroup(item);

    // Update the DOM right away; the component will render the same state shortly
    item.setAttribute('aria-expanded', String(expanded));

    if (group) {
      group.hidden = !expanded;
    }

    item.dispatchEvent(new CustomEvent('Expand', { detail: { expanded } }));
    this.update();
  }

  /**
   * Expand all the sibling parent items at the same level as the given item.
   * @param {HTMLElement} item Item.
   */
  expandSiblings(item) {
    const parentItem = this.getParentItem(item);
    const group = parentItem ? this.getGroup(parentItem) : this.parent;

    if (!group) {
      return;
    }

    this.getItemsInGroup(group).forEach((sibling) => {
      this.expandItem(sibling, true);
    });
  }

  /**
   * Move focus to the next item that matches the accumulated type-ahead search terms. Typing the
   * same character repeatedly cycles through the items starting with it.
   * @param {string} char Typed character.
   * @param {HTMLElement} currentItem Currently focused item.
   */
  typeAhead(char, currentItem) {
    const item = this.findTypeAheadMatch(this.activeItems, char, currentItem, (member) =>
      this.getLabel(member),
    );

    if (item && item !== currentItem) {
      this.focusItem(item);
    }
  }

  /**
   * Move focus to the item before or after the given one. There is nowhere to go from either end.
   * @param {HTMLElement[]} activeItems Items that can receive focus.
   * @param {HTMLElement} item Current item.
   * @param {-1 | 1} offset Direction to move in.
   * @param {object} [options] Options.
   * @param {boolean} [options.extend] Whether to also toggle the selection of the new item, keeping
   * the rest. Multi-select only.
   */
  focusAdjacentItem(activeItems, item, offset, { extend = false } = {}) {
    const newItem = activeItems[activeItems.indexOf(item) + offset];

    if (!newItem) {
      return;
    }

    if (extend) {
      this.focusItem(newItem, { select: false });
      this.selectItem(newItem, { additive: true });
    } else {
      this.focusItem(newItem);
    }
  }

  /**
   * Move focus to the first child of the given item that can receive it.
   * @param {HTMLElement[]} activeItems Items that can receive focus.
   * @param {HTMLElement} item Parent item.
   */
  focusChildItem(activeItems, item) {
    const childItem = this.getChildItems(item).find((child) => activeItems.includes(child));

    if (childItem) {
      this.focusItem(childItem);
    }
  }

  /**
   * Move focus to the parent of the given item, if it can receive it.
   * @param {HTMLElement[]} activeItems Items that can receive focus.
   * @param {HTMLElement} item Child item.
   */
  focusParentItem(activeItems, item) {
    const parentItem = this.getParentItem(item);

    if (parentItem && activeItems.includes(parentItem)) {
      this.focusItem(parentItem);
    }
  }

  /**
   * Handle the `focusin` event on the widget. Make the newly focused item the only one in the tab
   * order, so that Shift+Tab and Tab move focus out of the widget.
   * @param {FocusEvent} event `focusin` event.
   */
  onFocusIn(event) {
    const item = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (event.target).closest(ITEM_SELECTOR)
    );

    // A disabled item can still take focus from a click, but it’s never the tab stop
    if (!item || isDisabled(item)) {
      return;
    }

    this.setTabStop(item);
  }

  /**
   * Handle the `click` event on the widget.
   * @param {MouseEvent} event `click` event.
   */
  onClick(event) {
    // eslint-disable-next-line prefer-destructuring
    const target = /** @type {HTMLElement} */ (event.target);
    const item = /** @type {HTMLElement | null} */ (target.closest(ITEM_SELECTOR));

    if (!item || event.button !== 0 || this.isDisabled) {
      return;
    }

    if (isDisabled(item)) {
      event.preventDefault();

      return;
    }

    // A click in a text field, such as one renaming the item, is for the field, which keeps focus
    if (target.closest(EDITABLE_SELECTOR)) {
      return;
    }

    const { ctrlKey, metaKey, shiftKey } = event;

    // The chevron only expands or collapses the item
    if (target.closest('[data-action="toggle"]')) {
      event.preventDefault();
      this.focusItem(item, { select: false });
      this.expandItem(item, !this.isExpanded(item));

      return;
    }

    this.focusItem(item, { select: false });

    if (this.clickToSelect) {
      this.selectItem(item, { additive: ctrlKey || metaKey, range: shiftKey });
    }

    if (this.expandOnSelect && !ctrlKey && !metaKey && !shiftKey) {
      this.expandItem(item, !this.isExpanded(item));
    }
  }

  /**
   * Handle the `keydown` event on the widget.
   * @param {KeyboardEvent} event `keydown` event.
   */
  onKeyDown(event) {
    const { key, ctrlKey, metaKey, shiftKey, altKey } = event;
    const { activeItems, multi } = this;

    if (this.isDisabled || altKey || !activeItems.length) {
      return;
    }

    // A field the user is typing in keeps its keys, as in a `Group`
    if (/** @type {HTMLElement} */ (event.target).matches(EDITABLE_SELECTOR)) {
      return;
    }

    const target = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (event.target).closest(ITEM_SELECTOR)
    );

    // Keys pressed on a disabled item, which a click can focus, act on the tab stop instead
    const currentItem =
      (target && activeItems.includes(target) ? target : undefined) ??
      this.currentItem ??
      activeItems[0];

    const { action, preventDefault } = getTreeKeyAction({
      key,
      ctrlKey,
      metaKey,
      shiftKey,
      multi,
      rtl: isRTL(),
      isParent: this.isParent(currentItem),
      expanded: this.isExpanded(currentItem),
    });

    if (preventDefault) {
      event.preventDefault();
    }

    switch (action) {
      case 'select-all':
        this.selectAll(currentItem);
        break;
      case 'click':
        // Also trigger any custom `onclick` handler on the item
        currentItem.click();
        break;
      case 'select':
        this.selectItem(currentItem);
        break;
      case 'toggle-select':
        this.selectItem(currentItem, { additive: true });
        break;
      case 'select-range':
        this.selectItem(currentItem, { range: true });
        break;
      case 'focus-previous':
        this.focusAdjacentItem(activeItems, currentItem, -1);
        break;
      case 'focus-next':
        this.focusAdjacentItem(activeItems, currentItem, 1);
        break;
      case 'extend-previous':
        this.focusAdjacentItem(activeItems, currentItem, -1, { extend: true });
        break;
      case 'extend-next':
        this.focusAdjacentItem(activeItems, currentItem, 1, { extend: true });
        break;
      case 'expand':
        this.expandItem(currentItem, true);
        break;
      case 'collapse':
        this.expandItem(currentItem, false);
        break;
      case 'focus-child':
        this.focusChildItem(activeItems, currentItem);
        break;
      case 'focus-parent':
        this.focusParentItem(activeItems, currentItem);
        break;
      case 'focus-first':
        this.focusItem(activeItems[0]);
        break;
      case 'focus-last':
        this.focusItem(activeItems[activeItems.length - 1]);
        break;
      case 'expand-siblings':
        this.expandSiblings(currentItem);
        break;

      default:
        if (isPrintableKey(event)) {
          this.typeAhead(key, currentItem);
        }
    }
  }

  /**
   * Clean up event listeners and the observer.
   * @override
   */
  destroy() {
    super.destroy();
    this.observer.disconnect();
  }
}

/**
 * Activate a new tree. Takes the params to be passed to the `Tree` constructor, or a getter
 * function for reactive params, and returns an attachment.
 */
export const activateTree = createWidgetAttachment(Tree);
