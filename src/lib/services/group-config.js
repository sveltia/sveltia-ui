/**
 * Behavior of the `Group` composite widget for each supported role.
 * @type {{ [role: string]: {
 * orientation: 'vertical' | 'horizontal',
 * childRoles: string[],
 * childSelectedAttr: 'aria-selected' | 'aria-checked',
 * focusChild: boolean
 * selectFirst: boolean
 * controlsPanel: boolean
 * rovingTabStop: 'selected' | 'first'
 * } }}
 */
export const GROUP_CONFIG = {
  grid: {
    orientation: 'vertical',
    childRoles: ['row'],
    childSelectedAttr: 'aria-selected',
    focusChild: true,
    // Rows are data, not a choice the widget has to make on the user’s behalf: nothing is
    // selected until the user selects it. The first row is only the tab stop.
    selectFirst: false,
    controlsPanel: false,
    rovingTabStop: 'selected',
  },
  listbox: {
    orientation: 'vertical',
    childRoles: ['option'],
    childSelectedAttr: 'aria-selected',
    focusChild: false,
    selectFirst: false,
    controlsPanel: false,
    rovingTabStop: 'selected',
  },
  menu: {
    orientation: 'vertical',
    childRoles: ['menuitem', 'menuitemcheckbox', 'menuitemradio'],
    childSelectedAttr: 'aria-checked',
    focusChild: true,
    selectFirst: false,
    controlsPanel: false,
    rovingTabStop: 'first',
  },
  menubar: {
    orientation: 'horizontal',
    childRoles: ['menuitem', 'menuitemcheckbox', 'menuitemradio'],
    childSelectedAttr: 'aria-checked',
    focusChild: true,
    selectFirst: false,
    controlsPanel: false,
    rovingTabStop: 'first',
  },
  radiogroup: {
    orientation: 'horizontal',
    childRoles: ['radio'],
    childSelectedAttr: 'aria-checked',
    focusChild: true,
    selectFirst: false,
    controlsPanel: false,
    rovingTabStop: 'selected',
  },
  tablist: {
    orientation: 'horizontal',
    childRoles: ['tab'],
    childSelectedAttr: 'aria-selected',
    focusChild: true,
    selectFirst: true,
    controlsPanel: true,
    rovingTabStop: 'selected',
  },
};
