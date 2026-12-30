import { setFocusedMember } from '../../services/focus.js';
import { isPrintableKey, TypeAhead } from '../../services/type-ahead.js';

/**
 * @import { OptionEntry } from '#lib/typedefs.js';
 * @import { OptionRegistry } from '../../services/select.svelte.js';
 */

/**
 * What the behavior of a `<Combobox>` needs from the component: its props and elements as live
 * accessors, as they change over time.
 * @typedef {object} SelectOnlyComboboxHost
 * @property {boolean} locked Whether the combobox is disabled or read-only.
 * @property {boolean} selectOnTypeAhead Whether typing on the collapsed combobox selects the
 * matching option rather than opening the dropdown.
 * @property {number} filterThreshold Number of options to start showing the filter. `-1` never
 * shows it.
 * @property {any} value Value of the combobox.
 * @property {boolean} open Whether the dropdown is expanded.
 * @property {HTMLElement | null | undefined} listbox Listbox holding the options.
 * @property {OptionRegistry} registry Registry of the options.
 * @property {(entry: OptionEntry) => void} onPickEntry Function to call with an option picked while
 * the dropdown is collapsed.
 */

/**
 * Behavior of the select-only `<Combobox>`, which works like the HTML `<select>` element, with a
 * filter on top of a long list of options.
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/
 */
export class SelectOnlyCombobox {
  /** @type {SelectOnlyComboboxHost} */
  #host;

  /**
   * Characters typed on the collapsed combobox that opened the dropdown, to be carried over to the
   * filter once it’s shown. See {@link SelectOnlyComboboxHost.selectOnTypeAhead}.
   */
  #pendingSearchTerms = '';

  /**
   * Keystroke buffer for type-ahead on the collapsed combobox.
   */
  #typeAhead = new TypeAhead();

  /**
   * Whether to show the filter.
   */
  showFilter = $state(false);

  /**
   * What has been typed into the filter.
   */
  searchTerms = $state('');

  /**
   * Initialize a new `SelectOnlyCombobox` instance.
   * @param {SelectOnlyComboboxHost} host Live accessors onto the component.
   */
  constructor(host) {
    this.#host = host;
  }

  /**
   * Show or hide the filter as the dropdown opens, and fill it with what opened the dropdown.
   */
  onOpen() {
    const { filterThreshold, registry } = this.#host;

    this.showFilter = filterThreshold !== -1 && registry.count > filterThreshold;
    this.searchTerms = this.showFilter ? this.#pendingSearchTerms : '';
    this.#pendingSearchTerms = '';
  }

  /**
   * Make the selected option the starting point of the expanded dropdown: scroll it into view, and
   * mark it as the focused member so the arrow keys carry on from there. A long option list is
   * scrollable, and the dropdown would otherwise open at the top with the current selection nowhere
   * to be seen — and the first arrow key would jump back up to the first option.
   */
  onExpanded() {
    const { listbox } = this.#host;

    const option = /** @type {HTMLElement | null | undefined} */ (
      listbox?.querySelector('[role="option"][aria-selected="true"]')
    );

    if (!listbox || !option) {
      return;
    }

    // `<Group>` tracks the focused member with this class, and moves it on from there
    setFocusedMember(listbox, option);

    option.scrollIntoView(true);
  }

  /**
   * Type-ahead on the collapsed combobox: a printable character picks the next option whose label
   * starts with what has been typed, without expanding the dropdown — the way a native `<select>`
   * behaves and the Select-Only Combobox pattern expects.
   *
   * With `selectOnTypeAhead` disabled, as in `<SelectTags>` where every change commits a tag, a
   * printable character opens the dropdown instead, and goes into the filter if it’s shown, so the
   * user can narrow down the options before picking one.
   * @param {KeyboardEvent} event The `keydown` event.
   */
  onKeyDown(event) {
    const host = this.#host;
    const { key } = event;

    if (host.locked || host.open || !isPrintableKey(event)) {
      return;
    }

    // Swallow the key whether or not it matches, as a native `<select>` does. Left to the browser,
    // a printable key on a non-editable element starts Firefox’s find-as-you-type.
    event.preventDefault();

    if (!host.selectOnTypeAhead) {
      this.#pendingSearchTerms = key;
      host.open = true;

      return;
    }

    const entries = host.registry.entries.filter((entry) => !entry.disabled);

    const index = this.#typeAhead.match(
      entries.map((entry) => entry.label ?? ''),
      key,
      entries.findIndex((entry) => entry.value === host.value),
    );

    if (index !== -1 && entries[index].value !== host.value) {
      host.onPickEntry(entries[index]);
    }
  }

  /**
   * Pass the keys that operate the list on to it while the filter has the focus.
   * @param {KeyboardEvent} event The `keydown` event.
   */
  onFilterKeyDown(event) {
    // Keys pressed during an IME composition belong to the input method editor. Safari fires the
    // `keydown` of the Enter key that commits a conversion once the composition is over, and only
    // its `keyCode` tells that
    if (event.isComposing || event.keyCode === 229) {
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
      event.preventDefault();
      this.#host.listbox?.dispatchEvent(new KeyboardEvent('keydown', event));
    }
  }
}
