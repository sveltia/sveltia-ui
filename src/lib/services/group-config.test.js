import { describe, expect, it } from 'vitest';
import { GROUP_CONFIG } from './group-config.js';

describe('GROUP_CONFIG', () => {
  it('should cover every role handled by the Group class', () => {
    expect(Object.keys(GROUP_CONFIG)).toEqual([
      'grid',
      'listbox',
      'menu',
      'menubar',
      'radiogroup',
      'tablist',
    ]);
  });

  it('should only let the tab list own its members’ panels', () => {
    const roles = Object.keys(GROUP_CONFIG).filter((role) => GROUP_CONFIG[role].controlsPanel);

    expect(roles).toEqual(['tablist']);
  });

  it('should only keep focus on the group itself for a listbox', () => {
    const roles = Object.keys(GROUP_CONFIG).filter((role) => !GROUP_CONFIG[role].focusChild);

    expect(roles).toEqual(['listbox']);
  });
});
