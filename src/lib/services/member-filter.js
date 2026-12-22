/**
 * Search filtering of the members of a composite widget, such as the options of a listbox.
 */

import { getItemLabel, getSearchTerms, matchesSearchTerms, normalize } from './text.js';

/**
 * Filter the members of one composite widget, remembering what each of them has been told.
 */
export class MemberFilter {
  /**
   * Normalized search value of each member, kept alongside the raw value it was derived from so it
   * can be reused until the member’s label actually changes. Filtering runs over every member on
   * every keystroke, and `normalize()` is not free — it decomposes the string and strips the
   * diacritics.
   * @type {WeakMap<HTMLElement, { raw: string, normalized: string }>}
   */
  #searchValueCache = new WeakMap();

  /**
   * Hidden state each member was last told about, so the filter can skip the members whose state
   * hasn’t moved. The DOM is deliberately not consulted for this: the listener updates a component,
   * which renders asynchronously, so two keystrokes within a frame would read a stale attribute.
   * @type {WeakMap<HTMLElement, boolean>}
   */
  #hiddenState = new WeakMap();

  /**
   * Get the normalized value a member is searched by, computing it only when the underlying raw
   * value has changed since the last call.
   * @param {HTMLElement} member Member element.
   * @returns {string} Normalized search value.
   */
  #getNormalizedSearchValue(member) {
    const raw = member.dataset.searchValue ?? getItemLabel(member);
    const cached = this.#searchValueCache.get(member);

    if (cached?.raw === raw) {
      return cached.normalized;
    }

    const normalized = normalize(raw);

    this.#searchValueCache.set(member, { raw, normalized });

    return normalized;
  }

  /**
   * Filter the members by the given search terms, hiding those that don’t match every term, and
   * report the result with a `Filter` event.
   * @param {object} args Arguments.
   * @param {HTMLElement} args.parent Widget root element, which the `Filter` event is sent to.
   * @param {HTMLElement[]} args.allMembers All the members of the widget.
   * @param {string} args.searchTerms Search terms.
   */
  apply({ parent, allMembers, searchTerms }) {
    const terms = getSearchTerms(searchTerms);

    const matched = allMembers
      .map((member) => {
        const hidden = !matchesSearchTerms(this.#getNormalizedSearchValue(member), terms);

        // Only report an actual change. Every keystroke runs this over every member, and the
        // listener on the other end drives a component update
        if (this.#hiddenState.get(member) !== hidden) {
          this.#hiddenState.set(member, hidden);
          member.dispatchEvent(new CustomEvent('Toggle', { detail: { hidden } }));
        }

        return hidden;
      })
      .filter((hidden) => !hidden).length;

    parent.dispatchEvent(
      new CustomEvent('Filter', { detail: { matched, total: allMembers.length } }),
    );
  }
}
