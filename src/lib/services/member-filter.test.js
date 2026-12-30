import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemberFilter } from './member-filter.js';

/**
 * Create a member with the given label.
 * @param {string} label Label.
 * @returns {HTMLElement} Element.
 */
const makeMember = (label) => {
  const element = document.createElement('div');

  element.dataset.label = label;

  return element;
};

describe('MemberFilter', () => {
  /** @type {HTMLElement} */
  let parent;
  /** @type {HTMLElement[]} */
  let members;
  /** @type {import('vitest').Mock} */
  let onToggle;
  /** @type {import('vitest').Mock} */
  let onFilter;
  /** @type {MemberFilter} */
  let filter;

  beforeEach(() => {
    parent = document.createElement('div');
    members = [makeMember('Apple'), makeMember('Café au lait')];
    onToggle = vi.fn();
    onFilter = vi.fn();
    filter = new MemberFilter();
    parent.addEventListener('Filter', (event) => {
      onFilter(/** @type {CustomEvent} */ (event).detail);
    });
    members.forEach((member) => {
      member.addEventListener('Toggle', (event) => {
        onToggle(member.dataset.label, /** @type {CustomEvent} */ (event).detail.hidden);
      });
    });
  });

  it('should report the members that match every term', () => {
    filter.apply({ parent, allMembers: members, searchTerms: 'lait cafe' });

    expect(onToggle.mock.calls).toEqual([
      ['Apple', true],
      ['Café au lait', false],
    ]);
    expect(onFilter).toHaveBeenCalledExactlyOnceWith({ matched: 1, total: 2 });
  });

  it('should only toggle the members whose state has changed', () => {
    filter.apply({ parent, allMembers: members, searchTerms: 'apple' });
    onToggle.mockClear();
    filter.apply({ parent, allMembers: members, searchTerms: 'app' });

    expect(onToggle).not.toHaveBeenCalled();
    expect(onFilter).toHaveBeenLastCalledWith({ matched: 1, total: 2 });
  });

  it('should prefer the search value, and follow changes to it', () => {
    members[0].dataset.searchValue = 'fruit';
    filter.apply({ parent, allMembers: members, searchTerms: 'fruit' });

    expect(onFilter).toHaveBeenLastCalledWith({ matched: 1, total: 2 });

    members[0].dataset.searchValue = 'pome';
    filter.apply({ parent, allMembers: members, searchTerms: 'fruit' });

    expect(onFilter).toHaveBeenLastCalledWith({ matched: 0, total: 2 });
  });

  it('should not match a kana with its voiced form', () => {
    const kana = [makeMember('ハン'), makeMember('パン')];

    filter.apply({ parent, allMembers: kana, searchTerms: 'パン' });
    expect(onFilter).toHaveBeenCalledWith({ matched: 1, total: 2 });
  });
});
