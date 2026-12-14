import { getContext, setContext } from 'svelte';
import { getSearchTerms, matchesSearchTerms, normalize } from './text.js';

/**
 * @import { OptionEntry } from '#lib/typedefs.js';
 */

/**
 * Context key for {@link OptionRegistry}.
 */
const CONTEXT_KEY = Symbol('sui-option-registry');

/**
 * Reactive registry of the `<Option>`s declared within a `<Combobox>`.
 *
 * The options only render their DOM while the dropdown is expanded, so a collapsed combobox can’t
 * look them up with `querySelector`. Each `<Option>` instead registers a live view of its own props
 * here, which lets the combobox resolve the current label and the initially selected value without
 * keeping the option elements in the DOM tree.
 *
 * The order of the registered options is not significant. Svelte still renders the options itself,
 * in declaration order, so nothing here has to reproduce that order.
 */
export class OptionRegistry {
  /**
   * Whether the dropdown is expanded, meaning the options should render their DOM.
   * @type {boolean}
   */
  expanded = $state(false);

  /**
   * Registered options. This is a plain set rather than a state, so that registering an option
   * doesn’t copy the whole list, which would make mounting many options quadratic. The entries,
   * which expose their properties as getters onto the `<Option>`’s props, are not wrapped in a
   * reactive proxy either. Changes are signalled through {@link #version}.
   * @type {Set<OptionEntry>}
   */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Signalled manually, see above
  #entrySet = new Set();

  /**
   * Incremented whenever an option is registered or unregistered, to notify the readers.
   * @type {number}
   */
  #version = $state(0);

  /**
   * Array snapshot of {@link #entrySet}, rebuilt lazily after a change.
   * @type {OptionEntry[]}
   */
  #snapshot = [];

  /**
   * Value of {@link #version} when {@link #snapshot} was last rebuilt.
   * @type {number}
   */
  #snapshotVersion = -1;

  /**
   * Registered options, in registration order. The returned array must not be mutated.
   * @returns {OptionEntry[]} Entries.
   */
  get #entries() {
    // Reading `#version` also subscribes the caller to changes
    if (this.#snapshotVersion !== this.#version) {
      this.#snapshot = [...this.#entrySet];
      this.#snapshotVersion = this.#version;
    }

    return this.#snapshot;
  }

  /**
   * Number of registered options.
   * @returns {number} Count.
   */
  get count() {
    return this.#entries.length;
  }

  /**
   * Registered options, in registration order.
   * @returns {OptionEntry[]} Entries.
   */
  get entries() {
    return this.#entries;
  }

  /**
   * The option that is currently marked as selected, if any.
   * @returns {OptionEntry | undefined} Matching option.
   */
  get selectedEntry() {
    return this.#entries.find((entry) => entry.selected);
  }

  /**
   * Register an option.
   * @param {OptionEntry} entry Live view of the option’s props.
   * @returns {() => void} Function to unregister the option.
   */
  register(entry) {
    this.#entrySet.add(entry);
    this.#version += 1;

    return () => {
      this.#entrySet.delete(entry);
      this.#version += 1;
    };
  }

  /**
   * Find the option with the given value.
   * @param {any} value Value to look for.
   * @returns {OptionEntry | undefined} Matching option.
   */
  find(value) {
    return this.#entries.find((entry) => entry.value === value);
  }

  /**
   * Count the options matching the given search terms, the way `<Listbox>` filters them: by every
   * term, ignoring case and accents. Unlike the listbox, this works while the options are not
   * rendered, so a collapsed combobox can tell whether there is anything to show.
   * @param {string} searchTerms Search terms.
   * @returns {number} Count.
   */
  countMatches(searchTerms) {
    const terms = getSearchTerms(searchTerms);

    return this.#entries.filter((entry) =>
      matchesSearchTerms(normalize(entry.searchValue ?? entry.label ?? ''), terms),
    ).length;
  }

  /**
   * Mark the option with the given value as the only selected one.
   * @param {any} value Value to select.
   */
  selectOnly(value) {
    this.#entries.forEach((entry) => {
      const selected = entry.value === value;

      if (entry.selected !== selected) {
        entry.selected = selected;
      }
    });
  }
}

/**
 * Create an option registry and provide it to the descendant `<Option>`s.
 * @returns {OptionRegistry} New registry.
 */
export const createOptionRegistry = () => setContext(CONTEXT_KEY, new OptionRegistry());

/**
 * Get the option registry provided by an ancestor `<Combobox>`.
 * @returns {OptionRegistry | undefined} Registry, or `undefined` when the `<Option>` is used
 * standalone within a `<Listbox>`.
 */
export const getOptionRegistry = () => getContext(CONTEXT_KEY);
